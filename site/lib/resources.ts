import {quotedContext,links} from './references';
import { deliveryKey } from './events/dedup';
import { Buffer } from 'node:buffer';
import { api, verifySource } from './feishu';
import { Failure, type Env } from './runtime/config';

const maxBytes=2*1024*1024;
const keyPattern=/^[A-Za-z0-9_-]{1,256}$/;
type Kind='image'|'file'|'audio'|'video';
type Resource={kind:Kind,key:string};
type Source={message_id:string,msg_type:string,chat_id?:string,body:{content:string},thread_id?:string,root_id?:string,parent_id?:string,
 sender?:{id?:string;sender_type?:string},mentions?:unknown[]};
const record=(value:unknown):Record<string,unknown>|undefined=>
 value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:undefined;

export async function getSource(env:Env,id:string){
 const token=await verifySource(env,id);
 const msg=(await api(env,'im/v1/messages/'+id,undefined,token)).data?.items?.[0];
 if(msg?.message_id!==id||msg.deleted||msg.recalled||msg.sender?.id!==env.SENDER_ID||
  msg.sender?.sender_type!=='user'||typeof msg.msg_type!=='string'||typeof msg.body?.content!=='string'){
  throw new Failure('not_owner_message');
 }
 return {token,msg:msg as Source};
}
function parse(raw:string):unknown{
 try{return JSON.parse(raw)}catch{return raw}
}
export function resources(msg:Source,originalImagesOnly=false):Resource[]{
 const raw=parse(msg.body.content),body=record(raw);
 if(!body)throw new Failure('malformed_message_content');
 const list:Resource[]=[];
 const add=(kind:Kind,value:unknown)=>{
  if(typeof value==='string'&&keyPattern.test(value)&&!list.some(r=>r.key===value&&r.kind===kind))list.push({kind,key:value});
 };
 switch(msg.msg_type){
  case 'image':add('image',body.image_key);break;
  case 'file':add('file',body.file_key);break;
  case 'audio':add('audio',body.file_key);break;
  case 'media':case 'video':add('video',body.file_key);add('image',body.image_key);break;
  case 'post': {
   // Feishu receive APIs use both a direct rich-text body and language envelopes.
   // Only direct paragraph elements are inspected. No quotes, URL fields or nested forwards.
   const paragraphs=Array.isArray(body.content)?[body.content]:Object.values(body)
    .map(locale=>record(locale)?.content).filter(Array.isArray);
   for(const rows of paragraphs)for(const row of rows){
    if(!Array.isArray(row))continue;
    for(const node of row){
     const item=record(node);
     if(item?.tag==='img')add('image',item.image_key);
     if(item?.tag==='media'&&!originalImagesOnly){add('video',item.file_key);add('image',item.image_key);}
    }
   }
   break;
  }
 }
 return list;
}
export async function readMessage(env:Env,id:string){
 const {msg}=await getSource(env,id);
 const assets=links(msg.body.content);
 const reference=msg.parent_id||msg.root_id;
 const quote=reference&&msg.chat_id?await quotedContext(env,msg.chat_id,reference):undefined;
 return {message_id:id,message_type:msg.msg_type,source_content:parse(msg.body.content),
  ...(assets.length?{assets}:{}),quoted_message:quote,
  ...(msg.thread_id?{thread_id:msg.thread_id}:{}),
  ...(msg.root_id?{root_id:msg.root_id}:{}),
  ...(msg.parent_id?{parent_id:msg.parent_id}:{})};
}
async function readBytes(response:Response){
 const stream=response.body;
 if(!stream)throw new Failure('empty_resource');
 if(Number(response.headers.get('content-length'))>maxBytes){
  await stream.cancel().catch(()=>null);throw new Failure('resource_too_large');
 }
 const reader=stream.getReader(),chunks:Uint8Array[]=[];
 let size=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.length;
   if(size>maxBytes){await reader.cancel().catch(()=>null);throw new Failure('resource_too_large')}
   chunks.push(value);
  }
 }finally{reader.releaseLock()}
 if(!size)throw new Failure('empty_resource');
 return Buffer.concat(chunks,size);
}
export function imageType(bytes:Buffer):string|undefined{
 if(bytes.length<12)return;
 if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(['GIF87a','GIF89a'].includes(bytes.toString('ascii',0,6)))return 'image/gif';
 if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return 'image/webp';
 if(bytes[0]===66&&bytes[1]===77)return 'image/bmp';
 if(bytes[0]===0&&bytes[1]===0&&bytes[2]===1&&bytes[3]===0)return 'image/x-icon';
}
const audioTypes=new Set(['audio/wav','audio/x-wav','audio/mpeg','audio/mp4','audio/ogg','audio/webm','audio/aac','audio/opus']);
const videoTypes=new Set(['video/mp4','video/quicktime','video/webm','video/mpeg']);
// Resolve only a direct parent or one direct reply by this app. Do not use
// root_id (the topic root can be unrelated), adjacent messages, or supplied keys.
async function quotedImageSource(env:Env,id:string){
 const {msg,token,chat,chatKind}=await scopedSource(env,id);
 if(chatKind!=='group'||!env.FEISHU_OWNER_QUOTED_IMAGES_GROUP||chat!==env.FEISHU_OWNER_QUOTED_IMAGES_GROUP)
  throw new Failure('quoted_image_group_not_enabled');
 const valid=(value:unknown):value is string=>typeof value==='string'&&/^om_[A-Za-z0-9_-]{5,128}$/.test(value);
 if(!valid(msg.parent_id)||msg.parent_id===id||(msg.thread_id&&msg.parent_id===msg.root_id))throw new Failure('explicit_image_quote_required');
 const readExact=async(parent:string)=>{
  const item=(await api(env,'im/v1/messages/'+parent,undefined,token)).data?.items?.find((m:Source)=>m.message_id===parent);
  if(!item||item.deleted||item.recalled||item.chat_id!==chat||typeof item.body?.content!=='string')
   throw new Failure('quoted_image_unavailable');
  return item as Source;
 };
 let original=await readExact(msg.parent_id);
 if(original.sender?.sender_type==='app'&&(original.sender.id===env.APP_ID||original.sender.id===env.BOT_ID)){
  // Direct user reply to this bot, whose own direct parent must be the image.
  if(!valid(original.parent_id)||original.parent_id===id||original.parent_id===original.message_id||
   (original.thread_id&&original.parent_id===original.root_id))
   throw new Failure('explicit_image_quote_required');
  original=await readExact(original.parent_id);
 }else{
  // Direct quote of owner's image, with a real bot mention on the accepted source.
  const mentioned=Array.isArray(msg.mentions)&&msg.mentions.some(value=>{
   const m=record(value);
   return m?.id_type==='open_id'&&m.id===env.BOT_ID;
  });
  if(!mentioned)throw new Failure('explicit_bot_mention_required');
 }
 if(original.sender?.sender_type!=='user'||original.sender.id!==env.SENDER_ID)
  throw new Failure('quoted_image_not_owner_message');
 if(!['image','post'].includes(original.msg_type))throw new Failure('quoted_image_unavailable');
 return {msg:original,token};
}
export async function readResource(env:Env,id:string,index:number,imagesOnly=false,quoted=false){
 if(quoted&&!imagesOnly)throw new Failure('quoted_image_only');
 const {msg,token}=quoted?await quotedImageSource(env,id):await getSource(env,id);
 const list=resources(msg,quoted).filter(r=>!imagesOnly||r.kind==='image');
 if(!list.length)throw new Failure('unsupported_or_missing_message_resource');
 const item=list[index];
 if(!item)throw new Failure('invalid_resource_index');
 const type=item.kind==='image'?'image':'file';
 const r=await fetch('https://open.feishu.cn/open-apis/im/v1/messages/'+msg.message_id+'/resources/'+encodeURIComponent(item.key)+'?type='+type,
  {headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!r.ok){await r.body?.cancel().catch(()=>null);throw new Failure('feishu_resource_http_'+r.status);}
 const declared=(r.headers.get('content-type')??'').split(';')[0].trim().toLowerCase();
 const bytes=await readBytes(r);
 const image=imageType(bytes);
 if(item.kind==='image'){
  const matches=declared===image||!declared||declared==='application/octet-stream'||(image==='image/x-icon'&&declared==='image/vnd.microsoft.icon');
  if(!image||!matches)throw new Failure('unsupported_image_mime');
  return {type:'image' as const,data:bytes.toString('base64'),mimeType:image};
 }
 if(declared.includes('json')&&!r.headers.has('content-disposition')){
  const error=record(parse(bytes.toString('utf8')));
  if(typeof error?.code==='number'&&error.code!==0)throw new Failure('feishu_resource_'+error.code);
 }
 const blob=bytes.toString('base64');
 if(item.kind==='audio'&&audioTypes.has(declared))return {type:'audio' as const,data:blob,mimeType:declared};
 const mimeType=item.kind==='video'&&videoTypes.has(declared)?declared:'application/octet-stream';
 // An embedded resource, not a link that exposes a token or a presigned URL.
 return {type:'resource' as const,resource:{uri:'feishu-message-resource://source/'+id+'/'+index,mimeType,blob}};
}


export async function scopedSource(env:Env,id:string){
 const {msg,token}=await getSource(env,id);
 const chat=msg.chat_id;
 if(typeof chat!=='string'||!/^oc_[A-Za-z0-9_-]{5,128}$/.test(chat))throw new Failure('source_chat_unavailable');
 const source=await env.DB.prepare('SELECT chat_kind,scope FROM progress WHERE id=?')
  .bind(deliveryKey(env,id,'progress')).first<{chat_kind:string|null,scope:string}>();
 if(!source||source.scope!==deliveryKey(env,chat,'chat'))throw new Failure('not_verified_source_chat');
 return {chat,token,msg,chatKind:source.chat_kind};
}
export async function authorizedGroup(env:Env,id:string){
 const {chat,token,chatKind}=await scopedSource(env,id).catch(e=>{
  if(e instanceof Failure&&e.category==='not_verified_source_chat')throw new Failure('not_verified_group_source');
  throw e;
 });
 if(chatKind!=='group')throw new Failure('not_verified_group_source');
 return {chat,token};
}
export async function readGroupTabs(env:Env,id:string){
 const {chat,token}=await authorizedGroup(env,id);
 const r=await api(env,'im/v1/chats/'+chat+'/chat_tabs/list_tabs',undefined,token);
 if(!Array.isArray(r.data?.chat_tabs))throw new Failure('chat_tabs_unavailable');
 return {conversation_id:chat,tabs:r.data.chat_tabs};
}

function sourceUrls(msg:Source):string[]{
 const body=record(parse(msg.body.content));
 if(!body)return [];
 if(msg.msg_type==='text'&&typeof body.text==='string'){
  return body.text.match(/https:\/\/[^\s<>"'，。；）】]+/gu)??[];
 }
 if(msg.msg_type!=='post')return [];
 const paragraphs=Array.isArray(body.content)?[body.content]:Object.values(body)
  .map(locale=>record(locale)?.content).filter(Array.isArray);
 const urls:string[]=[];
 for(const rows of paragraphs)for(const row of rows)if(Array.isArray(row))for(const node of row){
  const item=record(node);
  if(item?.tag==='a'&&typeof item.href==='string')urls.push(item.href);
 }
 return urls;
}
export async function readLinkedDocument(env:Env,id:string,url:string){
 const {msg,token}=await getSource(env,id);
 if(!sourceUrls(msg).includes(url))throw new Failure('link_not_on_source_message');
 // Read protected content only from an explicit owner DM. In groups preserve the URI.
 const source=await env.DB.prepare('SELECT chat_kind FROM progress WHERE id=?')
  .bind(deliveryKey(env,id,'progress')).first<{chat_kind:string|null}>();
 if(source?.chat_kind!=='p2p')throw new Failure('protected_link_requires_owner_dm');
 let u:URL;
 try{u=new URL(url)}catch{throw new Failure('unsupported_document_link')}
 const path=/^\/(docx|wiki)\/([A-Za-z0-9]{5,128})\/?$/.exec(u.pathname);
 if(u.protocol!=='https:'||u.username||u.password||u.port||!/(^|\.)(feishu\.cn|larksuite\.com)$/.test(u.hostname)||!path){
  throw new Failure('unsupported_document_link');
 }
 let documentId=path[2];
 if(path[1]==='wiki'){
  const r=await api(env,'wiki/v2/spaces/get_node?token='+documentId,undefined,token);
  const node=r.data?.node;
  if(node?.obj_type!=='docx'||typeof node.obj_token!=='string'||!/^[A-Za-z0-9]{5,128}$/.test(node.obj_token)){
   throw new Failure('unsupported_wiki_node_type');
  }
  documentId=node.obj_token;
 }
 // Fixed API origin and validated opaque identifiers; never fetch the original URL.
 const r=await api(env,'docx/v1/documents/'+documentId+'/raw_content',undefined,token);
 if(typeof r.data?.content!=='string')throw new Failure('document_content_unavailable');
 return {url,content:r.data.content};
}
