import {type Env,Failure} from './runtime/config';
import {encrypt,decrypt} from './runtime/crypto';
import {deliveryKey} from './events/dedup';
import {api,auth,target} from './feishu';
// CheckMark on an accepted incoming event is a bot-owned receipt only, not a Feishu native read label.
// Feishu's public bot API does not expose an incoming-message read-receipt write.
export const icons={read:'CheckMark',thinking:'OnIt',running:'OnIt',codex:'OnIt',writing:'OnIt',clear:'',waiting:'',done:'DONE',failed:'CrossMark'};
type Stage=keyof typeof icons;
type Row={stage:Stage|'new'|'clear',reaction:string|null,question:string|null,locked:number};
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
export async function setProgress(env:Env,id:string,stage:Stage,replyId?:string){
 const key=index(env,id);
 const row=await lock(env,key);
 let reaction=row.reaction,current=row.stage,problem=null,question=row.question;
 try{
  // Historical thinking/writing rows may still have the older icon. Normalize
  // only if this specific message receives a new authorized progress update.
  const legacyIcon=current==='thinking'||current==='writing';
  if(current==='done'||(stage==='clear'&&!['new','read','running','thinking','writing','codex'].includes(current))||(stage==='read'&&current!=='new')||(!replyId&&!legacyIcon&&current===stage&&(reaction||!icons[stage])))return {stage:current};
  if(stage==='thinking'||stage==='running'||stage==='codex'||stage==='writing')await timing(env,id,'started');
  const owner=question?.startsWith('at:')?await decrypt(question.slice(3),env.SUBSCRIPTION_ENCRYPTION_KEY,key):id;
  const destination=replyId||id;
  if(reaction&&owner===destination&&!legacyIcon&&current!=='new'&&icons[current]===icons[stage]&&icons[stage]){
   current=stage;
   return {stage};
  }
  // No Feishu API call is needed when there is neither an old reaction nor a requested marker.
  if(!reaction&&!icons[stage]){
   current=stage;
   return {stage};
  }
  const token=await auth(env),path=(message:string)=>'im/v1/messages/'+message+'/reactions';
  if(reaction){
   await api(env,path(owner)+'/'+encodeURIComponent(reaction),undefined,token,'DELETE');
   reaction=null;
   question=null;
  }
  if(icons[stage]){
   const at=destination===id?null:'at:'+await encrypt(destination,env.SUBSCRIPTION_ENCRYPTION_KEY,key);
   const r=await api(env,path(destination),{reaction_type:{emoji_type:icons[stage]}},token);
   if(!r.data?.reaction_id)throw new Failure('reaction_missing');
   reaction=r.data.reaction_id;
   question=at;
  }
  current=stage;
  return {stage};
 }catch(e){problem=e instanceof Failure?e.category:'reaction_failed';throw e}
 finally{
  await env.DB.prepare('UPDATE progress SET locked=0,stage=?,reaction=?,question=?,problem=? WHERE id=? AND locked=?')
   .bind(problem?current:current==='thinking'||current==='writing'||current==='codex'?'running':current,reaction,question,problem,key,row.locked).run();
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
