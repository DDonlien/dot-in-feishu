import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {createHmac,createDecipheriv} from 'node:crypto';
import relay from '../relay/api/event.js';
import worker from '../relay/worker/index.mjs';
import {createRelay} from '../relay/worker/server.mjs';
import {once} from 'node:events';
const clientFetch=globalThis.fetch;
const require=createRequire(import.meta.url);
const {match}=require('../bridge/pair.cjs');
const appId='cli_fixture',sender='ou_fixture',bot='ou_testbot',endpoint='https://relay.example/api/event';
const e={app_id:appId,sender:{sender_type:'user',sender_id:{open_id:sender}},message:{chat_type:'p2p',message_type:'text',content:'{"text":"PAIR-demo"}'}};
assert.equal(match(e,appId,'PAIR-demo'),sender);
assert.equal(match(e,appId,'wrong'),undefined);
assert.equal(match(e,'cli_other','PAIR-demo'),undefined);
assert.equal(match({...e,message:{...e.message,chat_type:'group'}},appId,'PAIR-demo'),undefined);
console.log('Pairing filters OK');
const dir=mkdtempSync(join(tmpdir(),'feishudot-'));
try{
 for(const name of ['tools','feishu'])mkdirSync(join(dir,name));
 for(const name of ['tools/setup.mjs','feishu/scopes.json'])copyFileSync(new URL('../'+name,import.meta.url),join(dir,name));
 writeFileSync(join(dir,'mock-setup.cjs'),`const scopes=require('./feishu/scopes.json').scopes;
 if(process.argv.includes('cli_limited'))scopes.tenant=[];
 global.fetch=async(url,init)=>{
  const p=new URL(url);
  if(p.origin!=='https://open.feishu.cn')throw Error('bad endpoint');
  if(p.pathname.endsWith('/internal')&&JSON.parse(init.body).app_secret==='fixture-password')return Response.json({code:0,tenant_access_token:'fixture-grant'});
  if(init.headers.Authorization!=='Bearer fixture-grant')throw Error('lost auth');
  if(p.pathname.endsWith('/bot/v3/info'))return Response.json({code:0,bot:{open_id:'ou_botonly'}});
  if(!p.pathname.endsWith('/applications/'+process.argv[3])||p.searchParams.get('user_id_type')!=='open_id')throw Error('wrong app');
  return Response.json({code:0,data:{app:{owner:{owner_id:'ou_boundowner'},scopes:Object.entries(scopes).flatMap(([k,list])=>list.map(scope=>({scope,token_types:[k]})))}}});
 };`);
 for(const f of ['bridge.cjs','test.cjs'])copyFileSync(new URL('../bridge/'+f,import.meta.url),join(dir,f));
 writeFileSync(join(dir,'config.json'),JSON.stringify({appId,sender,bot,endpoint}));
 const run=(args,input)=>{const r=spawnSync(process.execPath,args,{cwd:dir,input,encoding:'utf8',env:{SystemRoot:process.env.SystemRoot,Path:process.env.Path}});assert.equal(r.status,0,r.stderr);return r.stdout};
 const derive=['-r','./mock-setup.cjs','tools/setup.mjs','--app'];
 assert.throws(()=>run([...derive,'cli_limited','--derive'],'fixture-password'),/Required scopes missing/);
 assert(!existsSync(join(dir,'site-values.local.json')));
 const setup=run([...derive,'cli_fixture','--derive'],'fixture-password');
 assert.throws(()=>run([...derive,'cli_fixture','--derive'],'fixture-password'),/already exists/);
 const settings=readFileSync(join(dir,'site-values.local.json'),'utf8');
 assert.equal(JSON.parse(settings).SENDER_ID,'ou_boundowner');
 assert.equal(JSON.parse(settings).BOT_ID,'ou_botonly');
 assert(!/fixture-password|fixture-grant/.test(settings+setup));
 console.log('Owner binding and grant inventory OK');
 writeFileSync(join(dir,'mock-health.cjs'),`global.fetch=async(url,init)=>{
   const u=new URL(url);
   if(init.redirect!=='manual')throw Error('Unexpected redirect policy');
   if(u.href==='https://site.example/health'&&!init.method)return Response.json({service:'FeishuDot',status:'ok'});
   if(init.method!=='POST'||init.body!=='{}')throw Error('Unexpected request');
   if(u.href==='https://site.example/mcp')return new Response(null,{status:401});
   if(['https://site.example/feishu/webhook','https://relay.example/api/event'].includes(u.href))return Response.json({code:403},{status:403});
   throw Error('Unexpected endpoint');
 };`);
 const probe=['-r','./mock-health.cjs','tools/setup.mjs','--site'];
 assert.match(run([...probe,'https://site.example','--relay',endpoint]),/Encrypted webhook fallback/);
 assert.throws(()=>run([...probe,'https://site.example','--relay',endpoint+'?target=bad']),/HTTPS forwarding/);
 assert.throws(()=>run([...probe,'https://site.example/setup']),/HTTPS root only/);
 console.log('Anonymous Site and relay probes OK (mock)');
 console.log(run(['test.cjs']).trim());
 writeFileSync(join(dir,'mock.cjs'),`global.fetch=async(url,init)=>{if(url!=='https://relay.example/api/event')throw Error();console.log(init.body);return Response.json({code:0})}`);
 const raw=run(['-r','./mock.cjs','bridge.cjs','--check'],'dummy-only').split('\n')[0];
 assert(!raw.includes('dummy-only')&&!raw.includes('check'));
 process.env.FEISHUDOT_SITE='https://kit.example.chatgpt.site';
 let calls=0;
 globalThis.fetch=async(url,init)=>{
  assert.equal(url,process.env.FEISHUDOT_SITE+'/feishu/webhook');assert.equal(new TextDecoder().decode(init.body),raw);
  assert(!init.headers.has('authorization'));assert(!init.headers.has('cookie'));
  const [version,iv,data]=JSON.parse(new TextDecoder().decode(init.body)).encrypt.split('.');
  assert.equal(version,'v1');
  const label='FeishuDot:sealed:1',key=createHmac('sha256','dummy-only').update(label).digest();
  const b=Buffer.from(data,'base64'),c=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'base64'));
  c.setAAD(Buffer.from(label));c.setAuthTag(b.subarray(-16));
  const p=JSON.parse(Buffer.concat([c.update(b.subarray(0,-16)),c.final()]).toString());
  assert.equal(p.body,'check');calls++;return Response.json({code:0});
 };
 const post=body=>relay(new Request(endpoint,{method:'POST',headers:{authorization:'test',cookie:'test'},body}));
 assert.equal((await post('{}')).status,403);
 assert.equal((await post(raw)).status,200);
 process.env.FEISHUDOT_SITE='https://blocked.example';
 assert.equal((await post(raw)).status,503);
 assert.equal(calls,1);
 process.env.FEISHUDOT_SITE='https://kit.example.chatgpt.site';
 const encrypted='{"encrypt": "testEncryptedEvent=="}';
 globalThis.fetch=async(url,init)=>{
  assert.equal(url,process.env.FEISHUDOT_SITE+'/feishu/webhook');
  assert.equal(new TextDecoder().decode(init.body),encrypted);
  assert.equal(init.headers.get('x-lark-request-timestamp'),'123');
  assert.equal(init.headers.get('x-lark-request-nonce'),'n');
  assert.equal(init.headers.get('x-lark-signature'),'sig');
  assert(!init.headers.has('authorization')&&!init.headers.has('cookie'));
  return Response.json({challenge:'ok'});
 };
 const signed=()=>new Request(endpoint,{method:'POST',headers:{'x-lark-request-timestamp':'123','x-lark-request-nonce':'n','x-lark-signature':'sig',authorization:'test',cookie:'test'},body:encrypted});
 for (const send of [relay, req=>worker.fetch(req,process.env)]) {
  assert.deepEqual(await (await send(signed())).json(),{challenge:'ok'});
  assert.equal((await send(new Request(endpoint+'/other',{method:'POST',body:encrypted}))).status,403);
 }
 const server=createRelay(process.env.FEISHUDOT_SITE);
 try {
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const local='http://127.0.0.1:'+server.address().port+'/api/event';
  const httpResponse=await clientFetch(local,{method:'POST',headers:signed().headers,body:encrypted});
  assert.deepEqual(await httpResponse.json(),{challenge:'ok'});
  assert.equal((await clientFetch(local)).status,403);
  assert.equal((await clientFetch(local+'/extra',{method:'POST',body:encrypted})).status,403);
  console.log('Loopback HTTP relay and signature headers OK');
 } finally {
  server.close(); server.closeAllConnections();
 }
 globalThis.fetch=async()=>Response.redirect('https://example.org/');
 assert.equal((await post(encrypted)).status,502);
 assert.equal((await post(JSON.stringify({encrypt:'a'.repeat(300000)}))).status,403);
 globalThis.fetch=async()=>Response.json({code:0,untrusted:'ignore'});
 assert.deepEqual(await (await post(encrypted)).json(),{code:0});
 assert.equal((await post('bad input')).status,403);
 assert.equal((await post('{"type":"url_verification","challenge":"plain"}')).status,403);
 console.log('Encrypted webhook, sealed bridge and fixed-destination relay OK');
 const directSite='https://fixture.owner.chatgpt.site/feishu/webhook';
 writeFileSync(join(dir,'config.json'),JSON.stringify({appId,sender,bot,endpoint:directSite}));
 writeFileSync(join(dir,'mock.cjs'),`let n=0;global.fetch=async(url,init)=>{if(url!=='${directSite}'||init.redirect!=='error')throw Error();if(!n++)throw new TypeError('test transport failure');return Response.json({code:0})}`);
 assert.match(run(['-r','./mock.cjs','bridge.cjs','--check'],'dummy-only'),/subscription_active/);
 console.log('Direct Site and transient transport retry OK');
 if(process.platform!=='win32'){
  mkdirSync(join(dir,'instances'),{mode:0o700});
  const setup=(id,appId,endpoint)=>{
   const at=join(dir,'instances',id);
   mkdirSync(at,{recursive:true,mode:0o700});
   writeFileSync(join(at,'config.json'),JSON.stringify({appId,sender,bot,endpoint}),{mode:0o600});
   writeFileSync(join(at,'secret'),'fixture-'+id,{mode:0o600});
  };
  copyFileSync(new URL('../bridge/compose-users.cjs',import.meta.url),join(dir,'compose-users.cjs'));
  setup('one','cli_one',directSite);
  setup('two','cli_two','https://other.owner.chatgpt.site/feishu/webhook');
  const plan=JSON.parse(run(['compose-users.cjs']));
  assert.equal(Object.keys(plan.services).length,2);
  for(const id of ['one','two']){
   const name='dot-'+id,svc=plan.services[name];
   assert.deepEqual(svc.networks,[name]);
   assert.deepEqual(svc.secrets,[{source:name,target:'feishu'}]);
   assert.equal(plan.secrets[name].file,'./instances/'+id+'/secret');
   assert.deepEqual(svc.volumes.filter(x=>x.includes('instances')),['./instances/'+id+'/config.json:/app/config.json:ro']);
   assert(!svc.ports && svc.read_only && !JSON.stringify(plan).includes('fixture-'+id));
  }
  for(const [app,url] of [['cli_one','https://other.owner.chatgpt.site/feishu/webhook'],['cli_two',directSite],['cli_two','https://wrong.example/feishu/webhook']]){
   setup('two',app,url);
   assert.notEqual(spawnSync(process.execPath,['compose-users.cjs'],{cwd:dir}).status,0);
  }
  console.log('Isolated Compose services and duplicate binding rejection OK');
 }else console.log('POSIX Compose generator checks require Linux/macOS or WSL Linux filesystem');

}finally{rmSync(dir,{recursive:true,force:true})}
