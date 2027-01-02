// Bind only a trusted, authorized Feishu MCP call transport. No shell, external URLs,
// arbitrary recipients, file keys or user tokens are accepted by the server.
import {execFileSync,spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';
const script=fileURLToPath(new URL('./feishu-media.mjs',import.meta.url));
const read=(...args)=>JSON.parse(execFileSync(process.execPath,[script,...args.map(String)],{encoding:'utf8',maxBuffer:400000}));
const check=result=>{
 const text=result.content?.[0]?.text;
 const value=result.structuredContent??(typeof text==='string'?JSON.parse(text):result);
 if(!value||typeof value!=='object'||Array.isArray(value)||value.ok===false&&!value.error)throw Error('invalid_transfer_response');
 if(value.error||result.isError)throw Error(value.error??'transfer_failed');
 return value;
};
export function localInfo(path){return read('inspect',path)}
export async function stageFile(call,{message_id,conversation_id},path,{kind,mime,duration_ms=0,reply_in_thread=false,mixed_text=/** @type {string|undefined} */(undefined)}){
 const ctx={message_id,conversation_id};
 const info=localInfo(path);
 const start=check(await call('feishu_upload_begin',{...ctx,...info,kind,mime,...(mixed_text===undefined?{}:{mixed_text}),...(duration_ms?{duration_ms}:{}),reply_in_thread}));
 if(start.state==='sent')return start;
 const {transfer_id,chunk_size}=start;
 if(!Number.isSafeInteger(chunk_size)||chunk_size<=0||chunk_size>196608)throw Error('invalid_chunk_size');
 for(let offset=0;offset<info.size;offset+=chunk_size){
  const page=read('part',path,offset,chunk_size);
  const ack=check(await call('feishu_upload_part',{...ctx,transfer_id,...page}));
  if(ack.next_offset!==Math.min(offset+chunk_size,info.size))throw Error('invalid_part_ack');
 }
 // Staging never sends. Only use this separate reply argument object after
 // verifying explicit authorization for the file and the original audience.
 return {state:'pending',...info,reply:{...ctx,transfer_id,sha256:info.sha256}};
}
export async function receiveFile(call,{message_id,conversation_id},index,absoluteNewFile){
 const ctx={message_id,conversation_id};
 const begin=check(await call('feishu_download_begin',{...ctx,index}));
 const session={...ctx,transfer_id:begin.transfer_id};
 const sink=spawn(process.execPath,[script,'save',absoluteNewFile,String(begin.size),begin.sha256],{stdio:['pipe','pipe','ignore']});
 let output='';
 sink.stdout.on('data',chunk=>{output+=chunk});
 sink.stdin.on('error',()=>{});
 const finish=once(sink,'close');
 try{
  let offset=0;
  do{
   const page=check(await call('feishu_download_part',{...session,offset}));
   const length=Math.min(begin.page_size,begin.size-offset);
   if(!Number.isSafeInteger(length)||length<1||page.offset!==offset||page.next_offset!==(offset+length===begin.size?null:offset+length))throw Error('invalid_page');
   await new Promise((resolve,reject)=>sink.stdin.write(JSON.stringify(page)+'\n',e=>e?reject(e):resolve()));
   offset=page.next_offset;
  }while(offset!==null);
  sink.stdin.end();
  const [code]=await finish;
  if(code!==0)throw Error('save_or_integrity_check_failed');
  const saved=JSON.parse(output);
  if(saved.sha256!==begin.sha256||saved.size!==begin.size)throw Error('incomplete_download');
  return saved;
 }finally{
  sink.stdin.end();
  await finish;
  await call('feishu_transfer_close',session).catch(()=>null);
 }
}
