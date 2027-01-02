import {it,expect,vi,afterEach,beforeEach} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {handleMcp} from '../lib/mcp/server';
import {track} from '../lib/progress';

import {claimDelivery,finishDelivery} from '../lib/events/dedup';
import type {Env} from '../lib/runtime/config';

let db:DatabaseSync,env:Env;
beforeEach(()=>{
 db=new DatabaseSync(':memory:');
 for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+f,'utf8'));
 env={APP_ID:'fixture',BOT_ID:'bot',OWNER_USER_ID:'owner',FEISHU_APP_SECRET:'test-only',SENDER_ID:'sender',SITES_IDENTITY_VERIFIED:'true',
  SUBSCRIPTION_ENCRYPTION_KEY:Buffer.alloc(32,2).toString('base64'),
  DB:{prepare(sql:string){return {bind(...args:string[]){return {first:async()=>db.prepare(sql).get(...args),run:async()=>db.prepare(sql).run(...args),all:async()=>({results:db.prepare(sql).all(...args)})}}}}}} as unknown as Env;
});
afterEach(()=>{vi.unstubAllGlobals();db.close()});
function incoming(message_id:string,text='request',parent_id:string|null=null,conversation_id='oc_fixture'){
 return {message_id,text,parent_id,root_id:null,conversation_id,message_type:'text'};
}
async function authorize(id:string,chat_type='p2p'){
 const now=Date.now();
 const claim=await claimDelivery(env,id,'source',now);
 if(!claim)throw Error('test authorization not inserted');
 await finishDelivery(env,claim,'delivered',now);
 await track(env,{...incoming(id),chat_type},now,now,'fixture');
}
async function rpc(method:string,params?:object,owner='owner'){
 const response=await handleMcp(new Request('https://example.invalid/mcp',{method:'POST',headers:{
  'content-type':'application/json','mcp-protocol-version':'2026-07-28','mcp-method':method,...(method==='tools/call'?{'mcp-name':(params as {name:string}).name}:{}),'accept':'application/json, text/event-stream','oai-authenticated-user-id':owner},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method,params:{...params,_meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}}}})}),env);
 if(response.status!==200)throw Error('unexpected MCP status '+response.status+' '+await response.text());
 const text=await response.text();
 return JSON.parse(text.startsWith('event:')?text.split('\n').find(l=>l.startsWith('data:'))!.slice(5):text).result;
}
const tool=(name:string,args:object)=>rpc('tools/call',{name,arguments:args});
const result=(r:{content:{text:string}[]})=>JSON.parse(r.content[0].text);
const api=(data:object)=>Response.json({code:0,data});
const token=()=>Response.json({code:0,tenant_access_token:'fake',expire:7200});

