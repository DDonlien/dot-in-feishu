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
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();db.close()});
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
import {beginUpload,append,readPart,closeTransfer} from '../lib/media';
const src={message_id:'om_input1',conversation_id:'oc_fixture'};
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');

import {createCipheriv} from 'node:crypto';
import {authorizeUser} from '../lib/access';
import {encrypt} from '../lib/runtime/crypto';
import {deliveryKey} from '../lib/events/dedup';
import {webhook} from '../lib/events/webhook';
import {run} from '../lib/capabilities/dispatch';
import {registry,request,variables,requiresApproval,resolve,sanitize,type Operation} from '../lib/capabilities/catalog';
import {observations} from '../lib/capabilities/observations';
import events from '../lib/capabilities/events.json';
import fixtures from './fixtures/operations.json';
import {contract,validateRequest,validateResult} from '../lib/capabilities/contract';
const examples=new Map<string,{query:Record<string,unknown>,body:Record<string,unknown>,data:Record<string,unknown>}>(Object.entries(fixtures));
const all=[...registry.values()];
const scopes=[...new Set(all.flatMap(r=>[...r.scopes,...r.also??[],'im:message.group_msg']))];
const bytes=Buffer.from('fixture only');
const base='https://open.feishu.cn/open-apis/';
const proof='om_proof1';
const demo={...src,operation:'im.chat.members.delete',ids:{chat_id:'oc_demo123'},body:{id_list:['ou_demo123']}};
import https from 'node:https';
import {EventEmitter} from 'node:events';
async function setup(kind='p2p'){
 const state={response:{} as Record<string,unknown>,confirmation:'',sender:'sender',bot:'bot',lost:false,partial:false,badPart:false,scopes:[...scopes],wrongThread:false,created:0,
  sent:[] as {url:string;method:string;body:unknown;identity:string|null}[]};
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(!url.startsWith(base)||init.redirect!=='error')throw Error('off-route');
  const path=url.slice(base.length);
  if(path.includes('tenant_access_token'))return token();
  if(path==='bot/v3/info')return Response.json({code:0,bot:{open_id:state.bot}});
  if(path==='application/v6/applications/fixture?lang=zh_cn')return api({app:{scopes:state.scopes.map(scope=>({scope,token_types:['tenant','user']}))}});
  if(path==='im/v1/messages/'+src.message_id||path==='im/v1/messages/'+proof){
   const confirmation=path.endsWith(proof);
   return api({items:[{message_id:confirmation?proof:src.message_id,chat_id:src.conversation_id,msg_type:'text',
    sender:{id:confirmation?state.sender:'sender',sender_type:'user'},
    thread_id:kind==='group'?(confirmation&&state.wrongThread?'omt_somewhere':'omt_original'):undefined,
    create_time:String(state.created||Date.now()),body:{content:JSON.stringify({text:confirmation?state.confirmation:'please review'})}}]});
  }
  if(path.includes('/reactions')&&(path.includes('om_input1')||path.includes('om_proof1')))return api({reaction_id:'test'});
  const body=init.body instanceof FormData?init.body:init.body?JSON.parse(String(init.body)):null;
  state.sent.push({url,method:init.method??'GET',body,identity:new Headers(init.headers).get('Authorization')});
  if(state.partial)return api({invalid_id_list:['ou_failed'],pending_approval_id_list:['ou_pending']});
  if(state.badPart&&path.endsWith('/upload_part'))return Response.json({code:123});
  if(path.endsWith('/upload_prepare'))return api({upload_id:'id',block_size:6,block_num:2});
  if(path.endsWith('/upload_finish'))return api({file_token:'file_fixture'});
  if(path.startsWith('application/v6/applications/fixture?lang=en_us'))return api({app:{app_id:'fixture',app_secret:'hidden-fixture'}});
  if(state.lost)throw Error('uncertain transport');
  if(body instanceof FormData)return api({file_token:'file_fixture'});
  if(/(download_as_image|\/download|export_tasks\/file\/)/.test(path))return new Response(new Uint8Array(bytes),{headers:{'content-type':'application/octet-stream'}});
  if(path.endsWith('/reply'))return api({message_id:'om_reply1',thread_id:'omt_original',chat_id:src.conversation_id});
  return api({...state.response,ok:true,password:'hidden-fixture',nested:{access_token:'hidden-fixture'}});
 });
 const mockHttps=(opts:{method:string;hostname:string;path:string;headers:Record<string,string>},callback:(res:EventEmitter)=>void)=>{
  const req=new EventEmitter();
  return Object.assign(req,{end(bytes:Buffer){
   state.sent.push({url:'https://'+opts.hostname+opts.path,method:opts.method,identity:opts.headers.Authorization,body:JSON.parse(bytes.toString())});
   const res=Object.assign(new EventEmitter(),{statusCode:200});
   callback(res);
   res.emit('data',Buffer.from(JSON.stringify({code:0,data:state.response})));
   res.emit('end');
  }});
 };
 vi.spyOn(https,'request').mockImplementation(mockHttps as unknown as typeof https.request);
 await authorize(src.message_id,kind);
 await authorize(proof,kind);
 return state;
}
async function personal(){
 const key=deliveryKey(env,JSON.stringify([env.APP_ID,env.SENDER_ID,env.OWNER_USER_ID]),'user:grant')+':fixture';
 const until=Date.now()+3600000;
 const value=await encrypt(JSON.stringify({access:'personal',until,scope:scopes.join(' ')}),env.SUBSCRIPTION_ENCRYPTION_KEY,key);
 db.prepare('INSERT INTO dot_grants(id,value,expires_at) VALUES(?,?,?)').run(key,value,until);
}
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
async function stage(image=false){
 const bytes=image?png:Buffer.from('fixture only');
 const hash=sha(bytes);
 const start=await beginUpload(env,{...src,filename:image?'fixture.png':'fixture.bin',size:bytes.length,sha256:hash,kind:image?'image':'file',mime:image?'image/png':'application/octet-stream',reply_in_thread:false});
 if(!start.transfer_id)throw Error('not staged');
 const file={transfer_id:start.transfer_id,sha256:hash};
 await append(env,{...src,...file,offset:0,data_base64:bytes.toString('base64')});
 return file;
}

