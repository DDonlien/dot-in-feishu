import {readIdentity} from './access';
import {verifyResource} from './references';
import {z} from 'zod';
import {api,verifySource} from './feishu';
import {authorizedGroup} from './resources';
import {deliveryKey} from './events/dedup';
import {Failure,type Env} from './runtime/config';

const id='[A-Za-z0-9_-]{1,128}';
const group='(oc_[A-Za-z0-9_-]{5,128})';
const path=(p:string)=>new RegExp('^'+p+'$');
type Rule={path:RegExp,method:'GET'|'POST',group?:true,params?:string[]};
const read=(p:string,params:string[]=[],method:'GET'|'POST'='GET'):Rule=>({path:path(p),method,params});
const doc='docx/v1/documents', sheets='sheets/v3/spreadsheets', values='sheets/v2/spreadsheets/'+id;
const tasks='task/v2/tasks', base='bitable/v1/apps/'+id+'/tables', records=base+'/'+id+'/records';
const tabs='im/v1/chats/'+group+'/chat_tabs', page=['page_size','page_token'];
const rules:Rule[]=[
 read('task/v2/tasklists/'+id+'/tasks',[...page,'user_id_type','completed']),
 read(doc+'/'+id),read(doc+'/'+id+'/raw_content',['lang']),read(doc+'/'+id+'/blocks',[...page,'document_revision_id']),
 read(doc+'/'+id+'/blocks/'+id+'/children',[...page,'document_revision_id']),
 read(sheets+'/'+id),read(sheets+'/'+id+'/sheets/query'),
 read(values+'/values/[A-Za-z0-9_!:$-]{1,128}',['valueRenderOption','dateTimeRenderOption']),
 read(tasks+'/'+id,['user_id_type']),
 read(base,page),read(base+'/'+id+'/fields',page),read(base+'/'+id+'/views',page),read(records,[...page,'view_id','user_id_type']),read(records+'/'+id,['user_id_type']),read(records+'/search',[...page,'user_id_type'],'POST'),
 {...read(tabs+'/list_tabs'),group:true},
];
const params=z.record(z.string().regex(/^[a-zA-Z_]{1,40}$/),z.union([z.string().max(512),z.number().finite(),z.boolean()]));
export const contentArguments={
 path:z.string().min(1).max(512),
 params:params.optional(),
 body:z.record(z.string(),z.unknown()).optional()
};
type Call={message_id:string;method:Rule['method'];path:string;params?:z.infer<typeof params>;body?:Record<string,unknown>};
export async function readContentApi(env:Env,call:Call){
 // Read-only paths. POST exists exclusively for the documented Base records/search endpoint.
 if(!/^[A-Za-z0-9_!:$-]+(?:\/[A-Za-z0-9_!:$-]+)*$/.test(call.path))throw new Failure('unsupported_feishu_api_path');
 const match=rules.find(r=>r.method===call.method&&r.path.test(call.path));
 if(!match)throw new Failure('unsupported_feishu_api_operation');
 const query=new URLSearchParams();
 for(const [key,value] of Object.entries(call.params??{})){
  if(!match.params?.includes(key))throw new Failure('unsupported_feishu_api_parameter');
  if(key==='page_size'&&(!Number.isInteger(Number(value))||Number(value)<1||Number(value)>100))throw new Failure('invalid_page_size');
  query.set(key,String(value));
 }
 if(call.method==='GET'?call.body!==undefined:call.body===undefined)throw new Failure('invalid_feishu_api_body');
 if(call.body&&Buffer.byteLength(JSON.stringify(call.body))>48000)throw new Failure('feishu_api_body_too_large');
 let token:string;
 if(match.group){
  const actual=await authorizedGroup(env,call.message_id);
  if(match.path.exec(call.path)?.[1]!==actual.chat)throw new Failure('wrong_source_group');
  token=actual.token;
 }else{
  token=await verifySource(env,call.message_id);
  const source=await env.DB.prepare('SELECT chat_kind FROM progress WHERE id=?')
   .bind(deliveryKey(env,call.message_id,'progress')).first<{chat_kind:string|null}>();
  token=await readIdentity(env,token,call.path);
  if(source?.chat_kind==='group')await verifyResource(env,call.message_id,call.path,token);
  else if(source?.chat_kind!=='p2p')throw new Failure('source_chat_unavailable');
 }
 const suffix=query.size?'?'+query.toString():'';
 const response=await api(env,call.path+suffix,call.body,token,call.method);
 return {data:response.data??null};
}
