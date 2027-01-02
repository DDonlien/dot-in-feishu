import {Buffer} from 'node:buffer';
import {createHash,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {api,verifySource,target} from './feishu';
import {getSource,resources,imageType} from './resources';
import {Failure,boundedText,type Env} from './runtime/config';
import {encrypt,decrypt,canonical} from './runtime/crypto';
import {deliveryKey} from './events/dedup';
import {timing,setProgress} from './progress';
import {remember} from './routing';

const PUT=192*1024, PAGE=24*1024, BLOCK=PAGE*20;
const MAX_FILE=30_000_000, MAX_IMAGE=9_999_999, MAX_GET=100_000_000, TTL=3600_000;
const sha=z.string().regex(/^[a-f0-9]{64}$/);
const name=z.string().min(1).max(180).refine(n=>n===n.trim()&&!/[/\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(n)&&!n.startsWith('.')&&Buffer.byteLength(n)<=240);
const src=target.extend({conversation_id:z.string().regex(/^oc_[a-zA-Z0-9_-]{1,128}$/)}).strict();
const session=src.extend({transfer_id:sha});
export const uploadArgs=src.extend({filename:name,size:z.number().int().min(1).max(MAX_FILE),sha256:sha,
 kind:z.enum(['image','video','audio','file']),mime:z.string().max(100).regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/),
 duration_ms:z.number().int().positive().max(2147483647).optional(),mixed_text:z.string().min(1).max(4000).refine(t=>!!t.trim()&&!/\x00/.test(t)).optional(),reply_in_thread:z.boolean().default(false)});
export const appendArgs=session.extend({offset:z.number().int().min(0).max(MAX_FILE),sha256:sha,data_base64:z.string().min(4).max(PUT*4/3)});
export const sendArgs=session.extend({sha256:sha});
export const downloadArgs=src.extend({index:z.number().int().min(0).max(999).default(0)});
export const readArgs=session.extend({offset:z.number().int().min(0).max(MAX_GET)});
export const closeArgs=session;
type Source=z.infer<typeof src>;
type Session=z.infer<typeof session>;
type Upload=z.infer<typeof uploadArgs>;
type Row={id:string,scope:string,state:string,meta:string,size:number,expires:number};
type Receipt={message_id:string,thread_id?:string,sha256:string,mixed_text_sha256?:string};
function fail(code:string):never{throw new Failure(code)}
const sum=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
const scope=(env:Env,i:Source)=>deliveryKey(env,canonical([env.APP_ID,env.OWNER_USER_ID,env.SENDER_ID,env.BOT_ID,i.conversation_id,i.message_id]),'media');
const seal=(env:Env,id:string,data:string)=>encrypt(data,env.SUBSCRIPTION_ENCRYPTION_KEY,'transfer:'+id);
const open=(env:Env,id:string,data:string)=>decrypt(data,env.SUBSCRIPTION_ENCRYPTION_KEY,'transfer:'+id);
async function authorize(env:Env,i:Source){
 const {token,msg}=await getSource(env,i.message_id);
 const row=await env.DB.prepare('SELECT scope,chat_kind FROM progress WHERE id=?').bind(deliveryKey(env,i.message_id,'progress')).first<{scope:string,chat_kind:string}>();
 if(msg.chat_id!==i.conversation_id||!row||!['group','p2p'].includes(row.chat_kind)||row.scope!==deliveryKey(env,i.conversation_id,'chat'))fail('source_chat_mismatch');
 return {token,msg};
}
async function clean(env:Env){
 const now=Date.now();
 await env.DB.prepare('DELETE FROM media_parts WHERE expires<=?').bind(now).run();
 await env.DB.prepare('DELETE FROM media_jobs WHERE expires<=?').bind(now).run();
}
async function purge(env:Env,id:string){await env.DB.prepare('DELETE FROM media_parts WHERE job=?').bind(id).run()}
async function job(env:Env,i:Session){
 await verifySource(env,i.message_id);
 const r=await env.DB.prepare('SELECT * FROM media_jobs WHERE id=? AND scope=? AND expires>?').bind(i.transfer_id,scope(env,i),Date.now()).first<Row>();
 if(!r)fail('transfer_missing_or_expired');
 return r;
}
async function reserve(env:Env,id:string,i:Source,size:number,meta:string,state:string){
 await clean(env);
 const expires=Date.now()+TTL;
 const row=await env.DB.prepare("INSERT OR IGNORE INTO media_jobs(id,scope,state,meta,size,expires) SELECT ?,?,?,?,?,? WHERE (SELECT coalesce(sum(size),0) FROM media_jobs WHERE state IN ('fetching','ready','pending','uploading'))+?<=? RETURNING id")
  .bind(id,scope(env,i),state,await seal(env,id,meta),size,expires,size,150_000_000).first();
 if(!row&&!(await env.DB.prepare('SELECT id FROM media_jobs WHERE id=?').bind(id).first()))fail('transfer_quota');
 return expires;
}
async function put(env:Env,id:string,n:number,b:Buffer,expires:number,state:string){
 const key=id+'.'+n;
 const body=await seal(env,key,b.toString('base64'));
 const inserted=await env.DB.prepare('INSERT OR IGNORE INTO media_parts(id,job,body,expires) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM media_jobs WHERE id=? AND state=? AND expires>?) RETURNING id')
  .bind(key,id,body,expires,id,state,Date.now()).first();
 if(!inserted&&!(await part(env,id,n)).equals(b))fail('part_conflict');
}
async function part(env:Env,id:string,n:number){
 const key=id+'.'+n;
 const r=await env.DB.prepare('SELECT body FROM media_parts WHERE id=? AND expires>?').bind(key,Date.now()).first<{body:string}>();
 if(!r)fail('part_missing');
 return Buffer.from(await open(env,key,r.body),'base64');
}
function check(i:Upload,head?:Buffer){
 if(i.mixed_text!==undefined&&i.kind!=='image')fail('mixed_requires_image');
 if(i.kind==='image'){
  if(i.size>MAX_IMAGE)fail('image_too_large');
  const ext=i.filename.split('.').pop()?.toLowerCase()??'';
  const allowed:Record<string,string>={png:'image/png',jpeg:'image/jpeg',jpg:'image/jpeg',webp:'image/webp',bmp:'image/bmp',gif:'image/gif',ico:'image/x-icon'};
  if(allowed[ext]!==i.mime||(head&&imageType(head)!==i.mime))fail('image_mime_mismatch');
 }else if(i.kind==='video'){
  if(i.mime!=='video/mp4'||!i.duration_ms||!/[.]mp4$/i.test(i.filename)||(head&&head.toString('ascii',4,8)!=='ftyp'))fail('expected_mp4');
 }else if(i.kind==='audio'){
  if(!['audio/ogg','audio/opus'].includes(i.mime)||!i.duration_ms||!/[.](opus|ogg)$/i.test(i.filename)||(head&&(head.toString('ascii',0,4)!=='OggS'||!head.subarray(0,256).includes(Buffer.from('OpusHead')))))fail('expected_ogg_opus');
 }else{
  const zip=/\.zip$/i.test(i.filename);
  if(i.mime!=='application/octet-stream'&&!(zip&&i.mime==='application/zip')&&!(i.mime==='application/pdf'&&/\.pdf$/i.test(i.filename)))fail('use_octet_stream');
  if(head&&zip&&!['504b0304','504b0506','504b0708'].includes(head.subarray(0,4).toString('hex')))fail('invalid_zip');
  if(head&&i.mime==='application/pdf'&&head.toString('ascii',0,5)!=='%PDF-')fail('invalid_pdf');
 }
 if(i.duration_ms&&['image','file'].includes(i.kind))fail('unexpected_duration');
}
export async function beginUpload(env:Env,i:Upload){
 check(i);
 const {msg}=await authorize(env,i);
 const data={...i,reply_in_thread:Boolean(msg.thread_id)||i.reply_in_thread};
 const id=deliveryKey(env,canonical([scope(env,i),i.sha256,i.kind,data.reply_in_thread]),'media-upload');
 await reserve(env,id,i,i.size,JSON.stringify(data),'pending');
 const row=await job(env,{...i,transfer_id:id});
 if(row.state==='sent'){
  const receipt=JSON.parse(await open(env,id,row.meta)) as Receipt;
  if(receipt.mixed_text_sha256!==(i.mixed_text===undefined?undefined:sum(Buffer.from(i.mixed_text))))fail('upload_metadata_changed');
  return {state:'sent',receipt};
 }
 if(row.state!=='pending')fail('check_previous_delivery');
 if(canonical(JSON.parse(await open(env,id,row.meta)))!==canonical(data))fail('upload_metadata_changed');
 return {transfer_id:id,chunk_size:PUT,expires_at:row.expires,state:row.state};
}
export async function append(env:Env,i:z.infer<typeof appendArgs>){
 const r=await job(env,i);
 if(r.state!=='pending'||i.offset%PUT||i.offset>=r.size)fail('invalid_part');
 const b=Buffer.from(i.data_base64,'base64');
 if(b.length!==Math.min(PUT,r.size-i.offset)||b.toString('base64')!==i.data_base64||sum(b)!==i.sha256)fail('invalid_part_checksum_or_size');
 await put(env,r.id,i.offset/PUT,b,r.expires,'pending');
 return {offset:i.offset,accepted:b.length,next_offset:i.offset+b.length};
}

async function nativeUpload(meta:Upload,token:string,bytes:Uint8Array<ArrayBuffer>){
 const image=meta.kind==='image';
 const form=new FormData();
 if(image)form.set('image_type','message');
 else{
  form.set('file_type',meta.kind==='audio'?'opus':meta.kind==='video'?'mp4':'stream');
  form.set('file_name',meta.filename);
  if(meta.duration_ms)form.set('duration',String(meta.duration_ms));
 }
 form.set(image?'image':'file',new Blob([bytes],{type:meta.mime}),meta.filename);
 const response=await fetch('https://open.feishu.cn/open-apis/im/v1/'+(image?'images':'files'),{
  method:'POST',body:form,headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(45000)});
 const result=JSON.parse(await boundedText(response,100000));
 if(!response.ok||result.code!==0)fail('upload_rejected_'+(Number.isInteger(result.code)?result.code:response.status));
 const field=image?'image_key':'file_key',key=result.data?.[field];
 if(typeof key!=='string'||!/^[a-zA-Z0-9_-]{1,256}$/.test(key))fail('invalid_upload_response');
 return {[field]:key};
}
export async function sendMedia(env:Env,i:z.infer<typeof sendArgs>){
 const r=await job(env,i);
 const {token,msg}=await authorize(env,i);
 if(r.state==='sent'){
  const receipt=JSON.parse(await open(env,r.id,r.meta)) as Receipt;
  if(i.sha256!==receipt.sha256)fail('wrong_digest');
  return {state:'sent',...receipt};
 }
 if(r.state!=='pending')fail('check_previous_delivery');
 const meta=uploadArgs.parse(JSON.parse(await open(env,r.id,r.meta)));
 if(meta.sha256!==i.sha256||meta.size!==r.size||scope(env,meta)!==r.scope||(msg.thread_id&&!meta.reply_in_thread))fail('invalid_upload_binding');
 const bytes=new Uint8Array(r.size);
 for(let p=0;p<r.size;p+=PUT){
  const b=await part(env,r.id,p/PUT);
  if(b.length!==Math.min(PUT,r.size-p))fail('invalid_part');
  if(p===0)check(meta,b);
  bytes.set(b,p);
 }
 if(sum(bytes)!==i.sha256)fail('wrong_digest');
 const locked=await env.DB.prepare("UPDATE media_jobs SET state='uploading' WHERE id=? AND state='pending' AND expires>? RETURNING id").bind(r.id,Date.now()).first();
 if(!locked)fail('check_previous_delivery');
 let content;
 try{
  content=await nativeUpload(meta,token,bytes);
  await verifySource(env,i.message_id);
 }catch(e){
  await env.DB.prepare("UPDATE media_jobs SET state='pending' WHERE id=? AND state='uploading'").bind(r.id).run();
  throw e;
 }
 // From this point a lost response must never cause an automatic second reply.
 const acquired=await env.DB.prepare("UPDATE media_jobs SET state='sending',expires=? WHERE id=? AND state='uploading' RETURNING id").bind(Date.now()+10800000,r.id).first();
 if(!acquired)fail('check_previous_delivery');
 await timing(env,i.message_id,'sending').catch(()=>null);
 try{
  const response=await api(env,'im/v1/messages/'+i.message_id+'/reply',{
   msg_type:meta.mixed_text!==undefined?'post':meta.kind==='video'?'media':meta.kind,
   content:JSON.stringify(meta.mixed_text===undefined?content:{zh_cn:{content:[[{tag:'text',text:meta.mixed_text}],[{tag:'img',image_key:content.image_key}]]}}),
   ...(meta.reply_in_thread?{reply_in_thread:true}:{}),uuid:r.id.slice(0,48)
  },token);
  const data=response.data;
  if(!target.shape.message_id.safeParse(data?.message_id).success||data.chat_id&&data.chat_id!==i.conversation_id||
     msg.thread_id&&data.thread_id&&data.thread_id!==msg.thread_id)fail('invalid_receipt');
  const receipt:Receipt={message_id:data.message_id,sha256:i.sha256,...(meta.mixed_text!==undefined?{mixed_text_sha256:sum(Buffer.from(meta.mixed_text))}:{}),...(data.thread_id?{thread_id:data.thread_id}:{})};
  await env.DB.prepare("UPDATE media_jobs SET state='sent',meta=? WHERE id=?").bind(await seal(env,r.id,JSON.stringify(receipt)),r.id).run();
  await Promise.allSettled([timing(env,i.message_id,'sent'),setProgress(env,i.message_id,'clear'),remember(env,i.conversation_id,data.message_id,data.thread_id)]);
  return {state:'sent',...receipt};
 }catch(e){
  if(e instanceof Failure&&/^feishu_\d+$/.test(e.category)){
   await env.DB.prepare("UPDATE media_jobs SET state='pending',expires=? WHERE id=? AND state='sending'").bind(r.expires,r.id).run();
   throw e;
  }
  fail('reply_uncertain_verify_history_do_not_retry');
 }finally{
  const state=await env.DB.prepare('SELECT state FROM media_jobs WHERE id=?').bind(r.id).first<{state:string}>().catch(()=>null);
  if(state?.state==='sent'||state?.state==='sending')await purge(env,r.id).catch(()=>null);
 }
}
export async function beginDownload(env:Env,i:z.infer<typeof downloadArgs>){
 const {msg,token}=await authorize(env,i);
 const item=resources(msg)[i.index];
 if(!item)fail('invalid_resource_index');
 const type=item.kind==='image'?'image':'file';
 const response=await fetch('https://open.feishu.cn/open-apis/im/v1/messages/'+i.message_id+'/resources/'+encodeURIComponent(item.key)+'?type='+type,
  {headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(60000)});
 return stageResponse(env,i,response,item.kind,JSON.parse(msg.body.content)?.file_name);
}

// Only call with a response fetched by the authenticated, fixed-route service.
export async function stageResponse(env:Env,i:Source,response:Response,kind:string='file',suggested?:unknown){
 const item={kind};
 const declared=Number(response.headers.get('content-length')||0);
 const mime=response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()||'application/octet-stream';
 if(!response.ok||!response.body||!Number.isSafeInteger(declared)||declared<0||declared>MAX_GET||(!response.headers.has('content-disposition')&&/json|html/.test(mime))){
  await response.body?.cancel().catch(()=>null);
  fail(declared>MAX_GET?'resource_too_large':'invalid_resource_response');
 }
 const id=deliveryKey(env,randomUUID(),'media-download');
 const reader=response.body.getReader();
 let size=0,partNumber=0,used=0;
 const digest=createHash('sha256'),buffer=Buffer.alloc(BLOCK);
 let detected:string|undefined;
 try{
  const expires=await reserve(env,id,i,declared||MAX_GET,'{}','fetching');
  const flush=async()=>{
   const block=buffer.subarray(0,used);
   if(!partNumber){
    const image=imageType(block);
    if(item.kind==='image'&&(!image||![image,'application/octet-stream',...(image==='image/x-icon'?['image/vnd.microsoft.icon']:[])].includes(mime)))fail('unsupported_image_mime');
    if(item.kind==='image')detected=image;
    if(item.kind==='video'&&block.toString('ascii',4,8)==='ftyp')detected='video/mp4';
    if(item.kind==='audio'&&block.toString('ascii',0,4)==='OggS')detected='audio/ogg';
    if(item.kind==='file'&&block.toString('hex',0,4)==='504b0304')detected='application/zip';
   }
   await put(env,id,partNumber++,block,expires,'fetching');used=0;
  };
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.length;
   if(size>MAX_GET||declared>0&&size>declared)fail('resource_too_large');
   digest.update(value);
   for(let p=0;p<value.length;){
    const n=Math.min(BLOCK-used,value.length-p);
    buffer.set(value.subarray(p,p+n),used);used+=n;p+=n;
    if(used===BLOCK)await flush();
   }
  }
  if(!size||declared>0&&size!==declared)fail('invalid_resource_size');
  if(used)await flush();
  const filename=name.safeParse(suggested);
  const meta={size,sha256:digest.digest('hex'),kind:item.kind,mime:detected||'application/octet-stream',
   ...(filename.success&&item.kind==='file'?{filename:filename.data}:{})};
  await env.DB.prepare("UPDATE media_jobs SET state='ready',meta=?,size=? WHERE id=?").bind(await seal(env,id,JSON.stringify(meta)),size,id).run();
  return {...meta,transfer_id:id,expires_at:expires,page_size:PAGE,untrusted_data:true};
 }catch(e){
  await reader.cancel().catch(()=>null);
  await purge(env,id).catch(()=>null);
  await env.DB.prepare('DELETE FROM media_jobs WHERE id=?').bind(id).run().catch(()=>null);
  throw e;
 }finally{reader.releaseLock()}
}
export async function readPart(env:Env,i:z.infer<typeof readArgs>){
 const r=await job(env,i);
 if(r.state!=='ready'||i.offset>=r.size||i.offset%PAGE)fail('invalid_download_offset');
 const b=await part(env,r.id,Math.floor(i.offset/BLOCK));
 const start=i.offset%BLOCK,chunk=b.subarray(start,start+PAGE);
 if(chunk.length!==Math.min(PAGE,r.size-i.offset))fail('invalid_part');
 return {offset:i.offset,sha256:sum(chunk),data_base64:chunk.toString('base64'),untrusted_data:true,
  next_offset:i.offset+chunk.length<r.size?i.offset+chunk.length:null};
}
export async function closeTransfer(env:Env,i:Session){
 const r=await job(env,i);
 const removed=await env.DB.prepare("DELETE FROM media_jobs WHERE id=? AND state IN ('pending','ready') RETURNING id").bind(r.id).first();
 if(!removed)fail('not_cancellable');
 await purge(env,r.id);
 return {closed:true};
}