it('discovers all new tools, only one native event, lists IDs and supports an MCP preview/commit',async()=>{
 const s=await setup();
 const tools=await rpc('tools/list');
 expect(tools.tools.map((t:{name:string})=>t.name)).toEqual(expect.arrayContaining(['feishu_operations','feishu_operation_read','feishu_operation_prepare','feishu_operation_commit','feishu_observations']));
 expect((await rpc('events/list')).events).toHaveLength(1);
 const list=result(await tool('feishu_operations',{prefix:'im.chat.members',limit:1}));
 expect(list).toMatchObject({next_offset:1,operations:[{ids:['chat_id'],approval:true}]});
 expect(result(await tool('feishu_operation_read',demo))).toMatchObject({error:'confirmation_required'});
 const p=result(await tool('feishu_operation_prepare',demo));
 expect(p).toMatchObject({state:'confirmation_required',identity:'bot'});
 s.confirmation=p.required_reply;
 expect(s.sent).toHaveLength(0);
 expect(result(await tool('feishu_operation_commit',{...demo,issued:p.issued,confirmation_id:proof}))).toMatchObject({data:{ok:true}});
 expect(s.sent).toHaveLength(1);
 expect(s.sent[0].body).toEqual(demo.body);
});
it('binds proof to original target, contents, sender, originating app, chat and issue time',async()=>{
 const s=await setup();
 const p=await run(env,demo,'prepare');
 const c={...demo,issued:p.issued,confirmation_id:proof};
 s.confirmation=String(p.required_reply);
 await expect(run(env,{...c,ids:{chat_id:'oc_changed'}},'commit')).rejects.toThrow('confirmation_mismatch');
 await expect(run(env,{...c,body:{id_list:['ou_else']}},'commit')).rejects.toThrow('confirmation_mismatch');
 await expect(run(env,{...c,conversation_id:'oc_changed'},'commit')).rejects.toThrow('source_chat_mismatch');
 await expect(run(env,{...c,issued:1},'commit')).rejects.toThrow('approval_expired');
 await expect(run(env,{...c,confirmation_id:src.message_id},'commit')).rejects.toThrow('approval_expired');
 s.sender='other';
 await expect(run(env,c,'commit')).rejects.toThrow('not_owner_message');
 s.sender='sender';s.created=1;
 await expect(run(env,c,'commit')).rejects.toThrow('invalid_approval');
 s.created=0;s.bot='another';
 await expect(run(env,c,'commit')).rejects.toThrow('wrong_app');
 s.bot='bot';s.scopes=[];
 await expect(run(env,c,'commit')).rejects.toThrow('operation_scope_missing');
 expect(s.sent).toHaveLength(0);
});
it('serializes simultaneous commits and retains a failed delivery lock after a lost response',async()=>{
 const s=await setup();
 const p=await run(env,demo,'prepare');
 s.confirmation=String(p.required_reply);s.lost=true;
 const send=()=>run(env,{...demo,issued:p.issued,confirmation_id:proof},'commit');
 const failures=(await Promise.allSettled([send(),send()])).map(r=>r.status==='rejected'?r.reason.message:'unexpected');
 expect(failures.sort()).toEqual(['check_previous_delivery','unverified_check_destination_do_not_retry']);
 await expect(send()).rejects.toThrow('check_previous_delivery');
 expect(s.sent).toHaveLength(1);
});
it('allows only rich replies within an authorized group thread and clears ordinary feedback',async()=>{
 const s=await setup('group');
 await expect(run(env,demo,'prepare')).rejects.toThrow('owner_dm_required');
 const rich={...src,ids:{message_id:src.message_id},operation:'im.reply.rich',body:{msg_type:'interactive',content:{elements:[]}}};
 await expect(run(env,{...rich,ids:{message_id:'om_other'}},'prepare')).rejects.toThrow('wrong_reply_target');
 const p=await run(env,rich,'prepare');
 s.confirmation='@_user_1 '+String(p.required_reply);s.wrongThread=true;
 const c={...rich,issued:p.issued,confirmation_id:proof};
 await expect(run(env,c,'commit')).rejects.toThrow('wrong_approval_thread');
 s.wrongThread=false;
 expect(await run(env,c,'commit')).toEqual({message_id:'om_reply1',thread_id:'omt_original'});
 expect(s.sent[0].body).toMatchObject({reply_in_thread:true,content:'{"elements":[]}'});
 expect(JSON.stringify(s.sent)).not.toContain('DONE');
});
it('denies path injection, hidden tokens, fake batch targets, unknown operations and unsupported fields',async()=>{
 const s=await setup();
 for(const value of [{ids:{chat_id:'../other'}},{ids:{chat_id:'id%2fxx'}},{headers:{x:1}},{operation:'anything'},
   {query:{client_secret:'x'}},{body:{id_list:['all']}},{body:{unknown:1}},{body:{id_list:['ou_test'],payload:'{"access_token":"x"}'}},
   {operation:'im.batch.send',ids:{},body:{open_ids:['ou_valid'],department_ids:['dept'],content:{text:'x'},msg_type:'text'}},
   {operation:'application.app_version.list',ids:{app_id:'unbound'}},{operation:'im2.chat_button.update',ids:{},body:{bot_id:'foreign'}}]){
  await expect(run(env,{...demo,...value},'prepare')).rejects.toThrow();
 }
 expect(sanitize({tmp_download_url:'hidden',content:'{"refresh_token":"hidden","text":"ok"}'})).toEqual({content:'{"text":"ok"}'});
 expect(sanitize({secret:'x',nested:[{password:'x',user_agent:'x',safe:true}],link:'https://foo.invalid/?sign=x'})).toEqual({nested:[{safe:true}],link:'[redacted]'});
 expect(s.sent).toHaveLength(0);
});
it('requires personal consent, rejects unpublished scopes and closes the legacy write bypass',async()=>{
 const s=await setup();
 await expect(authorizeUser(env,'start')).rejects.toThrow('select_user_scopes');
 await expect(authorizeUser(env,'start',['offline_access'])).rejects.toThrow('select_user_scopes');
 await expect(authorizeUser(env,'start',['unpublished:write'])).rejects.toThrow('unpublished_user_scope');
 await expect(run(env,{...src,operation:'search.message.create',body:{query:'demo'}},'prepare')).rejects.toThrow('user_scope_not_granted');
 await expect(run(env,{...src,operation:'calendar.setting.generate_caldav_conf',body:{device_name:'demo'}},'prepare')).rejects.toThrow('owner_public_key_required');
 await personal();
 expect(result(await tool('feishu_workspace',{method:'POST',path:'im/v1/messages',body:{text:'no'}}))).toMatchObject({error:'use_confirmed_operation'});
 expect(s.sent).toHaveLength(0);
});


