import {registry,sanitize,requiresApproval} from './capabilities/catalog';
import {z} from 'zod';
import {api,auth,target} from './feishu';
import {type Env,Failure} from './runtime/config';
import {remember} from './routing';
import {deliveryKey} from './events/dedup';
import {decrypt} from './runtime/crypto';
import {userAccess} from './access';

const chat=z.string().regex(/^oc_[A-Za-z0-9_-]{5,128}$/);
const message=target.shape.message_id;
const page={limit:z.number().int().min(1).max(50).default(20),cursor:z.string().min(1).max(2000).optional()};
export const listArgs=z.object(page).strict();
export const conversationArgs=z.object({conversation_id:chat}).strict();
export const membersArgs=conversationArgs.extend(page);
export const userIdArgs=z.object({open_id:z.string().regex(/^ou_[A-Za-z0-9_-]{5,128}$/)}).strict();
export const dmArgs=userIdArgs.extend({text:z.string().trim().min(1).max(4000),request_id:z.string().min(1).max(160)});
export async function conversation(env:Env,p:z.infer<typeof conversationArgs>){
 const data=(await api(env,'im/v1/chats/'+p.conversation_id+'?user_id_type=open_id',undefined,await auth(env))).data;
 return {conversation_id:p.conversation_id,name:data.name,description:data.description,owner_id:data.owner_id,
  user_count:data.user_count,chat_mode:data.chat_mode,group_message_type:data.group_message_type};
}
export async function members(env:Env,p:z.infer<typeof membersArgs>){
 const q=params(p);
 q.set('member_id_type','open_id');
 const data=(await api(env,'im/v1/chats/'+p.conversation_id+'/members/list?'+q,undefined,await auth(env))).data;
 return {conversation_id:p.conversation_id,members:data.items?.map((m:{member_id:string;name:string})=>({open_id:m.member_id,name:m.name})),
   next_cursor:data.page_token??null,has_more:!!data.has_more};
}
export async function getUser(env:Env,p:z.infer<typeof userIdArgs>){
 let row;
 try{row=(await api(env,'contact/v3/users/'+p.open_id+'?user_id_type=open_id',undefined,await auth(env))).data?.user}
 catch(e){
  if(!(e instanceof Failure)||!e.category.startsWith('feishu_'))throw e;
  const grant=await userAccess(env,'contact');
  if(!grant)throw e;
  row=(await api(env,'contact/v3/users/basic_batch?user_id_type=open_id',{user_ids:[p.open_id]},grant)).data?.users?.[0];
 }
 if(!row||row.open_id&&row.open_id!==p.open_id||!row.name)throw new Failure('user_unavailable');
 return {open_id:p.open_id,name:row.name,en_name:row.en_name};
}
// A bot's first explicit message opens the private chat. There is no
// placeholder send to discover its id. Never send this as the human.
export async function sendDm(env:Env,p:z.infer<typeof dmArgs>){
 const data=(await api(env,'im/v1/messages?receive_id_type=open_id',{
  receive_id:p.open_id,uuid:deliveryKey(env,p.open_id,'dm:'+p.request_id).slice(0,48),
  msg_type:'text',content:JSON.stringify({text:p.text})},await auth(env))).data;
 if(!message.safeParse(data?.message_id).success||!chat.safeParse(data?.chat_id).success)throw new Failure('ambiguous_write');
 return {conversation_id:data.chat_id,message_id:data.message_id};
}
export const historyArgs=listArgs.extend({conversation_id:chat,thread_id:z.string().regex(/^omt_[A-Za-z0-9_-]{5,128}$/).optional()});
export const sendArgs=z.object({conversation_id:chat,text:z.string().trim().min(1).max(4000),
 reply_to:message.optional(),request_id:z.string().min(1).max(160)}).strict();
export const editArgs=z.object({conversation_id:chat,message_id:message,action:z.enum(['update','recall']),text:z.string().trim().min(1).max(4000).optional()}).strict();
export const reactionArgs=z.object({conversation_id:chat,message_id:message,action:z.enum(['list','add','remove']),
 emoji:z.string().regex(/^[A-Za-z0-9_]{1,64}$/).optional(),reaction_id:z.string().max(512).optional(),...page}).strict();