import {createHash} from 'node:crypto';
import {uploadArgs} from '../lib/media';
const src={message_id:'om_input1',conversation_id:'oc_fixture'};
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const call=async(name:string,input:object)=>result(await tool('feishu_'+name,{...(name==='read_file'?{message_id:src.message_id}:src),...input}));
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
async function fixture(bytes:Buffer,kind='file',thread=false){
 const source={message_id:src.message_id,chat_id:src.conversation_id,msg_type:kind==='video'?'media':kind,
  sender:{id:'sender',sender_type:'user'},thread_id:thread?'omt_existing':undefined,
  body:{content:JSON.stringify({file_key:'file_fixture',image_key:'img_fixture',file_name:'safe.zip'})}};
 const log={uploads:[] as FormData[],replies:[] as any[],lost:false,source,oversize:false};
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(!url.startsWith('https://open.feishu.cn/open-apis/'))throw Error('not an official route');
  if(url.includes('tenant_access_token'))return token();
  if(url.includes('/reactions'))return api({reaction_id:'fixture'});
  if(url.endsWith('messages/om_input1'))return api({items:[source]});
  if(url.includes('/resources/'))return new Response(new Uint8Array(bytes),{headers:{'Content-Type':'application/octet-stream','Content-Length':String(log.oversize?100000001:bytes.length)}});
  if(url.endsWith('/files')||url.endsWith('/images')){
   const request=new Request(url,init);
   if(!request.headers.get('content-type')?.startsWith('multipart/form-data; boundary='))throw Error('missing multipart boundary');
   log.uploads.push(await request.formData());
   return api(url.endsWith('/images')?{image_key:'img_ready'}:{file_key:'file_ready'});
  }
  if(url.endsWith('messages/om_input1/reply')){
   log.replies.push(JSON.parse(String(init.body)));
   if(log.lost)throw Error('ambiguous');
   return api({message_id:'om_receipt',chat_id:src.conversation_id,thread_id:source.thread_id});
  }
  throw Error('unexpected route');
 });
 await authorize(src.message_id);
 return log;
}
async function prepare(bytes:Buffer,meta:object={}){
 const info={filename:'safe.bin',kind:'file',mime:'application/octet-stream',size:bytes.length,sha256:sha(bytes),...meta};
 const job=await call('upload_begin',info);
 expect(job.state).toBe('pending');
 const transfer_id=job.transfer_id;
 for(let offset=0;offset<bytes.length;offset+=job.chunk_size){
  const part=bytes.subarray(offset,offset+job.chunk_size);
  const input={transfer_id,offset,data_base64:part.toString('base64'),sha256:sha(part)};
  expect((await call('upload_part',input)).accepted).toBe(part.length);
  if(!offset)expect((await call('upload_part',input)).accepted).toBe(part.length);
 }
 return {transfer_id,sha256:info.sha256};
}
const cases=[
 ['image','tile.png','image/png',png,'image','message'],
 ['video','clip.mp4','video/mp4',Buffer.from('000000186674797069736f6d','hex'),'media','mp4'],
 ['audio','voice.opus','audio/ogg',Buffer.from('OggS.......OpusHead'),'audio','opus'],
 ['file','safe.zip','application/zip',Buffer.concat([Buffer.from('504b0506','hex'),Buffer.alloc(18)]),'file','stream'],
 ['file','附件.7z','application/octet-stream',Buffer.alloc(2700000,123),'file','stream']
] as const;
for(const [kind,filename,mime,bytes,type,category] of cases){
 it('encodes multipart and replies once in the source thread for '+filename,async()=>{
  const log=await fixture(bytes,kind,true);
  const job=await prepare(bytes,{filename,mime,kind,...(['audio','video'].includes(kind)?{duration_ms:750}:{})});
  const r=await call('upload_reply',job);
  expect(r).toMatchObject({state:'sent',message_id:'om_receipt'});
  expect((await call('upload_reply',job)).message_id).toBe(r.message_id);
  expect(log.uploads).toHaveLength(1);expect(log.replies).toHaveLength(1);
  const form=log.uploads[0],field=kind==='image'?'image':'file';
  expect(form.get(field+'_type')).toBe(category);
  const file=form.get(field) as File;
  expect(file.name).toBe(filename);expect(file.type).toBe(mime);
  expect(sha(Buffer.from(await file.arrayBuffer()))).toBe(job.sha256);
  expect(log.replies[0]).toMatchObject({msg_type:type,reply_in_thread:true});
  expect(JSON.parse(log.replies[0].content)).toEqual(kind==='image'?{image_key:'img_ready'}:{file_key:'file_ready'});
  expect(db.prepare('SELECT count(*) n FROM media_parts').get()?.n).toBe(0);
 });
 it('downloads exact bytes and purges '+filename,async()=>{
  await fixture(bytes,kind);
  const job=await call('download_begin',{});
  expect(job.sha256).toBe(sha(bytes));
  const parts:Buffer[]=[];let offset:number|null=0;
  do{
   const page=await call('download_part',{transfer_id:job.transfer_id,offset});
   const chunk=Buffer.from(page.data_base64,'base64');expect(sha(chunk)).toBe(page.sha256);
   expect(page.offset).toBe(offset);parts.push(chunk);offset=page.next_offset;
  }while(offset!==null);
  expect(sha(Buffer.concat(parts))).toBe(sha(bytes));
  expect(await call('transfer_close',{transfer_id:job.transfer_id})).toEqual({closed:true});
  expect((await call('download_part',{transfer_id:job.transfer_id,offset:0})).error).toBeTruthy();
 });
}
it('rejects foreign sources, chats, oversized resources and stale jobs',async()=>{
 const log=await fixture(png);
 expect((await call('download_begin',{message_id:'om_unknown'})).error).toBe('not_received_or_expired');
 expect((await call('download_begin',{conversation_id:'oc_wrong'})).error).toBe('source_chat_mismatch');
 log.source.sender.id='other';
 expect((await call('download_begin',{})).error).toBe('not_owner_message');
 log.source.sender.id='sender';log.oversize=true;
 expect((await call('download_begin',{})).error).toBe('resource_too_large');
 const job=await prepare(png);
 expect((await call('upload_reply',{...job,conversation_id:'oc_wrong'})).error).toBeTruthy();
 db.exec('UPDATE media_jobs SET expires=0');
 expect((await call('upload_reply',job)).error).toBeTruthy();
 expect(log.uploads).toHaveLength(0);
});
it('verifies whole file, part hashes, MIME, offsets and conflicting duplicates',async()=>{
 const log=await fixture(png);
 const info={...src,filename:'file.png',kind:'image',mime:'image/png',size:png.length,sha256:sha(png)};
 expect(uploadArgs.safeParse({...info,filename:'../file'}).success).toBe(false);
 expect(uploadArgs.safeParse({...info,size:30000001}).success).toBe(false);
 expect(uploadArgs.safeParse({...info,url:'https://example.invalid'}).success).toBe(false);
 const {transfer_id}=await call('upload_begin',info);
 const bad=Buffer.alloc(png.length,2);
 const part={transfer_id,offset:0,sha256:sha(png),data_base64:bad.toString('base64')};
 expect((await call('upload_part',part)).error).toBe('invalid_part_checksum_or_size');
 expect((await call('upload_part',{...part,offset:1})).error).toBe('invalid_part');
 expect((await call('upload_part',{...part,sha256:sha(bad)})).accepted).toBe(bad.length);
 expect((await call('upload_part',{...part,data_base64:png.toString('base64')})).error).toBe('part_conflict');
 expect((await call('upload_reply',{transfer_id,sha256:sha(png)})).error).toBe('image_mime_mismatch');
 const forged=await prepare(bad,{sha256:sha(png)});
 expect((await call('upload_reply',forged)).error).toBe('wrong_digest');
 expect(log.uploads).toHaveLength(0);
});
it('refuses a second send after losing the original reply response',async()=>{
 const log=await fixture(png);log.lost=true;
 const job=await prepare(png);
 expect((await call('upload_reply',job)).error).toBe('reply_uncertain_verify_history_do_not_retry');
 expect((await call('upload_reply',job)).error).toBe('check_previous_delivery');
 expect((await call('transfer_close',{transfer_id:job.transfer_id})).error).toBe('not_cancellable');
 const again=await call('upload_begin',{filename:'safe.bin',kind:'file',mime:'application/octet-stream',size:png.length,sha256:job.sha256});
 expect(again.error).toBe('check_previous_delivery');
 expect(log.uploads).toHaveLength(1);
 expect(log.replies).toHaveLength(1);
});

