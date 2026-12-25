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

it('delivers one encrypted webhook and its owner follow-up only in the same group, preserving the actual quote',async()=>{
 const now=Date.now(),sub='test-sub';
 const secret=await seal('whsec_'+Buffer.alloc(32,7).toString('base64'),env.SUBSCRIPTION_ENCRYPTION_KEY,sub);
 env.CALLBACK_ALLOWED_ORIGINS='https://example.org';
 db.prepare("INSERT INTO subscriptions(id,owner,name,args,conversation,callback,secret,secret_hash,verified_at,created_at,expires_at,active) VALUES (?,?,?,?,?,?,?,?,?,?,?,1)")
  .run(sub,'owner','feishu.message.created','{}','*','https://example.org/callback',secret,'test',now,now,now+360000);
 const events:any[]=[],reactions:{id:string,body:unknown}[]=[];
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url==='https://example.org/callback'){events.push(JSON.parse(String(init.body)).data);return Response.json({})}
  if(url.includes('tenant_access_token'))return Response.json({code:0,tenant_access_token:'fake',expire:7200});
  if(url.includes('reactions')){reactions.push({id:url.split('/').at(-2)!,body:JSON.parse(String(init.body))});return Response.json({code:0,data:{reaction_id:'fixture'}})}
  if(url.endsWith('om_entry11'))return Response.json({code:0,data:{items:[{message_id:'om_entry11',chat_id:'oc_source',msg_type:'text',body:{content:'{"text":"https://foo.feishu.cn/base/BaseABC"}'}}]}});
  throw Error('unexpected');
 });
 const send=async(message_id:string,chat_id='oc_source',mention=false,sender='owner')=>{
  const value={header:{token:'test',app_id:'test',event_type:'im.message.receive_v1'},event:{
   sender:{sender_type:'user',sender_id:{open_id:sender}},message:{message_id,chat_id,chat_type:'group',content:'{"text":"这个"}',message_type:'text',create_time:String(now),
    ...(mention?{mentions:[{id:{open_id:'bot'}}]}:{parent_id:'om_entry11'})}}};
  const tasks:Promise<unknown>[]=[];
  const r=await webhook(event(value),env,{waitUntil(p){tasks.push(p)}});
  expect(r.status).toBe(200);
  await Promise.all(tasks);
 };
 try{
  await send('om_random1');await send('om_entry11','oc_source',true);await send('om_entry11','oc_source',true);
  await send('om_next111');await send('om_next112','oc_other');await send('om_next113','oc_source',false,'other');
  expect(events.map(x=>x.message_id)).toEqual(['om_entry11','om_next111']);
  expect(reactions).toEqual(['om_entry11','om_next111'].map(id=>({id,body:{reaction_type:{emoji_type:'CheckMark'}}})));
  expect(db.prepare('SELECT stage,reaction FROM progress ORDER BY received').all()).toEqual([{stage:'read',reaction:'fixture'},{stage:'read',reaction:'fixture'}]);
  expect(events[1].followup).toBe(true);
  expect(JSON.parse(events[1].quoted_message).assets[0].token).toBe('BaseABC');
  expect(db.prepare("SELECT total FROM dot_ingress WHERE kind='webhook'").get()).toMatchObject({total:3});
  env.FEISHU_DIRECT_ONLY='true';
  expect((await receive(req(msg),env)).status).toBe(403);
  expect((await webhook(event({type:'url_verification',token:'test',challenge:'ok'},false),env)).status).toBe(200);
 }finally{vi.unstubAllGlobals();env.FEISHU_DIRECT_ONLY='false'}
});

it('responds to verified plaintext challenge only and always returns JSON for malformed events',async()=>{
 const post=(body:unknown)=>webhook(new Request('https://example.org/feishu/webhook',{method:'POST',body:JSON.stringify(body)}),env);
 const c={type:'url_verification',challenge:'check',token:'test'};
 expect(await (await post(c)).json()).toEqual({challenge:'check'});
 for(const body of [{...c,token:'other'},{event:{message:msg},token:'test'},{}]){
  const rejected=await post(body);
  expect(rejected.status).toBe(403);
  expect(await rejected.json()).toMatchObject({code:403});
 }
});

import {authorizeUser} from '../lib/access';
it('keeps an approved OAuth challenge intact when the owner sends done, so explicit finish reports the actual rejection',async()=>{
 vi.useFakeTimers({toFake:['Date']});
 let exchanges=0;
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return Response.json({code:0,tenant_access_token:'fake',expire:7200});
  if(url.includes('/application/v6/'))return Response.json({code:0,data:{app:{scopes:[{scope:'vc:note:read',token_types:['user']}]}}});
  if(url.includes('/device_authorization'))return Response.json({device_code:'fixture-code',verification_uri_complete:'https://accounts.feishu.cn/device',interval:5,expires_in:600});
  if(url.includes('/oauth/v3/token')){exchanges++;return Response.json({access_token:'fixture',expires_in:7200,scope:'vc:note:read unapproved:scope'});}
  if(url.includes('/authen/v1/user_info'))return Response.json({code:0,data:{open_id:'owner'}});
  if(url.includes('reactions'))return Response.json({code:0,data:{reaction_id:'fixture'}});
  if(url==='https://example.org/callback')return Response.json({});
  throw Error('unexpected test call');
 });
 try{
  env.FEISHU_DIRECT_ONLY='false';
  expect(await authorizeUser(env,'start',['vc:note:read'])).toMatchObject({requested:1});
  vi.setSystemTime(Date.now()+6000);
  const jobs:Promise<unknown>[]=[];
  const r=await receive(req({...msg,message_id:'om_oauth_done',text:'done'}),env,{waitUntil(p){jobs.push(p)}});
  expect(r.status).toBe(202);
  await Promise.all(jobs);
  expect(exchanges).toBe(0);
  expect(await authorizeUser(env,'status')).toMatchObject({connected:false,pending:true});
  await expect(authorizeUser(env,'finish')).rejects.toMatchObject({category:'unrequested_oauth_grant'});
  expect(exchanges).toBe(1);
  expect(await authorizeUser(env,'status')).toMatchObject({connected:false,pending:false});
 }finally{vi.unstubAllGlobals();vi.useRealTimers();}
});