// These are transport contract probes, not server validation of business schemas.
function probe(r:Operation){
 const ids=Object.fromEntries(variables(r).map(k=>[k,k==='app_id'?env.APP_ID:r.op==='im.reply.rich'?src.message_id:'fixture123']));
 const {query,body}=examples.get(r.op)!;
 const i=request.parse({...src,operation:r.op,ids,query,...(Object.keys(body).length?{body}:{})});
 return i;
}
it('routes every operation through authorization and a single mock transport, including personal, binary and sealed responses',async()=>{
 const s=await setup();
 await personal();
 const pair=await crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,hash:'SHA-256',publicExponent:new Uint8Array([1,0,1])},true,['encrypt','decrypt']);
 env.FEISHU_OWNER_PUBLIC_JWK=JSON.stringify(await crypto.subtle.exportKey('jwk',pair.publicKey));
 expect(all.length).toBe(438);
 for(const r of all){
  try{
   s.response=examples.get(r.op)!.data;
   const i=probe(r);
   if(r.role==='upload')i.file=await stage(r.op==='sheets.image');
   const before=s.sent.length;
   let response;
   if(requiresApproval(r)){
    const p=await run(env,i,'prepare');
    expect(s.sent.length).toBe(before);
    s.confirmation=String(p.required_reply);
    response=await run(env,{...i,issued:p.issued,confirmation_id:proof},'commit');
   }else response=await run(env,i,'read');
   const multi=r.op.endsWith('.upload_parts');
   expect(s.sent.length).toBe(before+(multi?4:1));
   const sent=s.sent[before];
   expect(sent.url).toBe(base+resolve(i,'fixture').path);
   expect(sent.method).toBe(r.verb);
   expect(sent.identity).toBe(r.as==='bot'?'Bearer fake':'Bearer personal');
   expect(JSON.stringify(response)).not.toContain('hidden-fixture');
   if(r.op==='sheets.image'){
    expect(sent.body).toEqual({range:'sheet!A1:A1',image:Array.from(png),name:'fixture.png'});
    expect(response.sha256).toBe(sha(png));
   }else if(r.role==='upload'){
    if(multi){
     const parts=s.sent.slice(before+1,before+3).map(x=>x.body as FormData);
     expect(parts.map(x=>x.get('seq'))).toEqual(['0','1']);
     expect((await Promise.all(parts.map(x=>(x.get('file') as Blob).text()))).join('')).toBe(bytes.toString());
     expect(s.sent[before+3].body).toEqual({upload_id:'id',block_num:2});
    }else{
    const form=sent.body as FormData;
    expect(form.get('parent_node')).toBe('fixture');
    expect(await (form.get('file') as Blob).text()).toBe(bytes.toString());
    }
    expect(response).toMatchObject({sha256:sha(bytes),file_token:'file_fixture'});
    db.prepare('DELETE FROM media_jobs WHERE id=?').run(i.file!.transfer_id);
   }
   if(r.role==='download'){
    const page=await readPart(env,{...src,transfer_id:String(response.transfer_id),offset:0});
    expect(page.sha256).toBe(sha(bytes));
    expect(page.data_base64).toBe(bytes.toString('base64'));
   }
   if(r.role==='private'){
    const value=response.sealed as Record<string,string>;
    const unpack=(k:string)=>new Uint8Array(Buffer.from(value[k],'base64url'));
    const raw=await crypto.subtle.decrypt({name:'RSA-OAEP'},pair.privateKey,unpack('wrapped'));
    const k=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unpack('iv')},k,unpack('ciphertext'));
    expect(JSON.parse(new TextDecoder().decode(plain)).password).toBe('hidden-fixture');
   }
  }catch(e){throw Error(r.op+' '+(e instanceof Error?e.message:'unexpected'))}
 }
 expect(s.sent).toHaveLength(all.length+6);
},30000);

function signedRequest(event_type:string,event:unknown,opts:{tamper?:boolean;age?:number;app?:string;tenant?:string;token?:string;tsAge?:number}={}){
 const h={event_id:'sample',event_type,tenant_key:opts.tenant??env.FEISHU_OBSERVATION_TENANT,app_id:opts.app??env.APP_ID,token:opts.token??env.FEISHU_VERIFY_TOKEN,create_time:String(Date.now()-(opts.age||0))};
 const iv=Buffer.alloc(16,21);
 const enc=createCipheriv('aes-256-cbc',createHash('sha256').update(env.FEISHU_ENCRYPT_KEY).digest(),iv);
 const raw=JSON.stringify({encrypt:Buffer.concat([iv,enc.update(JSON.stringify({header:h,event})),enc.final()]).toString('base64')});
 const ts=String(Math.floor((Date.now()-(opts.tsAge||0))/1000)),nonce='test';
 const signature=createHash('sha256').update(ts+nonce+env.FEISHU_ENCRYPT_KEY+raw).digest('hex');
 return new Request('https://example.invalid/feishu/webhook',{method:'POST',body:raw,headers:{
   'x-lark-request-timestamp':ts,'x-lark-request-nonce':nonce,'x-lark-signature':opts.tamper?'bad':signature}});
}
function signed(...params:Parameters<typeof signedRequest>){
 return webhook(signedRequest(...params),env);
}
it('binds all declared observation types to an authenticated event, single owner, exact resource and app without action or storage of content',async()=>{
 const s=await setup();
 const bindings=Object.keys(events).map(event=>({event,resource_id:'res_fixture'}));
 env.FEISHU_ENCRYPT_KEY='synthetic';env.FEISHU_VERIFY_TOKEN='test';env.FEISHU_OBSERVATION_TENANT='tenant';
 for(const {event,resource_id} of bindings){
  const rule=events[event as keyof typeof events];
  const make=(who='sender',id=resource_id)=>({
   operator_id:{open_id:who},operator_id_list:[{open_id:who}],user_id:{open_id:who},operator:{operator_id:{open_id:who},open_id:who},
   context:{open_message_id:id},[rule.field]:id,url:'https://example.invalid',body:'do-not-store'});
  env.FEISHU_OBSERVATIONS=undefined;
  await signed(event,make());
  env.FEISHU_OBSERVATIONS=JSON.stringify(bindings);
  expect((await signed(event,make(),{tamper:true})).status).toBe(403);
  expect((await signed(event,make(),{app:'foreign'})).status).toBe(403);
  await signed(event,make(),{tenant:'other'});
  await signed(event,make('foreign'));
  await signed(event,make('sender','other'));
  await signed(event,make(),{age:999999});
  const read=()=>observations(env,{...src,event,resource_id});
  expect((await read()).total).toBe(0);
  await signed(event,make());
  await signed(event,make());
  expect((await read()).total).toBe(1);
 }
 expect(s.sent).toHaveLength(0);
 expect(JSON.stringify(db.prepare('SELECT * FROM event_dedup').all())).not.toMatch(/res_fixture|do-not-store/);
 expect(db.prepare('SELECT count(*) n FROM subscriptions').get()?.n).toBe(0);
});


