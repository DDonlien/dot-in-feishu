import {type Env,Failure} from './runtime/config';
import {encrypt,decrypt} from './runtime/crypto';
import {deliveryKey} from './events/dedup';
import {api,auth,target} from './feishu';
// CheckMark on an accepted incoming event is a bot-owned receipt only, not a Feishu native read label.
// Feishu's public bot API does not expose an incoming-message read-receipt write.
export const icons={read:'CheckMark',thinking:'OnIt',running:'OnIt',codex:'OnIt',writing:'OnIt',clear:'',waiting:'',done:'DONE',failed:'CrossMark'};
type Stage=keyof typeof icons;
type Row={scope:string,stage:Stage|'new'|'clear'|'answered',reaction:string|null,reply:string|null,problem:string|null,locked:number};
// Only the bot's own successful progress replies are eligible as OnIt anchors.
// Old reply values are hashes for a retired waiting flow, never message IDs.
type Doing={active:string|null,seen:string[]};
async function doingState(env:Env,key:string,value:string|null):Promise<Doing>{
 if(!value?.startsWith('doing:'))return {active:null,seen:[]};
 const data:Doing=JSON.parse(await decrypt(value.slice(6),env.SUBSCRIPTION_ENCRYPTION_KEY,key+':doing'));
 if(!Array.isArray(data.seen)||(data.active!==null&&(!target.shape.message_id.safeParse(data.active).success||!data.seen.includes(data.active))))
  throw new Failure('invalid_progress_anchor');
 return data;
}
const index=(env:Env,id:string)=>deliveryKey(env,id,'progress');
const pendingIndex=(env:Env,id:string)=>deliveryKey(env,id,'waiting-reply');
export async function timing(env:Env,id:string,field:'started'|'sending'|'sent'|'delivered'){
 await env.DB.prepare('UPDATE progress SET '+field+'=COALESCE('+field+',?) WHERE id=?').bind(Date.now(),index(env,id)).run();
}
async function lock(env:Env,key:string){
 for(let i=0;i<20;i++){
  const t=Date.now();
  const row=await env.DB.prepare('UPDATE progress SET locked=? WHERE id=? AND locked<? RETURNING *').bind(t+36000,key,t).first<Row>();
  if(row)return row;
  await new Promise(r=>setTimeout(r,150));
 }
 throw new Failure('progress_busy');
}
export async function setProgress(env:Env,id:string,stage:Stage|'answered',replyId?:string,chatId?:string){
 const key=index(env,id);
 const row=await lock(env,key);
 let reaction=row.reaction,current=row.stage,reply=row.reply,problem=row.problem;
 try{
  if(chatId&&row.scope!==deliveryKey(env,chatId,'chat'))return {stage:'unavailable'};
  // An ambiguous POST without a reaction ID cannot be safely moved or retried.
  if(problem==='reaction_unconfirmed')throw new Failure('reaction_unconfirmed');
  // Ordinary answers remove only an outstanding read receipt, never task state.
  if(stage==='answered'&&current!=='new'&&current!=='read')return {stage:'unchanged'};
  if(current==='done'||current==='clear'||(stage==='read'&&current!=='new'))return {stage:current};
  const running=stage!=='answered'&&icons[stage]==='OnIt';
  const doing=await doingState(env,key,reply);
  const oldTarget=doing.active??id;
  const newTarget=running?(replyId??oldTarget):id;
  // Feishu can return an earlier reply ID on a UUID retry. Never move a newer
  // marker back to a superseded reply, including after a terminal transition.
  if(replyId&&doing.seen.includes(replyId)&&replyId!==doing.active)return {stage:current};
  const legacyIcon=current==='thinking'||current==='writing';
  if(!legacyIcon&&oldTarget===newTarget&&current===stage&&(reaction||stage==='waiting'))return {stage:current};
  if(running)await timing(env,id,'started');
  if(reaction&&!legacyIcon&&oldTarget===newTarget&&current!=='new'&&current!=='answered'&&
     stage!=='answered'&&icons[current]===icons[stage]&&icons[stage]){
   current=stage;
   return {stage};
  }
  const token=await auth(env);
  // Prepare the replacement before deleting. Commit its encrypted anchor
  // only with the corresponding successful reaction (or waiting transition).
  const encodeDoing=(active:string|null,seen:string[])=>encrypt(
   JSON.stringify({active,seen}),env.SUBSCRIPTION_ENCRYPTION_KEY,key+':doing').then(data=>'doing:'+data);
  const cleared=doing.active?await encodeDoing(null,doing.seen):reply;
  const seen=replyId&&!doing.seen.includes(replyId)?[...doing.seen,replyId]:doing.seen;
  const replacement=newTarget!==id||stage==='waiting'||stage==='failed'?
   await encodeDoing(newTarget===id?null:newTarget,seen):cleared;
  // Delete first. An uncertain delete must never leave two active markers.
  if(reaction){
   await api(env,'im/v1/messages/'+oldTarget+'/reactions/'+encodeURIComponent(reaction),undefined,token,'DELETE');
   reaction=null;
   reply=cleared;
   current=replyId||doing.active?'answered':'new';
  }
  if(stage!=='answered'&&icons[stage]){
   const r=await api(env,'im/v1/messages/'+newTarget+'/reactions',{reaction_type:{emoji_type:icons[stage]}},token)
    .catch(error=>{if(error instanceof Failure&&/^feishu_23\d{4}$/.test(error.category))throw error;
     throw new Failure('reaction_unconfirmed')});
   if(typeof r.data?.reaction_id!=='string'||!r.data.reaction_id)throw new Failure('reaction_unconfirmed');
   reaction=r.data.reaction_id;
  }
  reply=replacement;
  problem=null;
  current=stage;
  return {stage:stage==='answered'?(row.reaction?'read_cleared':'unchanged'):stage};
 }catch(e){problem=e instanceof Failure?e.category:'reaction_failed';throw e}
 finally{
  await env.DB.prepare('UPDATE progress SET locked=0,stage=?,reaction=?,reply=?,problem=? WHERE id=? AND locked=?')
   .bind(problem?current:current==='thinking'||current==='writing'||current==='codex'?'running':current,reaction,reply,problem,key,row.locked).run();
 }
}
export async function markWaiting(env:Env,sourceId:string,replyId:string,token:string){
 const key=pendingIndex(env,replyId),created=Date.now();
 const origin=await env.DB.prepare('SELECT scope FROM progress WHERE id=?').bind(index(env,sourceId)).first<{scope:string}>();
 if(!origin)throw new Failure('progress_missing');
 const claim=await env.DB.prepare("INSERT OR IGNORE INTO pending_reactions(id,scope,state,created) VALUES(?,?,'marking',?) RETURNING id")
  .bind(key,origin.scope,created).first();
 if(!claim){
  const previous=await env.DB.prepare('SELECT state FROM pending_reactions WHERE id=?').bind(key).first<{state:string}>();
  if(previous?.state==='pending')return;
  throw new Failure('waiting_reaction_unavailable');
 }
 try{
  const r=await api(env,'im/v1/messages/'+replyId+'/reactions',{reaction_type:{emoji_type:'OKR'}},token);
  const reaction=r.data?.reaction_id;
  if(typeof reaction!=='string'||!reaction)throw new Failure('reaction_missing');
  await env.DB.prepare("UPDATE pending_reactions SET state='pending',reaction=? WHERE id=?").bind(reaction,key).run();
 }catch{
  // Do not blindly retry an uncertain Feishu reaction write.
  await env.DB.prepare("UPDATE pending_reactions SET state='unavailable' WHERE id=?").bind(key).run();
  throw new Failure('waiting_reaction_unavailable');
 }
}
const confirmation=/^(?:确认|同意|批准|授权|允许|确认执行|同意执行|批准执行|确认继续|同意继续|可以执行|可以继续|i confirm|i approve|approved)[。！.!]?$/iu;
async function clearConfirmed(env:Env,scope:string,m:{parent_id:string|null,root_id:string|null,text?:string,message_type?:string}){
 // A channel/DM location alone or a bare “OK” is not explicit confirmation.
 // The exact bot reply must be addressed, by direct reply or by the reply's own thread.
 const replyId=m.parent_id??m.root_id;
 if(m.message_type!=='text'||!target.shape.message_id.safeParse(replyId).success||
  !confirmation.test((m.text??'').replace(/^@_user_\d+\s+/,'').trim()))return;
 const key=pendingIndex(env,replyId!);
 const row=await env.DB.prepare("UPDATE pending_reactions SET state='clearing' WHERE id=? AND scope=? AND state='pending' AND reaction IS NOT NULL RETURNING reaction")
  .bind(key,scope).first<{reaction:string}>();
 if(!row)return;
 try{
  const token=await auth(env);
  await api(env,'im/v1/messages/'+replyId+'/reactions/'+encodeURIComponent(row.reaction),undefined,token,'DELETE');
  await env.DB.prepare("UPDATE pending_reactions SET state='cleared',reaction=NULL WHERE id=?").bind(key).run();
 }catch{
  // Keep the originally returned bot reaction ID; a later explicit confirmation may retry.
  await env.DB.prepare("UPDATE pending_reactions SET state='pending' WHERE id=?").bind(key).run();
 }
}
export async function track(env:Env,m:{message_id:string,conversation_id:string,chat_type?:string,parent_id:string|null,root_id:string|null,text?:string,message_type?:string},now:number,created:number,transport:string){
 const key=index(env,m.message_id),scope=deliveryKey(env,m.conversation_id,'chat');
 const source=await encrypt(m.message_id,env.SUBSCRIPTION_ENCRYPTION_KEY,key);
 const fresh=await env.DB.prepare("INSERT OR IGNORE INTO progress(id,scope,source,stage,received,created,transport,chat_kind) VALUES(?,?,?,'new',?,?,?,?) RETURNING id")
  .bind(key,scope,source,now,created,transport,m.chat_type??null).first();
 if(!fresh)return;
 await Promise.all([setProgress(env,m.message_id,'read').catch(()=>null),clearConfirmed(env,scope,m).catch(()=>null)]);
 await env.DB.prepare('DELETE FROM progress WHERE received<?').bind(now-7*86400000).run();
 await env.DB.prepare('DELETE FROM pending_reactions WHERE created<?').bind(now-7*86400000).run();
}