it('serializes concurrent replies and replays the persisted receipt',async()=>{
 const log=await fixture(png);
 const job=await prepare(png);
 const attempts=await Promise.all([call('upload_reply',job),call('upload_reply',job)]);
 expect(attempts.some(x=>x.state==='sent')).toBe(true);
 expect((await call('upload_reply',job)).message_id).toBe('om_receipt');
 expect(log.uploads).toHaveLength(1);
 expect(log.replies).toHaveLength(1);
});

import {mkdtempSync,writeFileSync,statSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {crc32} from 'node:zlib';
// A deterministic one-entry ZIP (stored). No platform archiver required.
function sampleZip(data:Buffer){
 const entry=Buffer.from('sample.txt');
 const local=Buffer.alloc(30),central=Buffer.alloc(46),end=Buffer.alloc(22);
 local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(33,12);
 local.writeUInt32LE(crc32(data),14);local.writeUInt32LE(data.length,18);
 local.writeUInt32LE(data.length,22);local.writeUInt16LE(entry.length,26);
 central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);local.copy(central,6,4);
 end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);
 end.writeUInt32LE(central.length+entry.length,12);end.writeUInt32LE(local.length+entry.length+data.length,16);
 return Buffer.concat([local,entry,data,central,entry,end]);
}
import {receiveFile,stageFile} from '../scripts/feishu-transfer.mjs';
it('moves a real private ZIP between disk, MCP, multipart and disk; no automatic send or overwrite',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'feishu-file-test-'));
 try{
  const zip=join(dir,'sample.zip'),saved=join(dir,'received.zip');
  const payload=Buffer.from('Harmless test fixture\n'.repeat(12000));
  writeFileSync(zip,sampleZip(payload));
  const bytes=readFileSync(zip),log=await fixture(bytes);
  const transport=async(name:string,args:object)=>{
   const response=await tool(name,args);
   return name==='feishu_download_part'?{content:response.content}:response;
  };
  const ready=await stageFile(transport,src,zip,{kind:'file',mime:'application/zip'});
  expect(log.replies).toHaveLength(0);
  expect(result(await transport('feishu_upload_reply',ready.reply)).state).toBe('sent');
  expect(log.replies).toHaveLength(1);
  expect((await receiveFile(transport,src,0,saved)).sha256).toBe(sha(bytes));
  if(process.platform!=='win32')expect(statSync(saved).mode&0o777).toBe(0o600);
  await expect(receiveFile(transport,src,0,saved)).rejects.toThrow();
  expect(sha(readFileSync(saved))).toBe(sha(bytes));
  expect(readFileSync(saved).subarray(40,40+payload.length).equals(payload)).toBe(true);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
it('keeps UTF-8 text offsets distinct from binary pages',async()=>{
 const text='a'.repeat(7999)+'🐟结束';
 const log=await fixture(Buffer.from(text));
 log.source.body.content=JSON.stringify({file_name:'fixture.txt',file_key:'file_fixture'});
 const page=await call('read_file',{offset:0});
 expect(page.next_offset).toBe(7999);
 expect((await call('read_file',{offset:page.next_offset})).text).toBe('🐟结束');
 expect((await call('read_file',{offset:8000})).error).toBe('invalid_offset');
});
it('rejects anonymous, malformed and untrusted media operations',async()=>{
 const list=await rpc('tools/list');
 expect(list.tools.map((x:{name:string})=>x.name).filter((n:string)=>/^feishu_(upload|download|transfer)_/.test(n)).sort()).toEqual([
  'feishu_download_begin','feishu_download_part','feishu_transfer_close','feishu_upload_begin','feishu_upload_part','feishu_upload_reply'
 ]);
 expect((await handleMcp(new Request('https://example.invalid/mcp',{method:'POST'}),env)).status).toBe(403);
 const log=await fixture(png);
 log.source.body.content=JSON.stringify({file_key:'https://example.invalid/stolen'});
 expect((await call('download_begin',{})).error).toBe('invalid_resource_index');
 log.source.msg_type='merge_forward';
 expect((await call('download_begin',{})).error).toBe('invalid_resource_index');
});

it('mixed text and original image produce one native post in existing topic; no standalone send, repeated receipt only',async()=>{
 const log=await fixture(png,'image',true);
 const caption='原始布景图\n可复制文本 <at user_id="all">literal</at>';
 const job=await prepare(png,{filename:'scene.png',mime:'image/png',kind:'image',mixed_text:caption});
 expect(log.replies).toHaveLength(0);
 expect(await call('upload_reply',job)).toMatchObject({state:'sent',message_id:'om_receipt'});
 expect(await call('upload_reply',job)).toMatchObject({state:'sent',message_id:'om_receipt'});
 expect(log.replies).toHaveLength(1);expect(log.uploads).toHaveLength(1);
 expect(log.replies[0]).toMatchObject({msg_type:'post',reply_in_thread:true});
 expect(JSON.parse(log.replies[0].content)).toEqual({zh_cn:{content:[[{tag:'text',text:caption}],[{tag:'img',image_key:'img_ready'}]]}});
 expect(sha(Buffer.from(await (log.uploads[0].get('image') as File).arrayBuffer()))).toBe(job.sha256);
 const info={filename:'scene.png',mime:'image/png',kind:'image',size:png.length,sha256:sha(png)};
 expect((await call('upload_begin',{...info,mixed_text:'changed'})).error).toBe('upload_metadata_changed');
 expect((await call('upload_begin',info)).error).toBe('upload_metadata_changed');
 expect(log.replies).toHaveLength(1);
});
it('mixed upload rejects non-image, foreign conversation, unverified sender and uncertain duplicate',async()=>{
 const log=await fixture(png,'image',true);
 const info={filename:'scene.png',mime:'image/png',kind:'image',size:png.length,sha256:sha(png),mixed_text:'copyable'};
 expect((await call('upload_begin',{...info,filename:'a.bin',mime:'application/octet-stream',kind:'file'})).error).toBe('mixed_requires_image');
 expect((await call('upload_begin',{...info,conversation_id:'oc_other'})).error).toBe('source_chat_mismatch');
 log.source.sender.id='guest';
 expect((await call('upload_begin',info)).error).toBe('not_owner_message');
 log.source.sender.id='sender';
 const job=await prepare(png,info);log.lost=true;
 expect((await call('upload_reply',job)).error).toBe('reply_uncertain_verify_history_do_not_retry');
 expect((await call('upload_reply',job)).error).toBe('check_previous_delivery');
 expect(log.replies).toHaveLength(1);expect(log.uploads).toHaveLength(1);
});
