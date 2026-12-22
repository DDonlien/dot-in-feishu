import {it,expect} from 'vitest';
import {createHmac} from 'node:crypto';
import {receive} from '../lib/events/delivery';
import {claimDelivery} from '../lib/events/dedup';
import type {Env} from '../lib/runtime/config';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
const db=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+f,'utf8'));
const env={OWNER_USER_ID:'owner',FEISHU_APP_SECRET:'test-only',SENDER_ID:'owner',SUBSCRIPTION_ENCRYPTION_KEY:Buffer.alloc(32,1).toString('base64'),DB:{prepare(sql:string){return {bind(...args:string[]){return {first:()=>db.prepare(sql).get(...args),run:()=>db.prepare(sql).run(...args),all:()=>({results:db.prepare(sql).all(...args)})}}}}}} as unknown as Env;
const msg={sender_id:'owner',conversation_id:'oc_test',message_id:'om_testing',parent_id:null,root_id:null,text:'test',message_type:'text',chat_type:'p2p',mentions_bot:false};
function req(data:object,delay=0,key='test-only'){
 const body=JSON.stringify(data),t=String(Date.now()-delay);
 return new Request('https://example.com/feishu/events',{method:'POST',body,headers:{'x-feishu-time':t,'x-feishu-signature':createHmac('sha256',key).update('FeishuDot:v1:'+t+':'+body).digest('hex')}});
}
it('rejects unsigned, stale, foreign and unmentioned events',async()=>{
 for(const r of [req(msg,0,'wrong'),req(msg,120000),req({...msg,sender_id:'someone'}),req({...msg,chat_type:'group'})])expect((await receive(r,env)).status).toBe(403);
});
it('does not report delivery without a subscription',async()=>expect((await receive(req(msg),env)).status).toBe(409));
it('only claims an incoming message once',async()=>{
 const now=Date.now();
 expect(await claimDelivery(env,'m','s',now)).toBeTruthy();
 expect(await claimDelivery(env,'m','s',now+1)).toBeNull();
});
import {createHash,createCipheriv,randomBytes} from 'node:crypto';
import {webhook} from '../lib/events/webhook';
import {track,setProgress} from '../lib/progress';
import {vi} from 'vitest';
Object.assign(env,{FEISHU_VERIFY_TOKEN:'test',FEISHU_ENCRYPT_KEY:'localfixture',APP_ID:'test',BOT_ID:'bot'});
function event(value:unknown,signed=true){
 const iv=randomBytes(16),cipher=createCipheriv('aes-256-cbc',createHash('sha256').update(env.FEISHU_ENCRYPT_KEY).digest(),iv);
 const body=JSON.stringify({encrypt:Buffer.concat([iv,cipher.update(JSON.stringify(value)),cipher.final()]).toString('base64')});
 const stamp=String(Math.floor(Date.now()/1000)),nonce='fixture';
 return new Request('https://example.com/feishu/webhook',{method:'POST',body,headers:{'x-lark-request-timestamp':stamp,'x-lark-request-nonce':nonce,'x-lark-signature':signed?createHash('sha256').update(stamp+nonce+env.FEISHU_ENCRYPT_KEY+body).digest('hex'):'bad'}});
}
it('answers encrypted challenges only with valid verification token',async()=>{
 const c={type:'url_verification',challenge:'test',token:'test'};
 expect(await (await webhook(event(c,false),env)).json()).toEqual({challenge:'test'});
 expect((await webhook(event({...c,token:'invalid'}),env)).status).toBe(403);
});
it('rejects wrong signatures and app ids, ignores other senders',async()=>{
 const v={header:{token:'test',app_id:'test',event_type:'im.message.receive_v1'},event:{sender:{sender_type:'user',sender_id:{open_id:'other'}}}};
 expect((await webhook(event(v,false),env)).status).toBe(403);
 expect((await webhook(event(v),env)).status).toBe(200);
 v.header.app_id='other';
 expect((await webhook(event(v),env)).status).toBe(403);
});
it('deduplicates reads, replaces only bot reactions, clears a waiting DM on next response',async()=>{
 const calls:string[]=[];
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return Response.json({code:0,tenant_access_token:'fake',expire:7200});
  if(init.method==='GET')return Response.json({code:0,data:{items:[{sender:{sender_type:'app'},message_id:'om_question',msg_type:'text',body:{content:JSON.stringify({text:'⭕️ 请确认'})}}]}});
  if(init.method==='PUT'){calls.push(JSON.parse(JSON.parse(String(init.body)).content).text);return Response.json({code:0})}
  calls.push(init.method==='DELETE'?'remove':JSON.parse(String(init.body)).reaction_type.emoji_type);
  return Response.json({code:0,data:{reaction_id:'bot-test'}});
 });
 try{
 const t=Date.now();
 await track(env,msg,t,t,'webhook');await track(env,msg,t,t,'webhook');
 for(const phase of ['thinking','codex','writing','waiting'] as const)await setProgress(env,msg.message_id,phase,phase==='waiting'?'om_question':undefined);
 expect(calls).toEqual(['GLANCE','remove','THINKING','remove','OnIt','remove','Typing','remove','OneSecond']);
 await track(env,{...msg,message_id:'om_another'},t+1,t+1,'webhook');
 expect(calls).toContain('请确认');
 expect(db.prepare("select count(*) n from progress where stage='waiting'").get()?.n).toBe(0);
 await setProgress(env,'om_another','done');
 await setProgress(env,'om_another','thinking');
 expect(calls.at(-1)).toBe('DONE');
 }finally{vi.unstubAllGlobals()}
});
import {encrypt as seal} from '../lib/runtime/crypto';
it('accepts authenticated bridge packets and rejects stale, foreign and altered data',async()=>{
 const label='FeishuDot:sealed:1',key=createHmac('sha256',env.FEISHU_APP_SECRET).update(label).digest('base64');
 async function request(body:unknown,time=Date.now(),bad=false){
  const encrypt=await seal(JSON.stringify({body,time}),key,label);
  const q=new Request('https://example.com/feishu/webhook',{method:'POST',body:JSON.stringify({encrypt:bad?encrypt.slice(0,-5)+'AAAAA':encrypt})});
  return (await webhook(q,env)).status;
 }
 expect(await request('check')).toBe(409);
 expect(await request(msg)).toBe(409);
 expect(await request({...msg,sender_id:'other'})).toBe(403);
 expect(await request(msg,0)).toBe(403);
 expect(await request(msg,Date.now(),true)).toBe(403);
});
