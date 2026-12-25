import {remember} from './routing';
import {questionSource,groupText} from './group-question';
import {api,target} from './feishu';
import {scopedSource} from './resources';
import {deliveryKey} from './events/dedup';
import {decrypt,encrypt} from './runtime/crypto';
import {Failure,type Env} from './runtime/config';

const threadId=/^omt_[A-Za-z0-9_-]{5,128}$/;
const retryWindow=50*60*1000; // Stay inside Feishu's one-hour UUID duplicate protection.
type Topic={root_message_id?:string,reply_message_id?:string,thread_id?:string};
type Row={intent:string,result:string|null,locked:number,root_at:number|null,reply_at:number|null};
const delay=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const reason=(error:unknown)=>error instanceof Failure?error.category:'operation_failed';
const validMessage=(id:unknown):id is string=>target.shape.message_id.safeParse(id).success;
const isThread=(id:unknown):id is string=>typeof id==='string'&&threadId.test(id);

async function topicLock(env:Env,key:string,intent:string){
 await env.DB.prepare('INSERT OR IGNORE INTO topic_jobs(id,intent,created) VALUES(?,?,?)').bind(key,intent,Date.now()).run();
 for(let i=0;i<15;i++){
  const now=Date.now();
  const row=await env.DB.prepare('UPDATE topic_jobs SET locked=? WHERE id=? AND locked<? RETURNING *')
   .bind(now+60000,key,now).first<Row>();
  if(row)return row;
  await delay(120);
 }
 throw new Failure('topic_busy');
}
export async function createTopic(env:Env,sourceId:string,title:string,body:string){
 const {chat,token,msg}=await scopedSource(env,sourceId);
 const label=title.normalize('NFC').trim().replace(/\s+/gu,' ');
 if(!label||!body.trim())throw new Failure('empty_topic');
 const key=deliveryKey(env,sourceId,'topic-job:'+label);
 const intent=deliveryKey(env,sourceId,'topic-intent:'+JSON.stringify([label,body]));
 const row=await topicLock(env,key,intent);
 let state:Topic={};
 const save=async()=>{
  const value=await encrypt(JSON.stringify(state),env.SUBSCRIPTION_ENCRYPTION_KEY,key);
  await env.DB.prepare('UPDATE topic_jobs SET result=? WHERE id=? AND locked=?').bind(value,key,row.locked).run();
 };
 const result=(error?:string)=>state.thread_id?{status:'created',...state}:
  {status:'partial',...state,...(error?{error}:{})};
 async function verifyDestination(message:unknown,id:string){
  const record=message as {chat_id?:string,message_id?:string};
  if(record?.message_id!==id)throw new Failure('unexpected_topic_message');
  if(typeof record.chat_id==='string'){
   if(record.chat_id===chat)return;
   throw new Failure('topic_message_wrong_chat');
  }
  const found=(await api(env,'im/v1/messages/'+id,undefined,token)).data?.items?.[0];
  if(found?.message_id!==id||found?.chat_id!==chat)throw new Failure('topic_message_wrong_chat');
 }
 try{
  if(row.intent!==intent)throw new Failure('topic_label_already_used');
  if(row.result)state=JSON.parse(await decrypt(row.result,env.SUBSCRIPTION_ENCRYPTION_KEY,key));
  if(state.thread_id)return result();
  if(!state.root_message_id){
   const now=Date.now();
   if(row.root_at&&now-row.root_at>=retryWindow)throw new Failure('topic_root_status_unknown_no_retry');
   await env.DB.prepare('UPDATE topic_jobs SET root_at=COALESCE(root_at,?) WHERE id=? AND locked=?')
    .bind(now,key,row.locked).run();
   const r=await api(env,'im/v1/messages?receive_id_type=chat_id',{
    receive_id:chat,msg_type:'text',content:JSON.stringify({text:label}),
    uuid:deliveryKey(env,key,'topic-root').slice(0,48)
   },token);
   const id=r.data?.message_id;
   if(!validMessage(id))throw new Failure('topic_root_id_unavailable');
   if(id===sourceId||id===msg.root_id)throw new Failure('topic_root_not_fresh');
   await verifyDestination(r.data,id);
   state.root_message_id=id;
   try{await save()}catch{return result('topic_root_checkpoint_failed')}
  }
  const root=state.root_message_id;
  let created;
  try{
   if(state.reply_message_id){
    created=(await api(env,'im/v1/messages/'+state.reply_message_id,undefined,token)).data?.items?.[0];
   }else{
    const now=Date.now();
    if(row.reply_at&&now-row.reply_at>=retryWindow)return result('topic_child_status_unknown_no_retry');
    await env.DB.prepare('UPDATE topic_jobs SET reply_at=COALESCE(reply_at,?) WHERE id=? AND locked=?')
     .bind(now,key,row.locked).run();
    created=(await api(env,'im/v1/messages/'+root+'/reply',{
     msg_type:'text',content:JSON.stringify({text:body}),reply_in_thread:true,
     uuid:deliveryKey(env,key,'topic-child').slice(0,48)
    },token)).data;
   }
   const id=created?.message_id;
   if(!validMessage(id)||id===root||(state.reply_message_id&&id!==state.reply_message_id))return result('topic_child_id_unavailable');
   await verifyDestination(created,id);
   state.reply_message_id=id;
   if(created.root_id&&created.root_id!==root){await save();return result('topic_child_wrong_root')}
   const nativeThread=created.thread_id;
   if(isThread(nativeThread)&&nativeThread!==msg.thread_id)state.thread_id=nativeThread;
   await save();
   await remember(env,chat,root,id,state.thread_id).catch(()=>console.error('topic_route_unavailable'));
   return result(state.thread_id?undefined:'native_thread_id_unavailable');
  }catch(error){return result(reason(error))}
 }finally{
  try{await env.DB.prepare('UPDATE topic_jobs SET locked=0 WHERE id=? AND locked=?').bind(key,row.locked).run()}catch{/* Lease expires. */}
  try{await env.DB.prepare('DELETE FROM topic_jobs WHERE created<? AND locked=0').bind(Date.now()-86400000).run()}catch{/* Retention can retry on next invocation. */}
 }
}
export async function context(env:Env,id:string,requested:'auto'|'chat'|'thread',limit:number,cursor?:string){
 const source=await scopedSource(env,id).catch(e=>{if(e instanceof Failure&&e.category==='not_received_or_expired')return questionSource(env,id);throw e});
 const {chat,token,msg,chatKind}=source;
 const question='question' in source;
 if(question)limit=Math.min(limit,20);
 const native=msg.thread_id;
 const scope=requested==='auto'?(isThread(native)?'thread':'chat'):requested;
 if(scope==='thread'&&!isThread(native))throw new Failure('source_has_no_verified_thread');
 const query=new URLSearchParams({container_id_type:scope,container_id:scope==='thread'?native!:chat,
  sort_type:'ByCreateTimeDesc',page_size:String(limit)});
 if(cursor)query.set('page_token',cursor);
 query.set('card_msg_content_type','user_card_content');
 // Threads cannot use Feishu's time filters. Chat results stay within a week.
 if(scope==='chat')query.set('start_time',String(Math.floor(Date.now()/1000)-7*86400));
 let r;
 try{r=await api(env,'im/v1/messages?'+query.toString(),undefined,token)}
 catch(e){
  if(e instanceof Failure&&e.category==='feishu_230027')
   throw new Failure(chatKind==='group'?'feishu_230027_group_history_requires_im:message.group_msg':'feishu_230027_history_requires_im:message:readonly');
  throw e;
 }
 if(!Array.isArray(r.data?.items))throw new Failure('context_unavailable');
 const messages=[];
 let budget=36000;
 for(const row of r.data.items.slice(0,limit)){
  if(!validMessage(row?.message_id)||row.chat_id!==chat)throw new Failure('context_wrong_source_chat');
  if(scope==='thread'&&row.thread_id&&row.thread_id!==native&&row.message_id!==msg.root_id)
   throw new Failure('context_wrong_source_thread');
  const sender=row.sender;
  const raw=question?groupText(row):typeof row.body?.content==='string'&&!row.deleted?row.body.content:null;
  const bytes=raw===null?0:Buffer.byteLength(JSON.stringify(raw));
  const omitted=(question&&raw===null)||bytes>8000||bytes>budget;
  if(!omitted)budget-=bytes;
  messages.push({message_id:row.message_id,message_type:row.msg_type,created_at:row.create_time,
   thread_id:row.thread_id,parent_id:row.parent_id,root_id:row.root_id,deleted:row.deleted===true,
   sender:sender?{id:sender.id,id_type:sender.id_type,sender_type:sender.sender_type}:null,
   source_content:omitted?null:raw,content_omitted:omitted});
 }
 return {scope,conversation_id:chat,...(scope==='thread'?{thread_id:native}:{}),
  messages,has_more:r.data.has_more===true,next_cursor:r.data.page_token??null};
}
