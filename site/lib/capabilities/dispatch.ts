import {readSubscription} from './subscription-read';
import {validateResult} from './contract';
import {api} from '../feishu';
import {setProgress} from '../progress';
import {remember} from '../routing';
import {boundedText,Failure,type Env} from '../runtime/config';
import {stageResponse,stagedFile,takeStaged} from '../media';
import {requiresApproval,resolve,sanitize,fail,request,commit} from './catalog';
import {authorize,preview,consume} from './authority';
import {payload} from './payload';
import {recipient,seal} from './sealed';

const root='https://open.feishu.cn/open-apis/';
type FileData=Awaited<ReturnType<typeof stagedFile>>;
async function multipart(env:Env,path:string,token:string,body:Record<string,unknown>,f:FileData){
 const dir=path.slice(0,-'upload_prepare'.length);
 const prepared=(await api(env,path,{...body,size:f.size,file_name:f.filename},token,'POST')).data;
 const {upload_id,block_size,block_num}=prepared??{};
 if(typeof upload_id!=='string'||!upload_id||!Number.isSafeInteger(block_size)||block_size<1||
    !Number.isSafeInteger(block_num)||block_num>64||block_num!==Math.ceil(f.size/block_size))fail('invalid_block_strategy');
 for(let seq=0;seq<block_num;seq++){
  const bytes=f.bytes.subarray(seq*block_size,(seq+1)*block_size);
  const form=new FormData();
  form.set('upload_id',upload_id);form.set('seq',String(seq));form.set('size',String(bytes.length));
  form.set('file',new Blob([bytes],{type:f.mime}),f.filename);
  const res=await fetch(root+dir+'upload_part',{method:'POST',headers:{Authorization:'Bearer '+token},
   body:form,redirect:'error',signal:AbortSignal.timeout(40000)});
  if(!res.ok||JSON.parse(await boundedText(res,64000)).code!==0)fail('part_unverified_do_not_retry');
 }
 const done=(await api(env,dir+'upload_finish',{upload_id,block_num},token,'POST')).data;
 if(typeof done?.file_token!=='string')fail('upload_unverified_check_destination');
 return {file_token:done.file_token,sha256:f.sha256,size:f.size,parts:block_num};
}
async function upload(path:string,token:string,body:Record<string,unknown>,file:Awaited<ReturnType<typeof stagedFile>>){
 const form=new FormData();
 form.set('file_name',file.filename);
 form.set('size',String(file.size));
 for(const [key,v] of Object.entries(body))form.set(key,typeof v==='string'?v:JSON.stringify(v));
 form.set('file',new Blob([file.bytes],{type:file.mime}),file.filename);
 const res=await fetch(root+path,{method:'POST',headers:{Authorization:'Bearer '+token},body:form,
  redirect:'error',signal:AbortSignal.timeout(40000)});
 const out=JSON.parse(await boundedText(res,64000));
 if(!res.ok||out.code!==0||typeof out.data?.file_token!=='string')fail('upload_unverified_check_destination');
 return {file_token:out.data.file_token,sha256:file.sha256,size:file.size};
}

function incomplete(data:unknown){
 if(!data||typeof data!=='object')return false;
 const obj=data as Record<string,unknown>;
 if(typeof obj.failed_reason==='string'&&obj.failed_reason.trim())return true;
 if(['items','responses','replies','results'].some(k=>Array.isArray(obj[k])&&obj[k].some(row=>row&&typeof row==='object'&&
   (row.success===false||row.ok===false||row.res_code!==undefined&&row.res_code!==0||row.code!==undefined&&row.code!==0))))return true;
 return Object.entries(data).some(([k,v])=>
  /^(invalid_|not_existed_|pending_approval_|failed_|fail_|error_list|errors)/.test(k)&&
  (Array.isArray(v)?v.length>0:typeof v==='number'?v>0:!!v));
}

