import {api,auth} from './feishu';
import {deliveryKey} from './events/dedup';
import {encrypt,decrypt} from './runtime/crypto';
import {Failure,boundedText,type Env} from './runtime/config';

type Grant={access:string;until:number;refresh?:string;scope:string};
type Pending={selection?:string[];batch?:string[];device:string;next:number;interval:number;url:string;code?:string;requested:number;total:number};
type Secret={value:string;expires_at:number;locked:number};
const id=(env:Env,kind:string)=>deliveryKey(env,JSON.stringify([env.APP_ID,env.SENDER_ID,env.OWNER_USER_ID]),'user:'+kind);
async function read<T>(env:Env,key:string){
 const row=await env.DB.prepare('SELECT * FROM dot_grants WHERE id=? AND expires_at>?').bind(key,Date.now()).first<Secret>();
 if(!row)return;
 return {row,data:JSON.parse(await decrypt(row.value,env.SUBSCRIPTION_ENCRYPTION_KEY,key)) as T};
}
async function save(env:Env,key:string,data:Pending|Grant,until:number,lock?:number){
 const value=await encrypt(JSON.stringify(data),env.SUBSCRIPTION_ENCRYPTION_KEY,key);
 if(lock!==undefined){
  const changed=await env.DB.prepare('UPDATE dot_grants SET value=?,expires_at=?,locked=0 WHERE id=? AND locked=? RETURNING id')
   .bind(value,until,key,lock).first();
  if(!changed)throw new Failure('grant_changed');
 }else{
  await env.DB.prepare('INSERT INTO dot_grants(id,value,expires_at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value,expires_at=excluded.expires_at,locked=0')
   .bind(key,value,until).run();
 }
}
async function exclusive<T>(env:Env,key:string,row:Secret,work:(lock:number)=>Promise<T>){
 const now=Date.now(),lock=now+30000;
 const claimed=await env.DB.prepare('UPDATE dot_grants SET locked=? WHERE id=? AND value=? AND locked<? RETURNING id').bind(lock,key,row.value,now).first();
 if(!claimed)throw new Failure('grant_busy',3);
 try{return await work(lock)}
 finally{await env.DB.prepare('UPDATE dot_grants SET locked=0 WHERE id=? AND locked=?').bind(key,lock).run()}
}
export async function permissions(env:Env){
 const app=(await api(env,'application/v6/applications/'+env.APP_ID+'?lang=zh_cn',undefined,await auth(env))).data?.app;
 if(!Array.isArray(app?.scopes))throw new Failure('app_scopes_unavailable');
 const scopes=(type:string):string[]=>Array.from(new Set<string>(app.scopes.filter((s:{scope:string;token_types?:string[]})=>
   /^[a-zA-Z0-9_.:-]+$/.test(s.scope)&&s.token_types?.includes(type)).map((s:{scope:string})=>s.scope))).sort();
 return {tenant:scopes('tenant'),user:scopes('user'),event_mode:app.event_info?.event_type??null};
}
async function oauth(env:Env,values:Record<string,string>,device=false){
 const endpoint=device?'/oauth/v1/device_authorization':'/oauth/v3/token';
 const headers:Record<string,string>={'Content-Type':'application/x-www-form-urlencoded'};
 if(device)headers.Authorization='Basic '+Buffer.from(env.APP_ID+':'+env.FEISHU_APP_SECRET).toString('base64');
 const body=new URLSearchParams({client_id:env.APP_ID,...(!device?{client_secret:env.FEISHU_APP_SECRET}:{}),...values});
 const response=await fetch('https://accounts.feishu.cn'+endpoint,{method:'POST',redirect:'error',headers,body,signal:AbortSignal.timeout(9000)});
 const raw=await boundedText(response,128000);
 let r;
 try{r=JSON.parse(raw)}catch{throw new Failure('oauth_http_'+response.status)}
 if(typeof r!=='object'||!r)throw new Failure('oauth_bad_response');
 if(r.error||!response.ok||r.code){
  const detail=String(r.error_description??r.msg??'');
  if(/too many scopes|scope.{0,45}(?:limit|too (?:long|large|many)|exceed)|(?:最多|超过).{0,12}scope/i.test(detail)||response.status===413)
   throw new Failure('oauth_scope_limit');
  const reason=['invalid_request','unauthorized_client','authorization_pending','slow_down','access_denied','expired_token','invalid_grant','invalid_scope','invalid_client'].includes(r.error)?r.error:'http_'+response.status+(Number.isSafeInteger(r.code)?'_'+r.code:'');
  throw new Failure('oauth_'+reason);
 }
 return r;
}
async function accept(env:Env,r:Record<string,unknown>,key:string,lock:number,prior?:Grant,requested?:string[]){
 if(typeof r.access_token!=='string'||!r.access_token||!(Number(r.expires_in)>0))throw new Failure('invalid_grant_response');
 const who=(await api(env,'authen/v1/user_info',undefined,r.access_token)).data;
 if(!env.SENDER_ID||who?.open_id!==env.SENDER_ID)throw new Failure('wrong_feishu_user');
 const grant:Grant={access:r.access_token,until:Date.now()+Number(r.expires_in)*1000,
  refresh:typeof r.refresh_token==='string'?r.refresh_token:undefined,
  scope:typeof r.scope==='string'?r.scope:prior?.scope??''};
 const permitted=prior?.scope.split(' ')??requested;
 if(!permitted||!grant.scope||grant.scope.split(' ').some(s=>!permitted.includes(s))||
   (grant.refresh&&!permitted.includes('offline_access')))throw new Failure('unrequested_oauth_grant');
 const expiry=grant.refresh&&Number(r.refresh_token_expires_in)>0?Date.now()+Number(r.refresh_token_expires_in)*1000:grant.until;
 if(prior)await save(env,key,grant,Math.max(grant.until,expiry),lock);
 else{
  // Atomically consume the pending device code. A superseded or disconnected
  // request must never silently install its credentials afterwards.
  const grantId=id(env,'grant')+':'+crypto.randomUUID();
  const sealed=await encrypt(JSON.stringify(grant),env.SUBSCRIPTION_ENCRYPTION_KEY,grantId);
  const installed=await env.DB.prepare('UPDATE dot_grants SET id=?,value=?,expires_at=?,locked=0 WHERE id=? AND locked=? RETURNING id')
    .bind(grantId,sealed,Math.max(grant.until,expiry),key,lock).first();
  if(!installed)throw new Failure('authorization_superseded');
 }
 return grant;
}
async function grants(env:Env){
 const prefix=id(env,'grant');
 const rows=await env.DB.prepare('SELECT * FROM dot_grants WHERE substr(id,1,?)=? AND expires_at>? ORDER BY expires_at DESC')
  .bind(prefix.length,prefix,Date.now()).all<Secret&{id:string}>();
 return Promise.all(rows.results.map(async row=>{
  const data=JSON.parse(await decrypt(row.value,env.SUBSCRIPTION_ENCRYPTION_KEY,row.id)) as Grant;
  return {row,data,scopes:data.scope.split(' ').filter(Boolean)};
 }));
}
async function settleConsent(env:Env){
 const pending=await read<Pending>(env,id(env,'device'));
 if(pending&&pending.data.next<=Date.now()){
  try{await authorizeUser(env,'finish')}
  catch(e){
   if(!(e instanceof Failure)||!['oauth_authorization_pending','oauth_slow_down','grant_busy','authorization_missing_or_expired'].includes(e.category))throw e;
  }
 }
}
export async function userAccess(env:Env,path='',scope?:string){
 const domain=path.split('/')[0];
 const available=await grants(env);
 const essentials:Record<string,string>={bitable:'bitable:app',wiki:'wiki:node:retrieve',sheets:'sheets:spreadsheet:read',docx:'docx:document',im:'im:message:readonly'};
 const cur=scope?available.find(g=>g.scopes.includes(scope)):
   available.find(g=>g.scopes.includes(essentials[domain]))||available.find(g=>g.scopes.some(s=>s.startsWith(domain+':')))||available[0];
 if(!cur){
  if(scope)throw new Failure('user_scope_not_granted',undefined,[scope]);
  return;
 }
 const key=cur.row.id;
 if(cur.data.until>Date.now()+60000)return cur.data.access;
 if(!cur.data.refresh)throw new Failure('user_consent_expired');
 return exclusive(env,key,cur.row,async lock=>{
  const r=await oauth(env,{grant_type:'refresh_token',refresh_token:cur.data.refresh!});
  return (await accept(env,r,key,lock,cur.data)).access;
 });
}
export async function authorizeUser(env:Env,action:'status'|'start'|'finish'|'disconnect'|'resume',selection?:string[]){
 const key=id(env,'device'),grantKey=id(env,'grant');
 await env.DB.prepare('DELETE FROM dot_grants WHERE expires_at<=?').bind(Date.now()).run();
 if(action==='disconnect'){
  await env.DB.prepare('DELETE FROM dot_grants WHERE id=? OR substr(id,1,?)=?').bind(key,grantKey.length,grantKey).run();
  return {connected:false,local_grant_removed:true};
 }
 if(action==='finish'){
  const cur=await read<Pending>(env,key);
  if(!cur)throw new Failure('authorization_missing_or_expired');
  return exclusive(env,key,cur.row,async lock=>{
   const now=Date.now();
   if(cur.data.next>now)throw new Failure('oauth_authorization_pending',Math.ceil((cur.data.next-now)/1000));
   let r;
   try{r=await oauth(env,{grant_type:'urn:ietf:params:oauth:grant-type:device_code',device_code:cur.data.device})}
   catch(e){
    if(e instanceof Failure&&['oauth_access_denied','oauth_expired_token','oauth_invalid_grant'].includes(e.category))
     await env.DB.prepare('DELETE FROM dot_grants WHERE id=? AND locked=?').bind(key,lock).run();
    if(e instanceof Failure&&['oauth_authorization_pending','oauth_slow_down'].includes(e.category)){
     const interval=cur.data.interval+(e.category==='oauth_slow_down'?5:0);
     await save(env,key,{...cur.data,interval,next:Date.now()+interval*1000},cur.row.expires_at,lock);
     throw new Failure(e.category,interval);
    }
    throw e;
   }
   try{
    const grant=await accept(env,r,key,lock,undefined,cur.data.batch);
    const all=await grants(env);
    return {connected:true,renewable:!!grant.refresh,granted_scopes:[...new Set(all.flatMap(g=>g.scopes))]};
   }catch(e){
    await env.DB.prepare('DELETE FROM dot_grants WHERE id=? AND locked=?').bind(key,lock).run();
    throw e;
   }
  });
 }
 if(action==='resume'){
  const pending=await read<Pending>(env,key);
  if(pending?.data.batch)return ticket(pending.data,pending.row.expires_at);
  return {connected:(await grants(env)).length>0};
 }
 if(action==='start'){
  if(!selection?.some(s=>s!=='offline_access'))throw new Failure('select_user_scopes');
  try{await settleConsent(env)}
  catch(e){if(!(e instanceof Failure&&['oauth_access_denied','oauth_expired_token','oauth_invalid_grant'].includes(e.category)))throw e}
 }
 const enabled=await permissions(env);
 const all=await grants(env);
 const granted=[...new Set(all.flatMap(g=>g.scopes))];
 const chosen=action==='start'?[...new Set(selection)].sort():enabled.user;
 if(chosen.some(s=>!enabled.user.includes(s)))throw new Failure('unpublished_user_scope');
 const missing=chosen.filter(s=>s!=='offline_access'&&!granted.includes(s));
 const active=await read<Pending>(env,key);
 if(action==='status'||(!missing.length&&all.length)){
  return {enabled,connected:!!all.length,renewable:all.length>0&&all.every(g=>!!g.data.refresh),granted_scopes:granted,
   pending:!!active,remaining:missing.length};
 }
 if(active?.data.url){
  if(active.data.selection?.join(' ')!==chosen.join(' '))throw new Failure('different_consent_pending');
  return ticket(active.data,active.row.expires_at);
 }
 if(!missing.length)throw new Failure('app_has_no_user_scopes');
 // Only explicitly selected scopes. A renewable grant also requires explicit selection.
 const refresh=chosen.includes('offline_access')?['offline_access']:[];
 const priority='bitable:app wiki:node:retrieve wiki:node:read sheets:spreadsheet:read sheets:spreadsheet:write_only docx:document drive:drive base:record:read base:record:retrieve base:table:read base:field:read im:message:readonly im:message.group_msg:get_as_user im:message.p2p_msg:get_as_user im:chat:read search:message search:docs:read task:task:read task:tasklist:read task:task:write task:tasklist:write calendar:calendar contact:user.base:readonly'.split(' ');
 const ranked=[...new Set([...priority.filter(s=>missing.includes(s)),...missing])];
 let r,requested=0,accepted:string[]=[];
 for(const cap of [...new Set([missing.length+refresh.length,200,100,50,25])]){
  if(cap>missing.length+refresh.length)continue;
  const batch=[...ranked.slice(0,cap-refresh.length),...refresh].sort();
  try{r=await oauth(env,{scope:batch.join(' ')},true);requested=batch.length;accepted=batch;break}
  catch(e){if(!(e instanceof Failure&&e.category==='oauth_scope_limit'))throw e}
 }
 if(!r)throw new Failure('oauth_scope_limit');
 const link=new URL(r.verification_uri_complete||r.verification_uri);
 if(link.protocol!=='https:'||link.username||link.password||link.port||!/(^|\.)feishu\.cn$/i.test(link.hostname)||
    !r.device_code||!(r.expires_in>0))throw new Failure('invalid_device_response');
 const interval=Math.max(5,Number(r.interval)||5);
 const data={batch:accepted,selection:chosen,device:r.device_code,interval,next:Date.now()+interval*1000,url:link.href,code:r.verification_uri_complete?undefined:r.user_code,
  requested,total:missing.length+refresh.length};
 const expires=Date.now()+r.expires_in*1000;
 await save(env,key,data,expires);
 return ticket(data,expires);
}
function ticket(data:Pending,expires:number){
 return {verification_url:data.url,...(data.code?{user_code:data.code}:{}),expires_in:Math.floor((expires-Date.now())/1000),
   interval:data.interval,requested:data.requested,remaining_after_batch:data.total-data.requested};
}

// A read may fall back to the app only if there is no personal grant. Never retry a write as another identity.
export async function readIdentity(env:Env,bot:string,path=''){
 return (await userAccess(env,path))??bot;
}
