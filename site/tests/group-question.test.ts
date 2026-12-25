import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash,createCipheriv,randomBytes} from 'node:crypto';
import {webhook} from '../lib/events/webhook';
import {ingest} from '../lib/events/delivery';
import {role,trackQuestion,questionSource} from '../lib/group-question';
import {reply,verifySource} from '../lib/feishu';
import {context,createTopic} from '../lib/topics';
import {getSource} from '../lib/resources';
import {run} from '../lib/capabilities/dispatch';
import {encrypt} from '../lib/runtime/crypto';
import {deliveryKey} from '../lib/events/dedup';
import type {Env} from '../lib/runtime/config';
let db:DatabaseSync,env:Env;
beforeEach(()=>{db=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+f,'utf8')); env={APP_ID:'guest-fixture',BOT_ID:'ou_botfixture',OWNER_USER_ID:'owner',FEISHU_APP_SECRET:'fixture',SENDER_ID:'ou_ownerfixture',SITES_IDENTITY_VERIFIED:'true',CALLBACK_ALLOWED_ORIGINS:'https://example.org',SUBSCRIPTION_ENCRYPTION_KEY:Buffer.alloc(32,9).toString('base64'),DB:{prepare(sql:string){return {bind(...args:any[]){return {first:()=>db.prepare(sql).get(...args),run:()=>db.prepare(sql).run(...args),all:()=>({results:db.prepare(sql).all(...args)})}}}}}} as unknown as Env});
afterEach(()=>{vi.unstubAllGlobals();db.close()});
const guest={message_id:'om_guestfixture',conversation_id:'oc_groupfixture',chat_type:'group' as const,sender_id:'ou_guestfixture',mentions_bot:true,message_type:'text',text:'进度如何？',parent_id:null,root_id:null};
const row={message_id:guest.message_id,chat_id:guest.conversation_id,msg_type:'text',body:{content:'{"text":"进度如何？"}'},sender:{id:guest.sender_id,sender_type:'user'}};
const ok=(data:unknown)=>Response.json({code:0,data});
it('classifies guest only when explicit group mention; owner remains unique task authority',()=>{
 expect(role(env,guest)).toBe('group_question');expect(role(env,{...guest,chat_type:'p2p'})).toBeUndefined();expect(role(env,{...guest,mentions_bot:false})).toBeUndefined();expect(role(env,{...guest,sender_id:env.BOT_ID})).toBeUndefined();expect(role(env,{...guest,message_type:'file'})).toBeUndefined();expect(role(env,{...guest,sender_id:env.SENDER_ID,chat_type:'p2p',mentions_bot:false})).toBe('owner');
});
it('guest event emits one role-tagged question and no task source, route, receipt, or consent',async()=>{
 const now=Date.now(),sub='guest-sub';const secret=await encrypt('whsec_'+Buffer.alloc(32,7).toString('base64'),env.SUBSCRIPTION_ENCRYPTION_KEY,sub);
 db.prepare("INSERT INTO subscriptions(id,owner,name,args,conversation,callback,secret,secret_hash,verified_at,created_at,expires_at,active) VALUES (?,?,?,?,?,?,?,?,?,?,?,1)").run(sub,'owner','feishu.message.created','{}','*','https://example.org/callback',secret,'test',now,now,now+360000);
 const events:any[]=[];vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{if(url==='https://example.org/callback'){events.push(JSON.parse(String(init.body)).data);return Response.json({})}throw Error('guest attempted Feishu API: '+url)});
 expect((await ingest(env,{...guest,request_role:'owner'},now,now,'webhook')).status).toBe(202);expect((await ingest(env,guest,now,now,'webhook')).status).toBe(202);
 expect((await ingest(env,{...guest,chat_type:'p2p'},now,now,'webhook')).status).toBe(403);expect((await ingest(env,{...guest,mentions_bot:false},now,now,'webhook')).status).toBe(403);
 expect(events).toHaveLength(1);expect(events[0].request_role).toBe('group_question');expect(events[0]).not.toHaveProperty('quoted_message');expect(db.prepare('select count(*) n from progress').get()).toMatchObject({n:0});expect(db.prepare('select count(*) n from dot_routes').get()).toMatchObject({n:0});expect(db.prepare('select key from event_dedup where key=?').get(deliveryKey(env,guest.message_id,'source'))).toBeUndefined();
});
it('guest question source binds exact group/sender, context filters shares, one text reply; no owner work authority',async()=>{
 const now=Date.now();await trackQuestion(env,guest,now);let cross=false,wrong=false;const calls:{path:string,body:any}[]=[];
 vi.stubGlobal('fetch',async(url:string,init:RequestInit={})=>{
  if(url.includes('tenant_access_token'))return Response.json({code:0,tenant_access_token:'fixture',expire:7200});
  const path=url.split('open-apis/')[1];calls.push({path,body:init.body?JSON.parse(String(init.body)):null});
  if(path==='im/v1/messages/'+guest.message_id)return ok({items:[{...row,chat_id:wrong?'oc_othergroup':row.chat_id}]});
  if(path.startsWith('im/v1/messages?'))return ok({items:[{...row,chat_id:cross?'oc_othergroup':row.chat_id},{...row,message_id:'om_filefixture',msg_type:'file',body:{content:'{"file_key":"secret-key"}'}}],has_more:false});
  if(path===`im/v1/messages/${guest.message_id}/reply`)return ok({message_id:'om_responsefixture',chat_id:guest.conversation_id});
  throw Error('unexpected route '+path);
 });
 await expect(verifySource(env,guest.message_id)).rejects.toThrow('not_received_or_expired');await expect(getSource(env,guest.message_id)).rejects.toThrow('not_received_or_expired');await expect(createTopic(env,guest.message_id,'new task','do it')).rejects.toThrow('not_received_or_expired');
 await expect(reply(env,guest.message_id,'Done','done')).rejects.toThrow('group_question_text_reply_only');await expect(reply(env,guest.message_id,'x',undefined,false,'om_foreign')).rejects.toThrow('group_question_text_reply_only');
 wrong=true;await expect(questionSource(env,guest.message_id)).rejects.toThrow('not_verified_group_question');wrong=false;
 cross=true;await expect(context(env,guest.message_id,'chat',3)).rejects.toThrow('context_wrong_source_chat');cross=false;
 const result=await context(env,guest.message_id,'auto',3);expect(result.conversation_id).toBe(guest.conversation_id);expect(result.messages[0].source_content).toContain('进度如何');expect(result.messages[1].source_content).toBeNull();
 await expect(reply(env,guest.message_id,'本群可见进度')).resolves.toMatchObject({message_id:'om_responsefixture',feedback:'group_question'});await expect(reply(env,guest.message_id,'repeat')).rejects.toThrow('question_already_answered_or_pending');expect(calls.filter(x=>x.path.endsWith('/reply'))).toHaveLength(1);expect(calls.filter(x=>x.path.includes('/reactions'))).toHaveLength(0);
});

