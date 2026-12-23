import {owner, boundedText, type Env} from './config';
import {encrypt, decrypt, equal} from './crypto';
import {deliveryKey} from '../events/dedup';

const slot=(env:Env)=>deliveryKey(env,JSON.stringify([env.APP_ID,env.OWNER_USER_ID,env.SENDER_ID]),'event-credentials');
type Keys={key:string;token:string};

export async function eventKeys(env:Env):Promise<Keys|undefined>{
 const {FEISHU_ENCRYPT_KEY:key,FEISHU_VERIFY_TOKEN:token}=env;
 // Never mix a half-configured pair of environment variables with the vault.
 if(key||token)return key&&token?{key,token}:undefined;
 const id=slot(env);
 const row=await env.DB.prepare('SELECT value FROM dot_grants WHERE id=?').bind(id).first<{value:string}>();
 if(row)return JSON.parse(await decrypt(row.value,env.SUBSCRIPTION_ENCRYPTION_KEY,id)) as Keys;
}
const escape=(text:string)=>text.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!));
const baseHeaders={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex',
 'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
const fail=(code:number)=>new Response(null,{status:code,headers:baseHeaders});
export async function webhookSettings(req:Request,env:Env){
 if(req.method!=='GET'&&req.method!=='POST')return fail(405);
 if(req.method==='GET'&&!req.headers.get('oai-authenticated-user-id'))
  return new Response(null,{status:303,headers:{...baseHeaders,Location:'/signin-with-chatgpt?return_to=%2Fsetup%2Fwebhook'}});
 try{owner(req,env)}catch{return fail(403)}
 if(!env.APP_ID||!env.SENDER_ID||!env.SUBSCRIPTION_ENCRYPTION_KEY)return fail(503);
 const proof=(expires:string)=>deliveryKey(env,slot(env),`webhook-form:${expires}`);
 const expires=String(Date.now()+15*60_000);
 const managed=!!(env.FEISHU_ENCRYPT_KEY||env.FEISHU_VERIFY_TOKEN);
 if(req.method==='POST'){
  if(managed)return fail(409);
  // Sites can normalize the request origin. Verify a short-lived owner form instead.
  if(req.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')return fail(415);
  const form=new URLSearchParams(await boundedText(req,2048));
  const exp=form.get('expires')||'';
  if(!/^\d{13}$/.test(exp)||Number(exp)<=Date.now()||!equal(form.get('proof')||'',proof(exp)))return fail(403);
  const key=form.get('encrypt_key')?.trim(),token=form.get('verification_token')?.trim();
  if(form.get('app_id')!==env.APP_ID||!key||!token||key===token||![key,token].every(s=>/^[!-~]{12,128}$/.test(s)))return fail(400);
  const id=slot(env);
  const sealed=await encrypt(JSON.stringify({key,token}),env.SUBSCRIPTION_ENCRYPTION_KEY,id);
  await env.DB.prepare('INSERT INTO dot_grants(id,value,expires_at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value,expires_at=excluded.expires_at')
   .bind(id,sealed,Number.MAX_SAFE_INTEGER).run();
  return new Response(null,{status:303,headers:{...baseHeaders,Location:'/setup/webhook'}});
 }
 const saved=!!await eventKeys(env);
 const status=saved?(managed?'已从站点机密加载':'已加密保存'):(managed?'站点机密配置不完整':'等待配置');
 return new Response(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>事件加密 · FeishuDot</title>
<style>*{box-sizing:border-box}body{margin:0;background:#f4f7f6;color:#122e2b;font:16px/1.6 system-ui,sans-serif}main{max-width:560px;margin:8vh auto;padding:28px}
header{display:flex;align-items:center;justify-content:space-between;color:#096955;font-weight:650}small{font-size:13px}
h1{font-size:30px;margin:30px 0 8px;letter-spacing:-.6px}p{color:#46605c;font-size:15px}
form{padding:24px;background:white;border-radius:16px;border:1px solid #d4e2df;margin:26px 0 20px}
label{display:block;font-size:14px;font-weight:600}input,button{font:inherit;border-radius:8px;width:100%;padding:11px}
input{display:block;border:1px solid #c3d5d0;margin:6px 0 18px}input:focus-visible{outline:2px solid #137d66}button{border:0;background:#096955;color:white;font-weight:600;cursor:pointer}
a{color:#096955}code{overflow-wrap:anywhere}</style>
<main><header>FeishuDot <small>${status}</small></header><h1>飞书事件加密</h1>
<code>${escape(env.APP_ID)}</code>
<p>${managed?'请在 Sites 机密管理中维护两项凭据。':'请从同一飞书应用的「事件与回调 → 加密策略」填写两项凭据。保存后仅显示配置状态。'}</p>
${managed?'':`<form method="post" action="/setup/webhook" autocomplete="off">
<input type="hidden" name="expires" value="${expires}">
<input type="hidden" name="proof" value="${proof(expires)}">
<input type="hidden" name="app_id" value="${escape(env.APP_ID)}">
<label>Encrypt Key<input name="encrypt_key" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label>
<label>Verification Token<input name="verification_token" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label>
<button>${saved?'更新两项凭据':'加密保存'}</button></form>`}
<p>保存后，请在飞书验证请求地址并发布事件配置。</p><a href="/setup">查看连接状态</a></main></html>`,{headers:{...baseHeaders,'Content-Type':'text/html; charset=utf-8'}});
}