function params(p:z.infer<typeof listArgs>){
 return new URLSearchParams({page_size:String(p.limit),...(p.cursor?{page_token:p.cursor}:{})});
}
export async function conversations(env:Env,p:z.infer<typeof listArgs>){
 const data=(await api(env,'im/v1/chats?'+params(p),undefined,await auth(env))).data;
 return {chats:data.items?.map((x:{name:string;chat_id:string})=>({name:x.name,conversation_id:x.chat_id})),next_cursor:data.page_token??null,has_more:!!data.has_more};
}
export async function history(env:Env,p:z.infer<typeof historyArgs>){
 const q=params(p);
 q.set('container_id_type',p.thread_id?'thread':'chat');
 q.set('container_id',p.thread_id??p.conversation_id);
 q.set('card_msg_content_type','user_card_content');
 q.set('sort_type','ByCreateTimeDesc');
 const data=(await api(env,'im/v1/messages?'+q,undefined,await auth(env))).data;
 for(const row of data?.items??[]){
  if(row.chat_id!==p.conversation_id||p.thread_id&&row.thread_id&&row.thread_id!==p.thread_id)throw new Failure('wrong_history_destination');
  if(row.deleted)delete row.body;
 }
 return {messages:data.items,next_cursor:data.page_token??null,has_more:!!data.has_more};
}
async function checked(env:Env,token:string,conversation:string,id:string){
 const item=(await api(env,'im/v1/messages/'+id,undefined,token)).data?.items?.[0];
 if(item?.chat_id!==conversation||item.message_id!==id||item.deleted)throw new Failure('message_not_in_conversation');
 return item;
}
export async function send(env:Env,p:z.infer<typeof sendArgs>){
 const token=await auth(env);
 if(p.reply_to)await checked(env,token,p.conversation_id,p.reply_to);
 const path=p.reply_to?'im/v1/messages/'+p.reply_to+'/reply':'im/v1/messages?receive_id_type=chat_id';
 const result=await api(env,path,{...(p.reply_to?{reply_in_thread:true}:{receive_id:p.conversation_id}),
  uuid:deliveryKey(env,p.conversation_id,JSON.stringify([p.request_id,p.reply_to??''])).slice(0,48),
  msg_type:'text',content:JSON.stringify({text:p.text})},token);
 const m=result.data;
 if(!message.safeParse(m?.message_id).success||m.chat_id!==p.conversation_id)throw new Failure('ambiguous_write');
 const tracked=await remember(env,p.conversation_id,m.message_id,m.thread_id).then(()=>true,()=>false);
 return {conversation_id:p.conversation_id,message_id:m.message_id,thread_id:m.thread_id,tracked};
}
export async function edit(env:Env,p:z.infer<typeof editArgs>){
 const token=await auth(env),row=await checked(env,token,p.conversation_id,p.message_id);
 if(!['app','bot'].includes(row.sender?.sender_type)||![env.APP_ID,env.BOT_ID].includes(row.sender.id))throw new Failure('not_own_bot_message');
 if((p.action==='update')!==!!p.text)throw new Failure('wrong_edit_arguments');
 const body=p.text?{msg_type:'text',content:JSON.stringify({text:p.text})}:undefined;
 await api(env,'im/v1/messages/'+p.message_id,body,token,p.action==='update'?'PUT':'DELETE');
 return {message_id:p.message_id,action:p.action};
}
export async function reactions(env:Env,p:z.infer<typeof reactionArgs>){
 const token=await auth(env);
 await checked(env,token,p.conversation_id,p.message_id);
 const path='im/v1/messages/'+p.message_id+'/reactions';
 if(p.action==='list')return {data:(await api(env,path+'?'+params(p),undefined,token)).data};
 if(p.action==='add'&&p.emoji)return {data:(await api(env,path,{reaction_type:{emoji_type:p.emoji}},token)).data};
 if(p.action==='remove'&&p.reaction_id&&/^[a-zA-Z0-9=+/_-]+$/.test(p.reaction_id)){
  // Feishu permits an app token to remove only the app's own reaction.
  await api(env,path+'/'+encodeURIComponent(p.reaction_id),undefined,token,'DELETE');
  return {removed:true};
 }
 throw new Failure('reaction_arguments_required');
}
export async function sources(env:Env,kind:'group'|'p2p',limit:number){
 const rows=await env.DB.prepare('SELECT id,source,received,transport,stage FROM progress WHERE chat_kind=? AND received>? ORDER BY received DESC LIMIT ?')
  .bind(kind,Date.now()-3*3600000,limit).all<{id:string;source:string;received:number;transport:string;stage:string}>();
 return {messages:await Promise.all(rows.results.map(async r=>({message_id:await decrypt(r.source,env.SUBSCRIPTION_ENCRYPTION_KEY,r.id),
  received:new Date(r.received).toISOString(),transport:r.transport,stage:r.stage})))};
}

// Use only the bound human's grant for general workspace operations. No proxying external hosts,
// credential endpoints, arbitrary headers or application/admin APIs. Bot writes have separate tools.
export const userArgs=z.object({
 scope:z.string().regex(/^[a-zA-Z0-9_.:-]{1,128}$/).optional(),
 path:z.string().max(1024).regex(/^(?:im|docx|docs|drive|wiki|sheets|bitable|base|task|calendar|contact|search|approval|attendance|minutes|vc|mail|okr|slides|mindnotes|board|notes|lingo|event|aily)\/v[1-9]\d*(?:\/[A-Za-z0-9_!:@$-]+)+$/),
 params:z.record(z.string().regex(/^[A-Za-z_][a-zA-Z0-9_]{0,60}$/),z.union([z.string().max(2048),z.number().finite(),z.boolean()])).optional(),
 method:z.enum(['GET','POST','PUT','PATCH','DELETE']),body:z.record(z.string(),z.unknown()).optional(),
}).strict();
export async function workspace(env:Env,p:z.infer<typeof userArgs>){
 if(p.method!=='GET')throw new Failure('use_confirmed_operation');
 const route=[...registry.values()].find(r=>r.verb==='GET'&&new RegExp('^'+r.url.replace(/:\w+/g,'[a-zA-Z0-9_-]+')+'$').test(p.path));
 if(!route||requiresApproval(route)||Object.keys(p.params??{}).some(k=>!route.query.includes(k)))throw new Failure('use_confirmed_operation');
 if(p.body||p.body&&Buffer.byteLength(JSON.stringify(p.body))>46000)throw new Failure('invalid_request_body');
 const token=await userAccess(env,p.path,p.scope);
 if(!token)throw new Failure('user_authorization_required');
 const q=new URLSearchParams();
 for(const [key,value] of Object.entries(p.params??{})){
  if(/^(?:access_token|app_secret|refresh_token|authorization)$/i.test(key))throw new Failure('invalid_query_parameter');
  q.set(key,String(value));
 }
 return {identity:'user',data:sanitize((await api(env,p.path+(q.size?'?'+q:''),p.body,token,p.method)).data??null)};
}