it('accepts only real signed human group mentions and emits server-computed role',async()=>{
 Object.assign(env,{FEISHU_VERIFY_TOKEN:'fixture',FEISHU_ENCRYPT_KEY:'fixture-encryption'});
 const now=Date.now(),sub='signed-guest';const key=await encrypt('whsec_'+Buffer.alloc(32,5).toString('base64'),env.SUBSCRIPTION_ENCRYPTION_KEY,sub);
 db.prepare("INSERT INTO subscriptions(id,owner,name,args,conversation,callback,secret,secret_hash,verified_at,created_at,expires_at,active) VALUES (?,?,?,?,?,?,?,?,?,?,?,1)").run(sub,'owner','feishu.message.created','{}','*','https://example.org/callback',key,'test',now,now,now+360000);
 const events:any[]=[];vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{if(url==='https://example.org/callback'){events.push(JSON.parse(String(init.body)).data);return Response.json({})}throw Error('unexpected guest network access')});
 const input=(type:string,mentions:boolean,senderType='user',signed=true)=>{
  const value={header:{token:'fixture',app_id:env.APP_ID,event_type:'im.message.receive_v1'},event:{sender:{sender_type:senderType,sender_id:{open_id:guest.sender_id}},message:{message_id:guest.message_id,chat_id:guest.conversation_id,chat_type:type,content:JSON.stringify({text:'进度如何'}),message_type:'text',create_time:String(now),...(mentions?{mentions:[{id:{open_id:env.BOT_ID}}]}:{})}}};
  const iv=randomBytes(16),cipher=createCipheriv('aes-256-cbc',createHash('sha256').update(env.FEISHU_ENCRYPT_KEY).digest(),iv),body=JSON.stringify({encrypt:Buffer.concat([iv,cipher.update(JSON.stringify(value)),cipher.final()]).toString('base64')});const ts=String(Math.floor(Date.now()/1000)),nonce='fixture';
  return new Request('https://example.invalid/feishu/webhook',{method:'POST',body,headers:{'x-lark-request-timestamp':ts,'x-lark-request-nonce':nonce,'x-lark-signature':signed?createHash('sha256').update(ts+nonce+env.FEISHU_ENCRYPT_KEY+body).digest('hex'):'bad'}})
 };
 expect((await webhook(input('group',true,'user',false),env)).status).toBe(403);
 for(const q of [input('p2p',true),input('group',false),input('group',true,'app')])expect((await webhook(q,env)).status).toBe(200);
 expect(events).toHaveLength(0);expect((await webhook(input('group',true),env)).status).toBe(200);expect(events).toHaveLength(1);expect(events[0]).toMatchObject({request_role:'group_question',sender_id:guest.sender_id,conversation_id:guest.conversation_id});
});

it('cannot use a guest message to authorize advanced operation reads or approval preparation',async()=>{
 await trackQuestion(env,guest,Date.now());
 const fetch=vi.fn(async()=>{throw Error('guest must not query Feishu capability APIs')});vi.stubGlobal('fetch',fetch);
 const source={message_id:guest.message_id,conversation_id:guest.conversation_id};
 await expect(run(env,{...source,operation:'bitable.app.table.field.list',ids:{app_token:'base_fixture',table_id:'table_fixture'},query:{}},'read')).rejects.toThrow('not_received_or_expired');
 await expect(run(env,{...source,operation:'base.app.create',body:{name:'fixture'}},'prepare')).rejects.toThrow('not_received_or_expired');
 expect(fetch).not.toHaveBeenCalled();
});
