import {subscriptionReadAvailable} from './get-body-runtime';
import {contract,validateRequest} from './contract';
import {z} from 'zod';
import {Buffer} from 'node:buffer';
import {Failure} from '../runtime/config';
import {target} from '../feishu';
import table from './operations.json';

export interface Operation {
 op:string; verb:string; url:string; as:'bot'|'user';
 role:'read'|'write'|'upload'|'download'|'private';
 scopes:string[]; also?:string[]; optional?:string[]; query:string[]; fields:string[]; ref:string; doc?:string; explorer?:string;
}
export const registry=new Map((table as Operation[]).map(x=>[x.op,x]));
export function fail(reason:string):never{throw new Failure(reason)}
const key=z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/);
const identifier=z.string().regex(/^[A-Za-z0-9_-][A-Za-z0-9_@.+-]{0,255}$/).refine(v=>!v.includes('..'));
const op=z.string().regex(/^[a-z][a-z0-9._]{0,100}$/);
export const catalogSchema=z.object({prefix:op.optional(),offset:z.number().int().min(0).max(2000).default(0),
 limit:z.number().int().min(1).max(40).default(15),scope:z.string().max(128).optional()}).strict();
export const source=target.extend({conversation_id:z.string().regex(/^oc_[a-zA-Z0-9_-]{5,128}$/)}).strict();
export const request=source.extend({operation:op,ids:z.record(key,identifier).default({}),
 query:z.record(key,z.union([z.string().max(4096),z.number().finite(),z.boolean(),z.array(identifier).min(1).max(50)])).default({}),
 body:z.record(key,z.unknown()).optional(),file:z.object({transfer_id:z.string().regex(/^[0-9a-f]{64}$/),sha256:z.string().regex(/^[0-9a-f]{64}$/)}).strict().optional()
}).strict();
export const commit=request.extend({confirmation_id:target.shape.message_id,issued:z.number().int().positive()});
export type Input=z.infer<typeof request>;
export type Commit=z.infer<typeof commit>;
export const variables=(r:Operation)=>[...r.url.matchAll(/:(\w+)/g)].map(m=>m[1]);
export function requiresApproval(r:Operation){
 return r.role!=='read'||r.as==='user'||/^(sheets\.protected|im\.chat\.(members|managers|moderation)|im\.messages?\.|im2\.|calendar\.(freebusy|primary|event\.(attendee|share_info))|drive\.meta|contact\.|drive2\.file\.like|drive\.file\.view_record|drive\.permission|drive2\.permission|wiki\.space\.member|calendar\.acl|im\.batch_message|im\.chat\.link|im\.message\.read_users|application\.(self|app_version)|base\..*\.share|bitable\.app\.role|base\.app\.role)/.test(r.op);
}
export function list(i:z.infer<typeof catalogSchema>){
 const matches=[...registry.values()].filter(r=>(!i.prefix||r.op.startsWith(i.prefix))&&
   (!i.scope||r.scopes.includes(i.scope)||r.also?.includes(i.scope)||r.optional?.includes(i.scope)));
 const next=i.offset+i.limit;
 return {total:matches.length,next_offset:next<matches.length?next:null,operations:matches.slice(i.offset,next).map(r=>({
  ...r,...(r.op==='drive.file.subscription.get'&&!subscriptionReadAvailable()?{unavailable:'get_body_runtime_unsupported'}:{}),
  ids:variables(r),contract:contract(r.op),approval:requiresApproval(r),source_policy:r.op==='im.reply.rich'?'original chat only':'verified owner DM only',
  scopes_rule:'one of scopes plus all of also; resource ACLs still apply',
  api_reference:r.doc?'https://open.feishu.cn/document/'+r.doc:'https://open.feishu.cn/'+(r.explorer??'api-explorer')
 }))};
}