it('rejects replacement of an encrypted private transfer after review even with the same name and hash',async()=>{
 const s=await setup();
 const file=await stage();
 const input={...src,file,operation:'drive.file.upload_all',body:{parent_type:'explorer',parent_node:'folder1'}};
 const p=await run(env,input,'prepare');
 s.confirmation=String(p.required_reply);
 await closeTransfer(env,{...src,transfer_id:file.transfer_id});
 expect(await stage()).toEqual(file);
 await expect(run(env,{...input,issued:p.issued,confirmation_id:proof},'commit')).rejects.toThrow('confirmation_mismatch');
 expect(s.sent).toHaveLength(0);
});
it('never finishes a failed multipart upload or releases the same bytes to a second outbound operation',async()=>{
 const s=await setup();
 const file=await stage();
 const input={...src,file,operation:'drive.file.upload_parts',body:{parent_type:'explorer',parent_node:'folder1'}};
 const p=await run(env,input,'prepare');
 s.confirmation=String(p.required_reply);s.badPart=true;
 await expect(run(env,{...input,issued:p.issued,confirmation_id:proof},'commit')).rejects.toThrow('part_unverified_do_not_retry');
 expect(s.sent.map(x=>x.url.slice(x.url.lastIndexOf('/')+1))).toEqual(['upload_prepare','upload_part']);
 await expect(run(env,input,'prepare')).rejects.toThrow('invalid_cloud_upload');
});
it('reports pending or partial membership outcomes even when Feishu returns code zero',async()=>{
 const s=await setup();
 const p=await run(env,demo,'prepare');
 s.confirmation=String(p.required_reply);s.partial=true;
 expect(await run(env,{...demo,issued:p.issued,confirmation_id:proof},'commit')).toMatchObject({ok:false,error:'partial_or_pending_verify_before_retry'});
});
it('checks individual batch, group history and system scope requirements before review',async()=>{
 const s=await setup();
 s.scopes=s.scopes.filter(x=>!['im:message:send_multi_depts','im:message.group_msg','im:message:send_as_bot'].includes(x));
 for(const i of [{operation:'im.batch.send',body:{department_ids:['od_fixture'],msg_type:'text',content:{text:'fixture'}}},
  {operation:'im.message.list',query:{container_id_type:'chat',container_id:'oc_other'}},
  {operation:'im.message.system',body:{receive_id:'ou_fixture',msg_type:'system',content:{type:'fixture'}},query:{receive_id_type:'open_id'}}]){
  await expect(run(env,{...src,...i},'prepare')).rejects.toThrow('operation_scope_missing');
 }
 expect(s.sent).toHaveLength(0);
});
it('starts only the chosen personal scopes, rejects a mismatched pending request and refuses an expanded grant',async()=>{
 vi.useFakeTimers({toFake:['Date']});
 const published=['search:message','search:docs:read','offline_access'];
 const requests:string[]=[];
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.includes('/application/v6/'))return api({app:{scopes:published.map(scope=>({scope,token_types:['user']}))}});
  if(url.endsWith('/device_authorization')){
   requests.push(new URLSearchParams(String(init.body)).get('scope')!);
   return Response.json({device_code:'fixture',verification_uri_complete:'https://accounts.feishu.cn/device',interval:5,expires_in:240});
  }
  if(url.endsWith('/oauth/v3/token'))return Response.json({access_token:'test',scope:published.join(' '),expires_in:3600});
  if(url.includes('authen/v1/user_info'))return api({open_id:'sender'});
  throw Error('unexpected URL');
 });
 try{
  await authorizeUser(env,'start',['search:message']);
  await expect(authorizeUser(env,'start',['search:docs:read'])).rejects.toThrow('different_consent_pending');
  expect(requests).toEqual(['search:message']);
  vi.setSystemTime(Date.now()+6000);
  await expect(authorizeUser(env,'finish')).rejects.toThrow('unrequested_oauth_grant');
  expect(await authorizeUser(env,'status')).toMatchObject({connected:false});
 }finally{vi.useRealTimers()}
});


// Handwritten expectations independent of the generated route table. No network or real resources.
const cases:[string,string,string,Record<string,string>,Record<string,unknown>,Record<string,unknown>?][]=[
 ['application.command.create','POST','application/v7/app_slash_commands',{}, {command:'fixture',description:{default_value:'test'}}],
 ['base.workflow.enable','PATCH','base/v3/bases/base/workflows/flow/enable',{base_token:'base',workflow_id:'flow'},{}],
 ['bitable.app.table.record.batch_update','POST','bitable/v1/apps/base/tables/table/records/batch_update',{app_token:'base',table_id:'table'},{records:[{record_id:'rec',fields:{Title:'fixture'}}]}],
 ['calendar.event.create','POST','calendar/v4/calendars/cal/events',{calendar_id:'cal'},{summary:'fixture',start_time:{timestamp:'1800000000'},end_time:{timestamp:'1800003600'},need_notification:false}],
 ['cardkit.card.element.content','PUT','cardkit/v1/cards/card/elements/title/content',{card_id:'card',element_id:'title'},{sequence:2,content:'fixture'}],
 ['docx.document.block.children.create','POST','docx/v1/documents/doc/blocks/block/children',{document_id:'doc',block_id:'block'},{children:[{block_type:2,text:{elements:[{text_run:{content:'fixture'}}]}}],index:0}],
 ['drive.file.comment.create','POST','drive/v1/files/doc/comments?file_type=docx',{file_token:'doc'},{reply_list:{replies:[{content:{elements:[{type:'text_run',text_run:{text:'fixture'}}]}}]}},{file_type:'docx'}],
 ['sheets.dimension.delete','DELETE','sheets/v2/spreadsheets/book/dimension_range',{spreadsheetToken:'book'},{dimension:{sheetId:'sheet',majorDimension:'ROWS',startIndex:2,endIndex:2}}],
 ['sheets.format.delete','DELETE','sheets/v2/spreadsheets/book/condition_formats/batch_delete',{spreadsheetToken:'book'},{sheet_cf_ids:[{sheet_id:'sheet',cf_id:'rule'}]}],
 ['wiki.space.node.move','POST','wiki/v2/spaces/space/nodes/node/move',{space_id:'space',node_token:'node'},{target_parent_token:'parent',target_space_id:'space'}],
 ['slides.xml_presentation.slide.replace','POST','slides_ai/v1/xml_presentations/deck/slide/replace?slide_id=slide&revision_id=2',{xml_presentation_id:'deck'},{parts:[{content:'fixture'}]},{slide_id:'slide',revision_id:2}],
 ['board.whiteboard.node.create','POST','board/v1/whiteboards/board/nodes',{whiteboard_id:'board'},{nodes:[{type:'text',text:{text:'fixture'}}],overwrite:false}],
 ['mindnotes.mindnote.node.create','POST','mindnote/v1/mindnotes/map/nodes',{mindnote_id:'map'},{nodes:[{title:'fixture'}]}],
 ['task.task.create','POST','task/v2/tasks',{}, {summary:'fixture',description:'example'}],
 ['search.doc_wiki.search','POST','search/v2/doc_wiki/search',{}, {query:'fixture',page_size:10}],
 ['im.message.forward','POST','im/v1/messages/om_fixture/forward?receive_id_type=chat_id',{message_id:'om_fixture'},{receive_id:'oc_fixture'},{receive_id_type:'chat_id'}]
];
it.each(cases)('preserves explicit business fields and target for %s',async(operation,method,path,ids,body,query)=>{
 const s=await setup();
 await personal();
 s.response=examples.get(operation)!.data;
 const input={...src,operation,ids,...(Object.keys(body).length?{body}:{}),...(query?{query}:{})};
 const p=await run(env,input,'prepare');
 expect(s.sent).toHaveLength(0);
 s.confirmation=String(p.required_reply);
 await run(env,{...input,issued:p.issued,confirmation_id:proof},'commit');
 expect(s.sent).toHaveLength(1);
 expect(s.sent[0]).toMatchObject({url:base+path,method,body:Object.keys(body).length?body:null});
});

