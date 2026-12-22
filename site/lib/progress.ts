import {type Env,Failure} from './runtime/config';
import {encrypt,decrypt} from './runtime/crypto';
import {deliveryKey} from './events/dedup';
import {api,auth} from './feishu';
export const icons={read:'GLANCE',thinking:'THINKING',codex:'OnIt',writing:'Typing',waiting:'OneSecond',done:'DONE',failed:'ERROR',clear:''};
type Stage=keyof typeof icons;
type Row={id:string,source:string,question:string|null,stage:Stage|'new',reaction:string|null,locked:number};
const index=(env:Env,id:string)=>deliveryKey(env,id,'progress');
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
 const question=replyId&&stage==='waiting'?await encrypt(replyId,env.SUBSCRIPTION_ENCRYPTION_KEY,key+':question'):null;
 const row=await lock(env,key);
 let reaction=row.reaction,current=row.stage,problem=null;
 try{
  if(current==='done'||current==='clear'||(stage==='clear'&&current!=='waiting')||(stage==='read'&&current!=='new')||current===stage)return {stage:current};
  if(stage==='thinking'||stage==='codex'||stage==='writing')await timing(env,id,'started');
  const token=await auth(env),path='im/v1/messages/'+id+'/reactions';
  if(reaction){
   await api(env,path+'/'+encodeURIComponent(reaction),undefined,token,'DELETE');
   reaction=null;
  }
  if(stage==='clear'&&row.question){
   try{
    const qid=await decrypt(row.question,env.SUBSCRIPTION_ENCRYPTION_KEY,key+':question');
    const url='im/v1/messages/'+qid;
    const msg=(await api(env,url,undefined,token)).data?.items?.[0];
    if(msg?.message_id===qid&&msg.sender?.sender_type==='app'&&msg.msg_type==='text'){
     const {text}=JSON.parse(msg.body.content);
     if(text.startsWith('⭕️ '))await api(env,url,{msg_type:'text',content:JSON.stringify({text:text.slice(3)})},token,'PUT');
    }else problem='question_unavailable';
   }catch{problem='question_edit_failed'}
  }
  if(icons[stage]){
   const r=await api(env,path,{reaction_type:{emoji_type:icons[stage]}},token);
   if(!r.data?.reaction_id)throw new Failure('reaction_missing');
   reaction=r.data.reaction_id;
  }
  current=stage;
  return {stage};
 }catch(e){problem=e instanceof Failure?e.category:'reaction_failed';throw e}
 finally{
  await env.DB.prepare('UPDATE progress SET locked=0,stage=?,reaction=?,problem=?,question=coalesce(?,question),reply=coalesce(?,reply) WHERE id=? AND locked=?')
   .bind(current,reaction,problem,question,replyId?index(env,replyId):null,key,row.locked).run();
 }
}
export async function track(env:Env,m:{message_id:string,conversation_id:string,chat_type:string,parent_id:string|null,root_id:string|null},now:number,created:number,transport:string){
 const key=index(env,m.message_id),scope=deliveryKey(env,m.conversation_id,'chat');
 const source=await encrypt(m.message_id,env.SUBSCRIPTION_ENCRYPTION_KEY,key);
 const fresh=await env.DB.prepare("INSERT OR IGNORE INTO progress(id,scope,source,stage,received,created,transport) VALUES(?,?,?,'new',?,?,?) RETURNING id")
  .bind(key,scope,source,now,created,transport).first();
 if(!fresh)return;
 const mark=setProgress(env,m.message_id,'read').catch(()=>null);
 const parent=m.parent_id?index(env,m.parent_id):'',root=m.root_id?index(env,m.root_id):'';
 const prev=await env.DB.prepare("SELECT id,source FROM progress WHERE scope=? AND stage='waiting' AND created<? AND (reply=? OR id=? OR id=? OR ?=1) ORDER BY (reply=?) DESC,created DESC LIMIT 1")
  .bind(scope,created,parent,parent,root,m.chat_type==='p2p'&&!parent&&!root?1:0,parent).first<Row>();
 if(prev){
  const id=await decrypt(prev.source,env.SUBSCRIPTION_ENCRYPTION_KEY,prev.id);
  await setProgress(env,id,'clear').catch(()=>null);
 }
 await mark;
 await env.DB.prepare('DELETE FROM progress WHERE received<?').bind(now-7*86400000).run();
}