export async function run(env:Env,value:unknown,mode:'read'|'prepare'|'commit'):Promise<Record<string,unknown>>{
 const proof=mode==='commit'?commit.parse(value):undefined;
 const i=proof?request.parse(Object.fromEntries(Object.entries(proof).filter(([k])=>k!=='issued'&&k!=='confirmation_id'))):request.parse(value);
 const {r,path}=resolve(i,env.APP_ID);
 if(requiresApproval(r)!==(mode!=='read'))fail(requiresApproval(r)?'confirmation_required':'use_read');
 const body=payload(env,i,r);
 const key=r.role==='private'?await recipient(env):undefined;
 const origin=await authorize(env,i,r);
 const {token}=origin;
 const file=i.file?await stagedFile(env,{...i,...i.file}):undefined;
 if(file&&r.op==='sheets.image'&&(file.kind!=='image'||file.size>1_000_000||!['image/png','image/jpeg','image/gif','image/bmp'].includes(file.mime)))fail('sheet_image_limit');
 if(file&&r.op.endsWith('.upload_all')&&file.size>20_000_000)fail('use_upload_parts');
 if(mode==='prepare')return {...preview(env,i,r,file?.revision),app_id:env.APP_ID,actual_target:path,
   ...(file?{file:{filename:file.filename,sha256:file.sha256,size:file.size,mime:file.mime}}:{}),
   ...(r.op==='im.reply.rich'?{reply_in_thread:true}:{})};
 if(proof)await consume(env,proof,origin,file?.revision);
 try{
  if(r.role==='download'){
   const response=await fetch(root+path,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(40000)});
   return {...await stageResponse(env,i,response),untrusted_data:true};
  }
  if(file&&i.file&&body){
   await takeStaged(env,i.file.transfer_id,file.revision);
   if(r.op==='sheets.image'){
    const out=await api(env,path,{range:body.range,image:Array.from(file.bytes),name:file.filename},token,'POST');
    return {sha256:file.sha256,size:file.size,range:body.range,revision:out.data?.revision};
   }
   if(r.op.endsWith('.upload_parts'))return await multipart(env,path,token,body,file);
   return await upload(path,token,body,file);
  }
  const result=r.op==='drive.file.subscription.get'?await readSubscription(path,body,token):await api(env,path,body,token,r.verb);
  const data=result.data??null;
  const checked=validateResult(r.op,data,i.ids);
  if(key){
   if(!data?.password||typeof data.password!=='string')fail('private_response_missing_check_destination');
   return {sealed:await seal(key,data)};
  }
  if(r.op==='application.self.get'){
   const app=data?.app;
   if(!app||app.app_id!==env.APP_ID)fail('wrong_app');
   return {app_id:env.APP_ID,app_name:app.app_name,version:app.version,event_mode:app.event_info?.event_type??null,
    scopes:app.scopes?.map((s:{scope:string;token_types:string[]})=>({scope:s.scope,token_types:s.token_types}))};
  }
  if(r.op==='im.reply.rich'){
   if(!data?.message_id||data.chat_id!==i.conversation_id||
     (origin.msg.thread_id&&data.thread_id!==origin.msg.thread_id))fail('reply_unverified_check_history');
   await remember(env,data.chat_id,data.message_id,data.thread_id).catch(()=>null);
   await setProgress(env,i.message_id,'clear').catch(()=>null);
   return {message_id:data.message_id,thread_id:data.thread_id??null};
  }
  const fallback=Object.fromEntries(Object.entries(result).filter(([k])=>!['code','msg','error'].includes(k)));
  const response=checked??fallback;
  const summary={operation:r.op,identity:r.as,untrusted_data:true,data:sanitize(response,/^drive\.(export|import)_task\./.test(r.op))};
  if(r.role==='write'&&incomplete(response))return {...summary,ok:false,error:'partial_or_pending_verify_before_retry'};
  return summary;
 }catch(e){
  if(e instanceof Failure)throw e;
  fail(proof?'unverified_check_destination_do_not_retry':'read_failed');
 }
}