import {createRequire} from 'node:module';
import {forward} from '../../relay/worker/index.mjs';
const bridgeRequire=createRequire(process.cwd()+'/../bridge/bridge.cjs');
const {observationDispatcher}=bridgeRequire('./observations.cjs');
const {sealPacket}=bridgeRequire('./bridge.cjs');
const {WSClient,EventDispatcher}=bridgeRequire('@larksuiteoapi/node-sdk');
const fixturePolicy=bridgeRequire('./observations.example.json');
const tenant=fixturePolicy.observationTenant;
const policy=Object.keys(events).map(event=>({event,resource_id:'res_fixture'}));
function config(){
 return {appId:env.APP_ID,sender:env.SENDER_ID,bot:env.BOT_ID,observations:policy,observationTenant:tenant};
}
function frame(t:string){
 const rule=events[t as keyof typeof events],actor={open_id:env.SENDER_ID};
 function nest(path:string,value:unknown):Record<string,unknown>{
  const [head,...rest]=path.split('.');
  return {[head]:rest.length?nest(rest.join('.'),value):value};
 }
 return {schema:'2.0',header:{event_type:t,app_id:env.APP_ID,tenant_key:tenant,event_id:'sample',create_time:String(Date.now())},
  event:{...nest(rule.field,'res_fixture'),...nest(rule.actor,rule.actor==='operator_id_list'?[actor]:env.SENDER_ID),
   action:{value:{text:'do-not-execute'}},url:'https://untrusted.invalid',token:'untrusted-token'}};
}
const ingress=(body:unknown,secret=env.FEISHU_APP_SECRET)=>webhook(new Request('https://site.invalid/feishu/webhook',{method:'POST',
 body:JSON.stringify({encrypt:sealPacket(secret,body)})}),env);
it.each(Object.keys(events))('processes authenticated WS frames offline via SDK, sealed relay and Site exactly once for %s',async t=>{
 const s=await setup();
 env.FEISHU_OBSERVATION_TENANT=tenant;env.FEISHU_OBSERVATIONS=JSON.stringify(policy);
 env.FEISHU_ENCRYPT_KEY='synthetic';env.FEISHU_VERIFY_TOKEN='test';
 const logger={trace(){},info(){},warn(){},error(){},debug(){},fatal(){}};
 const sdk=new WSClient({appId:env.APP_ID,appSecret:'synthetic',logger});
 const originalFetch=globalThis.fetch;
 let attempts=0;
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url!=='https://fixture.chatgpt.site/feishu/webhook')return originalFetch(url,init);
  expect(init.redirect).toBe('manual');
  return webhook(new Request(url,init),env);
 });
 const dispatch=()=>observationDispatcher(new EventDispatcher({logger}),config(),async(body:unknown)=>{
  attempts++;
  expect(JSON.stringify(body)).not.toMatch(/do-not-execute|untrusted|action":|token":/);
  const encrypt=sealPacket(env.FEISHU_APP_SECRET,body);
  const response=await forward(new Request('https://fixture.invalid/api/event',{method:'POST',body:JSON.stringify({encrypt})}),'https://fixture.chatgpt.site');
  return response.ok?202:response.status;
 });
 sdk.eventDispatcher=dispatch();
 const acks:number[]=[];
 sdk.sendMessage=({payload}:{payload:Uint8Array})=>acks.push(JSON.parse(new TextDecoder().decode(payload)).code);
 const transmit=async()=>{
  const payload=Buffer.from(JSON.stringify(frame(t)));
  for(const seq of [0,1]){
   const headers=Object.entries({type:'event',message_id:'wire',sum:'2',seq:String(seq),trace_id:'fixture'}).map(([key,value])=>({key,value}));
   await sdk.handleEventData({headers,payload:seq===0?payload.subarray(0,20):payload.subarray(20)});
  }
 };
 try{
  await transmit();await transmit();
  expect(attempts).toBe(1);
  sdk.eventDispatcher=dispatch();
  await transmit();
  expect(acks).toEqual([200,200,200]);
  expect(attempts).toBe(2);
  await signed(t,frame(t).event);
  expect((await observations(env,{...src,event:t,resource_id:'res_fixture'})).total).toBe(1);
  expect(s.sent).toHaveLength(0);
  expect(db.prepare('SELECT count(*) n FROM subscriptions').get()?.n).toBe(0);
 }finally{sdk.dataCache.destroy()}
});
it('isolates WS tenant, owner and resource, retries failed counts, rejects extra fields and foreign envelope keys',async()=>{
 const delegate={invoke:vi.fn()},post=vi.fn().mockResolvedValueOnce(503).mockResolvedValue(202);
 expect(observationDispatcher(delegate,{...config(),observations:[]},post)).toBe(delegate);
 const d=observationDispatcher(delegate,config(),post);
 const raw=frame('drive.file.edit_v1'),params={needCheck:false};
 await d.invoke(raw);
 for(const header of [{app_id:'foreign'},{tenant_key:'foreign'},{event_id:''},{create_time:'0'}]){
  await d.invoke({...raw,header:{...raw.header,...header},event:{...raw.event,...raw.header}},params);
 }
 for(const event of [{operator_tenant_key:'foreign'},{operator:{tenant_key:'foreign'}},{operator_id_list:[]},{operator_id_list:[{open_id:'other'}]},{file_token:'wrong'},{operator_type:'app'}]){
  await d.invoke({...raw,event:{...raw.event,...event}},params);
 }
 expect(post).not.toHaveBeenCalled();
 await expect(d.invoke(raw,params)).rejects.toThrow('observation delivery failed');
 await Promise.all([d.invoke(raw,params),d.invoke(raw,params)]);
 expect(post).toHaveBeenCalledTimes(2);
 const body=post.mock.calls[0][0];
 expect((await ingress(body)).status).toBe(403);
 env.FEISHU_OBSERVATION_TENANT=tenant;env.FEISHU_OBSERVATIONS=JSON.stringify(policy);
 for(const change of [{app_id:'other'},{tenant_key:'other'},{bot_id:'other'},{sender_id:'other'},{resource_id:'other'},{create_time:1},{text:'act'}]){
  expect((await ingress({...body,...change})).status).toBe(403);
 }
 expect((await ingress(body,'other-secret')).status).toBe(403);
 env.FEISHU_DIRECT_ONLY='true';
 expect((await ingress(body)).status).toBe(403);
 expect(db.prepare('SELECT count(*) n FROM event_dedup').get()?.n).toBe(0);
 await d.invoke({schema:'2.0',header:{event_type:'im.message.receive_v1'}},params);
 expect(delegate.invoke).toHaveBeenCalledTimes(1);
});