// Keep secrets, prototype keys and hidden destinations out of JSON arguments.
// Deliberately do not accept custom methods, paths, header maps or remote files.
const privateKey=/^(?:__proto__|prototype|constructor|access_token|tenant_access_token|user_access_token|app_access_token|refresh_token|secret|app_secret|client_secret|password|authorization|cookie|credentials?|verification_token|encrypt_key|redirect_uri|callback_url|webhook_url|headers|api_key|private_key)$/i;
function inspect(x:unknown,depth=0){
 if(depth>18)fail('nesting_limit');
 if(x===null||typeof x==='boolean')return;
 if(typeof x==='number'&&Number.isFinite(x))return;
 if(typeof x==='string'){
  if(/[\u0000\u202a-\u202e\u2066-\u2069]|(?:Bearer |-----BEGIN [A-Z ]*PRIVATE KEY)/i.test(x))fail('unsafe_value');
  if(/^\s*[\[{]/.test(x)){let obj;try{obj=JSON.parse(x)}catch{return}inspect(obj,depth+1)}
  return;
 }
 if(typeof x!=='object')fail('invalid_json');
 if(Array.isArray(x)){if(x.length>5000)fail('too_many_items');for(const row of x)inspect(row,depth+1);return}
 if(Object.getPrototypeOf(x)!==Object.prototype&&Object.getPrototypeOf(x)!==null)fail('unsafe_key');
 for(const [k,v] of Object.entries(x)){if(privateKey.test(k)||/[\u0000-\u001f]/.test(k))fail('unsafe_key');inspect(v,depth+1)}
}
export function sanitize(x:unknown,artifact=false,depth=0):unknown{
 if(depth>24)return '[redacted]';
 if(typeof x==='string'&&/^\s*[\[{]/.test(x)){
  try{return JSON.stringify(sanitize(JSON.parse(x),false,depth+1))}catch{/* treat plain text as untrusted */}
 }
 if(Array.isArray(x))return x.map(item=>sanitize(item,artifact,depth+1));
 if(x&&typeof x==='object')return Object.fromEntries(Object.entries(x).filter(([k])=>!privateKey.test(k)&&(artifact||k!=='ticket')&&!/^(?:enable_auto_analysis|share_token|user_agent|useragent|client_id|device_id|client_identifier|download_url|tmp_download_url|temporary_download_url|file_tmp_url|signed_url|client_token|verification_code|password|device_code|app_secret)$/i.test(k)).map(([k,v])=>[k,sanitize(v,artifact,depth+1)]));
 if(typeof x==='string'&&/(?:Bearer |(?:access_token|client_secret|app_secret|refresh_token|password)\s*[:=]|[?&](?:signature|access_token|x-amz-signature|password|auth_key|sign)=|-----BEGIN [A-Z ]*PRIVATE KEY)/i.test(x))return '[redacted]';
 return x;
}
export function resolve(i:Input,app:string){
 const r=registry.get(i.operation)??fail('unsupported_operation');
 if(r.op==='drive.file.subscription.get'&&!subscriptionReadAvailable())fail('get_body_runtime_unsupported');
 if(Buffer.byteLength(JSON.stringify(i))>48000)fail('request_too_large');
 inspect(i);
 const vars=variables(r);
 if(Object.keys(i.ids).some(k=>!vars.includes(k)))fail('unexpected_target');
 const path=r.url.replace(/:(\w+)/g,(_,k)=>identifier.parse(i.ids[k]??fail('missing_target_'+k)));
 if((i.body?.bot_id!==undefined||i.query.bot_id!==undefined)&&!r.op.startsWith('im2.'))fail('unsupported_bot_target');
 if(i.ids.app_id&&i.ids.app_id!==app)fail('wrong_app');
 if(r.op==='im.reply.rich'&&i.ids.message_id!==i.message_id)fail('wrong_reply_target');
 if(r.verb==='GET'&&r.op!=='drive.file.subscription.get'&&i.body!==undefined)fail('unexpected_body');
 if(Boolean(i.file)!==(r.role==='upload'))fail('invalid_file_binding');
 const q=new URLSearchParams();
 for(const [k,v] of Object.entries(i.query)){
  if(!r.query.includes(k)||privateKey.test(k))fail('unsupported_parameter');
  if(typeof v==='string'&&!v.trim())fail('empty_parameter');
  if((k==='page_size'||k==='limit')&&(!Number.isInteger(Number(v))||Number(v)<1||Number(v)>100))fail('invalid_page_size');
  if(Array.isArray(v)&&!['copy_types','message_ids','user_ids','chat_ids','calendar_ids','open_ids','department_ids','member_ids'].includes(k))fail('unexpected_array');
  for(const value of Array.isArray(v)?v:[v])q.append(k,String(value));
 }
 const body=i.body;
 if(body&&!r.fields.length)fail('unexpected_body');
 if(r.fields.length&&r.role!=='read'&&!Object.keys(body??{}).length)fail('body_required');
 if(body&&r.fields.length&&Object.keys(body).some(k=>!r.fields.includes(k)))fail('unsupported_body_field');
 if(!vars.length&&!q.size&&!Object.keys(body??{}).length&&requiresApproval(r)&&r.as!=='user'&&r.op!=='contact.custom_attr.list'&&r.op!=='calendar.primary')fail('explicit_target_required');
 validateRequest(r.op,i.query,body);
 return {r,path:path+(q.size?'?'+q.toString():'')};
}
