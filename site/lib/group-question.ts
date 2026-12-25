import {type Env,Failure} from './runtime/config';
import {claimDelivery,deliveryKey,finishDelivery} from './events/dedup';
import {api,auth,target} from './feishu';
const userId=/^ou_[A-Za-z0-9_-]{5,128}$/;
const groupId=/^oc_[A-Za-z0-9_-]{5,128}$/;
const threadId=/^omt_[A-Za-z0-9_-]{5,128}$/;
type Inbound={message_id:string,conversation_id:string,chat_type:string,sender_id:string,mentions_bot:boolean,message_type:string,content_omitted?:boolean};
export function role(env:Env,data:Inbound):'owner'|'group_question'|undefined{
 if(!data.sender_id||data.sender_id===env.BOT_ID)return;
 if(data.sender_id===env.SENDER_ID)return 'owner';
 if(userId.test(data.sender_id)&&groupId.test(data.conversation_id)&&data.chat_type==='group'&&data.mentions_bot&&['text','post'].includes(data.message_type)&&!data.content_omitted)return 'group_question';
}
const scope=(chat:string,sender:string)=>'group-question-scope:'+JSON.stringify([chat,sender]);
async function mark(env:Env,id:string,kind:string,now:number){const c=await claimDelivery(env,id,kind,now);if(c)await finishDelivery(env,c,'delivered',Date.now())}
export async function trackQuestion(env:Env,data:Inbound,now:number){
 if(role(env,data)!=='group_question')throw new Failure('not_group_question');
 await mark(env,data.message_id,scope(data.conversation_id,data.sender_id),now);
 await mark(env,data.message_id,'group-question-source',now);
}
async function has(env:Env,id:string,kind:string){return !!await env.DB.prepare("SELECT key FROM event_dedup WHERE key=? AND state='delivered' AND expires_at>?").bind(deliveryKey(env,id,kind),Date.now()).first()}
// Verify signed admission BEFORE any Feishu message lookup; then bind it to the exact chat and sender.
export const isQuestionSource=(env:Env,id:string)=>has(env,id,'group-question-source');
export async function questionSource(env:Env,id:string){
 if(!await isQuestionSource(env,id))throw new Failure('not_received_or_expired');
 const token=await auth(env),msg=(await api(env,'im/v1/messages/'+id,undefined,token)).data?.items?.[0];
 const chat=msg?.chat_id,sender=msg?.sender?.id;
 if(msg?.message_id!==id||msg.deleted||msg.recalled||msg.sender?.sender_type!=='user'||!userId.test(sender??'')||sender===env.SENDER_ID||sender===env.BOT_ID||!groupId.test(chat??'')||!await has(env,id,scope(chat,sender)))throw new Failure('not_verified_group_question');
 return {chat,token,msg,chatKind:'group' as const,question:true as const};
}
export async function replyQuestion(env:Env,id:string,text:string){
 const {chat,token,msg}=await questionSource(env,id);
 const claim=await claimDelivery(env,id,'group-question-answer',Date.now());
 if(!claim)throw new Failure('question_already_answered_or_pending');
 // An uncertain provider write is not a reason to try a second reply. The UUID is source-stable.
 try{
  const r=await api(env,'im/v1/messages/'+id+'/reply',{msg_type:'text',content:JSON.stringify({text}),
   ...(threadId.test(msg.thread_id??'')?{reply_in_thread:true}:{}),uuid:deliveryKey(env,id,'group-question-answer').slice(0,48)},token);
  const m=r.data;if(!target.shape.message_id.safeParse(m?.message_id).success||(m?.chat_id!==undefined&&m.chat_id!==chat))throw new Failure('ambiguous_question_reply');
  return {message_id:m.message_id,feedback:'group_question',...(m.thread_id?{thread_id:m.thread_id}:{})};
 }finally{await finishDelivery(env,claim,'delivered',Date.now())}
}
// Guests get only group-visible text/post text; do not return attachment keys, nested cards or shares.
export function groupText(row:{msg_type?:string,body?:{content?:string},deleted?:boolean}):string|null{
 if(row.deleted||typeof row.body?.content!=='string'||!['text','post'].includes(row.msg_type??''))return null;
 try{const b=JSON.parse(row.body.content);if(row.msg_type==='text')return typeof b.text==='string'?JSON.stringify({text:b.text}):null;
  const blocks=Array.isArray(b.content)?[b.content]:Object.values(b).map((v:any)=>v?.content).filter(Array.isArray);
  const lines:string[]=[];for(const block of blocks)for(const line of block)if(Array.isArray(line)){
   lines.push(line.filter((x:any)=>x?.tag==='text'&&typeof x.text==='string').map((x:any)=>x.text).join(''));
  }return JSON.stringify({text:lines.join('\n')});
 }catch{return null}
}