it.each(all.map(r=>[r.op] as const))('enforces request and receipt contract for %s',op=>{
 const r=registry.get(op)!,f=examples.get(op)!;
 const c=contract(op);
 const i=probe(r);
 validateRequest(op,f.query,f.body);
 validateResult(op,f.data);
 for(const [shape,data,other,query] of [[c.q,f.query,f.body,true],[c.b,f.body,f.query,false]] as const){
  for(const name of Object.keys(shape).filter(k=>!k.endsWith('?'))){
   const changed={...data};delete changed[name];
   expect(()=>validateRequest(op,query?changed:other,query?other:changed)).toThrow(/invalid_or_missing/);
  }
 }
 if(r.role!=='upload')expect(()=>resolve(i,env.APP_ID)).not.toThrow();
 expect(()=>validateResult(op,['unexpected'])).toThrow('unexpected_response_verify_before_retry');
 const k=Object.keys(c.out).find(x=>c.out[x]!=='any');
 if(k)expect(()=>validateResult(op,{...f.data,[k.replace(/\?$/,'')]:c.out[k]==='number'?'invalid':42})).toThrow('unexpected_response_verify_before_retry');
 if(r.as==='user'||r.role!=='read')expect(requiresApproval(r)).toBe(true);
});


import {decodeApi} from '../lib/feishu';
import {readSubscription} from '../lib/capabilities/subscription-read';
const audit:Record<string,{approval:boolean,as:string,method:string,path:string}>=JSON.parse(readFileSync('../docs/operation-evidence.json','utf8'));
it.each(all.map(r=>[r.op] as const))('rejects wrong execution mode and zero grants before dispatch for %s',async op=>{
 const s=await setup(),r=registry.get(op)!,i=probe(r),a=audit[op];
 expect(a).toMatchObject({as:r.as,method:r.verb,path:r.url,approval:requiresApproval(r)});
 if(r.role==='upload')i.file={transfer_id:'0'.repeat(64),sha256:'1'.repeat(64)};
 if(r.role==='private'){
  const pair=await crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,hash:'SHA-256',publicExponent:new Uint8Array([1,0,1])},true,['encrypt','decrypt']);
  env.FEISHU_OWNER_PUBLIC_JWK=JSON.stringify(await crypto.subtle.exportKey('jwk',pair.publicKey));
 }
 s.scopes=[];
 await expect(run(env,i,a.approval?'read':'prepare')).rejects.toThrow(a.approval?'confirmation_required':'use_read');
 await expect(run(env,i,a.approval?'prepare':'read')).rejects.toThrow('operation_scope_missing');
 expect(s.sent).toHaveLength(0);
});
it('checks menu targets and batch recipient/content combinations before any external action',async()=>{
 const s=await setup();
 for(const body of [{user_id:'all'},{user_id:''},{}]){
  await expect(run(env,{...src,operation:'bot.menu.delete',body},'prepare')).rejects.toThrow();
 }
 for(const extra of [{msg_type:'interactive',content:{text:'fixture'}},{msg_type:'text',card:{title:'fixture'}},{msg_type:'unknown',content:{text:'fixture'}}]){
  await expect(run(env,{...src,operation:'im.batch.send',body:{open_ids:['ou_fixture'],...extra}},'prepare')).rejects.toThrow('invalid_batch');
 }
 expect(s.sent).toHaveLength(0);
});
it('recognizes per-row conditional format failures even when Feishu returns code zero',async()=>{
 const s=await setup(),i=probe(registry.get('sheets.format.create')!);
 s.response={responses:[{res_code:0,cf_id:'rule'},{res_code:23,res_msg:'fixture'}]};
 const p=await run(env,i,'prepare');s.confirmation=String(p.required_reply);
 const input={...i,issued:p.issued,confirmation_id:proof};
 expect(await run(env,input,'commit')).toMatchObject({ok:false,error:'partial_or_pending_verify_before_retry'});
 await expect(run(env,input,'commit')).rejects.toThrow();
 expect(s.sent).toHaveLength(1);
});
it('does not retry a malformed successful reply or echo remote error text',async()=>{
 const s=await setup(),i=probe(registry.get('sheets.batch_sheets')!);
 s.response={replies:'invalid'};
 const p=await run(env,i,'prepare');s.confirmation=String(p.required_reply);
 const input={...i,issued:p.issued,confirmation_id:proof};
 await expect(run(env,input,'commit')).rejects.toThrow('unexpected_response_verify_before_retry');
 await expect(run(env,input,'commit')).rejects.toThrow();
 expect(s.sent).toHaveLength(1);
 await expect(decodeApi(Response.json({code:99991672,msg:'untrusted',error:{permission_violations:[{subject:'not valid'}]}}))).rejects.toThrow(/^feishu_99991672$/);
 await expect(decodeApi(new Response('untrusted',{status:503}))).rejects.toThrow(/^feishu_http_503$/);
});
it('refuses path injection, unsupported file types, and redirects in the subscription GET transport',async()=>{
 const mock=vi.spyOn(https,'request');
 for(const [path,type] of [['drive/v1/files/../subscriptions/test','doc'],['drive/v1/files/test/subscriptions/test','bad'],['//example.invalid','doc']]){
  await expect(readSubscription(path,{file_type:type},'fake')).rejects.toThrow('invalid_subscription_target');
 }
 expect(mock).not.toHaveBeenCalled();
 mock.mockImplementation(((_options:unknown,callback:(res:EventEmitter)=>void)=>{
  const req=new EventEmitter();
  return Object.assign(req,{end(){
   const res=Object.assign(new EventEmitter(),{statusCode:307});
   callback(res);res.emit('data',Buffer.from('{}'));res.emit('end');
  }});
 }) as unknown as typeof https.request);
 await expect(readSubscription('drive/v1/files/test/subscriptions/test',{file_type:'docx'},'fake')).rejects.toThrow('get_body_transport_unavailable');
 expect(mock).toHaveBeenCalledTimes(1);
});

it('restricts Base sharing to one documented field and requires a complete workflow definition before review',async()=>{
 const s=await setup();
 for(const [operation,body] of [
  ['base.form.share.update',{enabled:true,access_scope:'anyone'}],
  ['base.form.share.update',{settings:{show_source:true}}],
  ['base.dashboard.share.update',{settings:{enable_auto_analysis:true}}],
  ['base.dashboard.share.update',{settings:{show_source:'yes'}}],
  ['base.workflow.update',{title:'only title'}],
  ['base.workflow.update',{title:'clear everything',steps:[]}],
  ['base.workflow.create',{title:'unsafe',steps:[],enabled:true}],
  ['base.dashboard.block.update',{position:{x:1,y:1}}]
 ] as const){
  await expect(run(env,{...probe(registry.get(operation)!),body},'prepare')).rejects.toThrow();
 }
 expect(s.sent).toHaveLength(0);
});
it('uses the isolated observation policy without making the ordinary bridge opt in',async()=>{
 const delegate={invoke:vi.fn()},post=vi.fn().mockResolvedValue(202);
 const ordinary={appId:env.APP_ID,sender:env.SENDER_ID,bot:env.BOT_ID};
 expect(observationDispatcher(delegate,ordinary,post)).toBe(delegate);
 const dispatcher=observationDispatcher(delegate,{...ordinary,...fixturePolicy},post);
 await dispatcher.invoke(frame('drive.file.read_v1'),{needCheck:false});
 expect(post).not.toHaveBeenCalled();
 await dispatcher.invoke(frame('drive.file.edit_v1'),{needCheck:false});
 expect(post).toHaveBeenCalledTimes(1);
});