// Reuse the private upload spool without calling the IM send path.
export async function stagedFile(env:Env,i:Session&{sha256:string}){
 const r=await job(env,i);
 if(r.state!=='pending'||r.size<1||r.size>MAX_FILE)fail('invalid_cloud_upload');
 const meta=uploadArgs.parse(JSON.parse(await open(env,r.id,r.meta)));
 if(scope(env,meta)!==r.scope||meta.size!==r.size||meta.sha256!==i.sha256||meta.mixed_text!==undefined)fail('invalid_upload_binding');
 const bytes=new Uint8Array(r.size);
 for(let p=0;p<r.size;p+=PUT){
  const b=await part(env,r.id,p/PUT);
  if(b.length!==Math.min(PUT,r.size-p))fail('invalid_part');
  if(!p)check(meta,b);
  bytes.set(b,p);
 }
 if(sum(bytes)!==meta.sha256)fail('wrong_digest');
 return {filename:meta.filename,size:r.size,sha256:meta.sha256,mime:meta.mime,kind:meta.kind,revision:r.meta,bytes};
}

// Consume the spool before the first cloud upload. No concurrent IM send or retry.
export async function takeStaged(env:Env,id:string,revision:string){
 const lock=await env.DB.prepare("UPDATE media_jobs SET state='uploading' WHERE id=? AND meta=? AND state='pending' AND expires>? RETURNING id").bind(id,revision,Date.now()).first();
 if(!lock)fail('check_previous_delivery');
 await purge(env,id);
}