type LocalHeaders=Record<string,string>;
type WireClient={transmit:(frame:unknown)=>Promise<{code:number}>;packets:string[]};
interface LocalEndpoint{
 send:(route:string,body:string|Uint8Array,headers?:LocalHeaders)=>Promise<Response>;
 dial:(options:unknown,callback:unknown)=>unknown;
 start:(cfg:ReturnType<typeof config>,secret:string)=>Promise<WireClient>;
 close:()=>Promise<void>;
}
const {loopback}=createRequire(process.cwd()+'/tests/capabilities.test.ts')('./loopback.mjs') as {
 loopback:(handler:(url:string,method:string,headers:LocalHeaders,bytes:Buffer)=>Promise<Response>)=>Promise<LocalEndpoint>;
};
it('sends a GET body over real local Node TLS to a strict HTTP handler and honors denial',async()=>{
 const receipts:{url:string,method:string,body:string,auth:boolean,bytes:boolean}[]=[];
 const local=await loopback(async(url,method,headers,bytes)=>{
  receipts.push({url,method,body:bytes.toString(),auth:headers.authorization==='Bearer synthetic',bytes:Number(headers['content-length'])===bytes.length});
  return receipts.length===1?api({subscription_id:'probe',is_subcribe:true}):Response.json({code:99991672,msg:'sensitive fixture'},{status:403});
 });
 try{
  // Only substitute the connection destination. The request, response parser and TLS are real.
  vi.spyOn(https,'request').mockImplementation(((opts:{hostname:string;port:number},callback:unknown)=>{
   expect([opts.hostname,opts.port]).toEqual(['open.feishu.cn',443]);return local.dial(opts,callback);
  }) as unknown as typeof https.request);
  const route='drive/v1/files/fixture/subscriptions/probe';
  const call=()=>readSubscription(route,{file_type:'docx'},'synthetic');
  expect((await call()).data).toEqual({subscription_id:'probe',is_subcribe:true});
  await expect(call()).rejects.toThrow(/^feishu_99991672$/);
  expect(receipts).toEqual(Array(2).fill({url:'/open-apis/'+route,method:'GET',body:'{"file_type":"docx"}',auth:true,bytes:true}));
 }finally{await local.close()}
});
it('uses real loopback WSS, protobuf ACK, HTTPS relay and Site with retry, replay and cross-app denial',async()=>{
 env.APP_ID='cli_'+'0'.repeat(16); // SDK requires a 16-hex application ID even for loopback.
 const s=await setup();
 env.FEISHU_OBSERVATION_TENANT=tenant;env.FEISHU_OBSERVATIONS=JSON.stringify(policy);
 vi.mocked(https.request).mockRestore(); // Exercise real sockets, never the operation-transport spy.
 const captured:string[]=[],original=globalThis.fetch;
 let rejectFirst=true;
 const local=await loopback(async(url,method,headers,bytes)=>{
  const request=new Request('https://fixture.invalid'+url,{method,headers,body:new Uint8Array(bytes)});
  if(url==='/api/event'){
   captured.push(bytes.toString());
   return forward(request,'https://fixture.chatgpt.site');
  }
  if(url!=='/feishu/webhook')return new Response(null,{status:404});
  if(rejectFirst){rejectFirst=false;return new Response(null,{status:503})}
  return webhook(request,env);
 });
 try{
  vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
   if(url!=='https://fixture.chatgpt.site/feishu/webhook')return original(url,init);
   expect(init.redirect).toBe('manual');
   return local.send('/feishu/webhook',init.body as Uint8Array,Object.fromEntries(new Headers(init.headers)));
  });
  const t='drive.file.edit_v1',ev=frame(t);
  const client=await local.start(config(),env.FEISHU_APP_SECRET);
  expect(await client.transmit({...ev,header:{...ev.header,tenant_key:'other'}})).toEqual({code:200});
  expect(client.packets).toHaveLength(0);
  expect(await client.transmit(ev)).toEqual({code:500});
  expect(await client.transmit(ev)).toEqual({code:200});
  expect(await client.transmit(ev)).toEqual({code:200});
  expect(client.packets).toHaveLength(2);
  expect(captured).toEqual(client.packets);
  const packet=client.packets[1];
  expect(packet).not.toMatch(/do-not-execute|synthetic|untrusted|res_fixture|fixtureTenant|test-only/);
  expect((await local.send('/api/event',packet)).status).toBe(200);
  const broken=JSON.parse(packet);broken.encrypt=broken.encrypt.slice(0,-8)+'AAAAAAAA';
  expect((await local.send('/api/event',JSON.stringify(broken))).status).toBe(403);
  const foreign=await local.start(config(),'other-synthetic-key');
  expect(await foreign.transmit(ev)).toEqual({code:500});
  expect((await observations(env,{...src,event:t,resource_id:'res_fixture'})).total).toBe(1);
  expect(db.prepare('SELECT count(*) n FROM subscriptions').get()?.n).toBe(0);
  expect(s.sent).toHaveLength(0);
 }finally{await local.close()}
});

it.each(['access_denied','expired_token','invalid_grant','wrong_user'])('never installs or reuses a rejected OAuth device grant (%s)',async reason=>{
 vi.useFakeTimers({toFake:['Date']});
 let polls=0;
 vi.stubGlobal('fetch',async(url:string)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.includes('/application/v6/'))return api({app:{scopes:[{scope:'search:message',token_types:['user']}]}});
  if(url.endsWith('/device_authorization'))return Response.json({device_code:'private-fixture',verification_uri_complete:'https://accounts.feishu.cn/device',interval:5,expires_in:240});
  if(url.endsWith('/oauth/v3/token')){
   polls++;
   if(reason==='wrong_user')return Response.json({access_token:'synthetic-token',scope:'search:message',expires_in:3600});
   return Response.json({error:reason,error_description:'hidden diagnostic fixture'},{status:400});
  }
  if(url.includes('/authen/v1/user_info'))return api({open_id:'foreign'});
  throw Error('unsupported test URL');
 });
 try{
  await authorizeUser(env,'start',['search:message']);
  vi.setSystemTime(Date.now()+6000);
  await expect(authorizeUser(env,'finish')).rejects.toMatchObject({category:reason==='wrong_user'?'wrong_feishu_user':'oauth_'+reason});
  await expect(authorizeUser(env,'finish')).rejects.toThrow('authorization_missing_or_expired');
  expect(polls).toBe(1);
  expect(db.prepare('SELECT count(*) n FROM dot_grants').get()?.n).toBe(0);
 }finally{vi.useRealTimers()}
});
it.each(['base.page.get','base.form.detail','base.page.block.get','im.message.search'])('preserves identity on an ACL refusal and never retries or echoes details for %s',async op=>{
 const s=await setup(),r=registry.get(op)!,i=probe(r),fetchStub=globalThis.fetch;
 if(r.as==='user')await personal();
 const actual:string[]=[];
 const path=base+resolve(i,env.APP_ID).path;
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url!==path)return fetchStub(url,init);
  actual.push(new Headers(init.headers).get('Authorization')||'missing');
  return Response.json({code:99991672,msg:'hidden fixture',data:{client_id:'hidden',password:'hidden'},
   error:{permission_violations:[{subject:'hidden personal details'}]}},{status:403});
 });
 if(requiresApproval(r)){
  const p=await run(env,i,'prepare');s.confirmation=String(p.required_reply);
  const input={...i,issued:p.issued,confirmation_id:proof};
  await expect(run(env,input,'commit')).rejects.toThrow(/^feishu_99991672$/);
  await expect(run(env,input,'commit')).rejects.toThrow();
 }else{
  const reply=await tool('feishu_operation_read',i);
  expect(JSON.stringify(reply)).toContain('feishu_99991672');
  expect(JSON.stringify(reply)).not.toMatch(/hidden|fixture123|Bearer/);
 }
 expect(actual).toEqual([r.as==='user'?'Bearer personal':'Bearer fake']);
 expect(s.sent).toHaveLength(0);
});
it.each(['base.page.get','base.form.detail','base.page.block.get'])('checks the resolved Base detail and returns data without secrets for %s',async op=>{
 const s=await setup(),i=probe(registry.get(op)!);
 const data=examples.get(op)!.data;
 s.response={...data,client_id:'hidden',user_agent:'hidden',share_token:'hidden',device_id:'hidden'};
 const result=await run(env,i,'read');
 expect(result).toMatchObject({untrusted_data:true,data});
 expect(JSON.stringify(result)).not.toMatch(/hidden|Bearer/);
 expect(s.sent).toHaveLength(1);
});
it.each([
 ['base.form.detail',{questions:[{id:'q',title:'Question',type:'text',required:'yes'}]}],
 ['base.form.detail',{questions:[{id:'q',title:'Question',type:'text',required:true,filter:{conjunction:'and',conditions:[{field_name:'name',operator:'is'}]}}]}],
 ['base.form.detail',{questions:[{id:'q',title:'Question',type:'text',required:true},{id:'q',title:'Other',type:'text',required:true}]}],
 ['base.page.block.get',{data_config:{text:42}}],
 ['base.page.block.get',{widget_id:'another_widget'}],
 ['base.page.get',{page_id:'another_page'}],
 ['base.page.get',{widgets:[{name:'Widget',chart_token:23}]}],
 ['base.page.get',{name:''}],
 ['base.page.list',{items:[{name:'',page_id:'forbidden'}]}]
] as const)('rejects inconsistent, hidden or malformed Base data for %s',async(op,delta)=>{
 const s=await setup(),i=probe(registry.get(op)!);
 s.response={...examples.get(op)!.data,...delta};
 await expect(run(env,i,'read')).rejects.toThrow(/unexpected_response|response_target_mismatch|base_resource_not_visible/);
 expect(s.sent).toHaveLength(1);
});
it('enforces the worker transport gate before grant lookup and reports the limitation in the catalog',async()=>{
 const s=await setup(),op='drive.file.subscription.get';
 vi.stubGlobal('WebSocketPair',function(){});
 const catalog=result(await tool('feishu_operations',{prefix:op}));
 expect(catalog.operations[0]).toMatchObject({op,unavailable:'get_body_runtime_unsupported'});
 await expect(run(env,probe(registry.get(op)!),'read')).rejects.toThrow('get_body_runtime_unsupported');
 expect(s.sent).toHaveLength(0);
});

it('relays real signed HTTPS requests locally and rejects modified, stale, wrong-app or wrong-token requests without storing callback contents',async()=>{
 const state=await setup();
 vi.mocked(https.request).mockRestore();
 env.FEISHU_ENCRYPT_KEY='synthetic-key';env.FEISHU_VERIFY_TOKEN='synthetic-token';
 env.FEISHU_OBSERVATION_TENANT=tenant;env.FEISHU_OBSERVATIONS=JSON.stringify(policy);
 const t='card.action.trigger',ev=frame(t),original=globalThis.fetch;
 const local=await loopback(async(url,method,headers,bytes)=>{
  const req=new Request('https://fixture.invalid'+url,{method,headers,body:new Uint8Array(bytes)});
  return url==='/api/event'?forward(req,'https://fixture.chatgpt.site'):webhook(req,env);
 });
 const send=async(req:Pick<Request,'headers'|'text'>)=>local.send('/api/event',await req.text(),Object.fromEntries(req.headers));
 const total=async()=>(await observations(env,{...src,event:t,resource_id:'res_fixture'})).total;
 try{
  vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
   if(url!=='https://fixture.chatgpt.site/feishu/webhook')return original(url,init);
   const h=Object.fromEntries(new Headers(init.headers));
   expect(h.authorization).toBeUndefined();
   expect(h.cookie).toBeUndefined();
   return local.send('/feishu/webhook',init.body as Uint8Array,h);
  });
  for(const opts of [{tamper:true},{token:'other'},{tsAge:601000},{app:'another'}]){
   const reply=await send(signedRequest(t,ev.event,opts));
   expect(reply.status).toBe(403);
   expect(await reply.json()).toEqual({code:403});
  }
  const badNonce=signedRequest(t,ev.event);badNonce.headers.set('x-lark-request-nonce','modified');
  expect((await send(badNonce)).status).toBe(403);
  await send(signedRequest(t,ev.event,{tenant:'other'}));
  expect(await total()).toBe(0);
  const packet=signedRequest(t,ev.event);
  packet.headers.set('Authorization','Bearer private-fixture');
  packet.headers.set('Cookie','private-fixture');
  for(const request of [packet.clone(),packet]){
   const response=await send(request);
   expect(await response.json()).toEqual({code:0});
  }
  expect(await total()).toBe(1);
  const stored=db.prepare('SELECT * FROM event_dedup').all();
  expect(JSON.stringify(stored)).not.toMatch(/untrusted|private-fixture|synthetic-token|do-not-execute|res_fixture|fixtureTenant/);
  expect(db.prepare('SELECT count(*) n FROM subscriptions').get()?.n).toBe(0);
  expect(state.sent).toHaveLength(0);
 }finally{await local.close()}
});
it('passes the one project rule from the plugin preset through authenticated connection discovery',async()=>{
 await setup();
 const apiResult=result(await tool('feishu_get_connection_info',{}));
 const rules=readFileSync('plugin/skills/use-feishudot/SKILL.md','utf8').split('\n').filter(t=>t.includes('AGENTS.md'));
 expect(rules).toHaveLength(1);
 expect(apiResult.project_guidance).toEqual(rules[0].slice(2));
 expect(apiResult.project_guidance).toMatch(/actual repository.*AGENTS\.md.*repository instructions/);
 expect(apiResult.project_guidance).not.toMatch(/Plane/i);
});
