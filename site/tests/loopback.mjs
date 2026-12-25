// TLS test endpoints are ephemeral and bound exclusively to the IPv4 loopback.
import {createRequire} from 'node:module';
import path from 'node:path';
const fixtureRequire=createRequire(path.resolve(import.meta.dirname,'../../bridge/bridge.cjs'));
const {WSClient,EventDispatcher}=fixtureRequire('@larksuiteoapi/node-sdk');
const {WebSocketServer}=fixtureRequire('ws');
const {parse}=fixtureRequire('protobufjs');
const {observationDispatcher}=fixtureRequire('./observations.cjs');
const {sealPacket}=fixtureRequire('./bridge.cjs');
import https from 'node:https';
import {once} from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
// Field numbers and wire types from SDK 1.78.0 pbbp2.Frame/Header.
// Decode on the test endpoint independently of the client's own decoder.
const Frame=parse([
 'syntax = "proto2";',
 'message Header { required string key = 1; required string value = 2; }',
 'message Frame { required uint64 seq = 1; required uint64 log = 2;',
 ' required int32 service = 3; required int32 method = 4;',
 ' repeated Header headers = 5; optional bytes payload = 8; }'
].join('\n')).root.lookupType('Frame');

function keypair(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bridge-test-'));
 try{
  const key=path.join(dir,'local.key'),cert=path.join(dir,'local.crt'),config=path.join(dir,'fixture.cnf');
  fs.writeFileSync(config,'[req]\ndistinguished_name=subject\nx509_extensions=ext\n[subject]\n[ext]\nsubjectAltName=IP:127.0.0.1\n');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=loopback.invalid',
   '-config',config,'-keyout',key,'-out',cert],{stdio:'ignore'});
  return {key:fs.readFileSync(key),cert:fs.readFileSync(cert)};
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
async function loopback(handle){
 const tls=keypair(),host='127.0.0.1';
 const native=https.request.bind(https);
 const agent=new https.Agent({ca:tls.cert,rejectUnauthorized:true,keepAlive:false});
 const original=agent.createConnection.bind(agent);
 agent.createConnection=(opts,cb)=>{
  if(opts.host!==host)throw Error('non-local');
  return original(opts,cb);
 };
 const server=https.createServer(tls,async(req,res)=>{
  try{
   assert.equal(req.socket.remoteAddress,host);
   const chunks=[];
   for await(const chunk of req)chunks.push(chunk);
   const reply=await handle(req.url,req.method,req.headers,Buffer.concat(chunks));
   res.writeHead(reply.status, Object.fromEntries(reply.headers));
   res.end(Buffer.from(await reply.arrayBuffer()));
  }catch{res.writeHead(500);res.end()}
 });
 const wss=new WebSocketServer({server,path:'/socket',maxPayload:128000});
 server.listen(0,host);await once(server,'listening');
 const port=server.address().port;
 const dial=(opts,cb)=>native({...opts,hostname:host,port,agent,timeout:3000},cb);
 const send=(route,body,headers={})=>new Promise((resolve,reject)=>{
  assert.ok(['/api/event','/feishu/webhook'].includes(route));
  const req=dial({path:route,method:'POST',headers:{...headers,'Content-Type':'application/json'}},res=>{
   const chunks=[];res.on('data',c=>chunks.push(c));
   res.on('end',()=>resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:res.headers})));
  });
  req.on('error',reject);req.on('timeout',()=>req.destroy());req.end(body);
 });
 const clients=[];
 async function start(cfg,secret){
  const quiet=()=>{},logger={trace:quiet,info:quiet,warn:quiet,error:quiet,debug:quiet,fatal:quiet};
  const {promise,resolve,reject}=Promise.withResolvers();
  const ready=once(wss,'connection',{signal:AbortSignal.timeout(5000)});
  const client=new WSClient({appId:cfg.appId,appSecret:secret,agent,logger,autoReconnect:false,
   onReady:resolve,onError:()=>reject(Error('local WSS failed')),handshakeTimeoutMs:3000,
   domain:'https://fixture.invalid',
   httpInstance:{request:async()=>({code:0,data:{URL:'wss://127.0.0.1:'+port+'/socket?service_id=1&device_id=synthetic',
    ClientConfig:{PingInterval:60,ReconnectCount:0,ReconnectInterval:1,ReconnectNonce:0}}})}});
  clients.push(client);
  const packets=[];
  const dispatcher=observationDispatcher(new EventDispatcher({logger}),cfg,async body=>{
   const wire=JSON.stringify({encrypt:sealPacket(secret,body)});
   packets.push(wire);
   const reply=await send('/api/event',wire);
   return reply.ok&&(await reply.json()).code===0?202:reply.status;
  });
  await client.start({eventDispatcher:dispatcher});
  const [[peer]]=await Promise.all([ready,promise]);
  assert.equal(peer._socket.encrypted,true);
  assert.equal(client.wsConfig.getWSInstance()._socket.authorized,true);
  let seq=0;
  async function transmit(event){
   const payload=Buffer.from(JSON.stringify(event));
   const current=++seq;
   return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{peer.off('message',receive);reject(Error('missing local WSS ACK'))},4000);
    function receive(buffer){
     const msg=Frame.decode(buffer);
     if(msg.method!==1||Number(msg.seq)!==current)return;
     clearTimeout(timer);peer.off('message',receive);
     resolve(JSON.parse(Buffer.from(msg.payload).toString()));
    }
    peer.on('message',receive);
    for(const part of [0,1]){
     const headers=Object.entries({type:'event',message_id:'wire'+current,sum:'2',seq:String(part),trace_id:'synthetic'})
      .map(([key,value])=>({key,value}));
     peer.send(Frame.encode({seq:current,log:1,method:1,service:1,headers,payload:part?payload.subarray(19):payload.subarray(0,19)}).finish());
    }
   });
  }
  return {transmit,packets};
 }
 return {send,dial,start,async close(){
  for(const c of clients)c.close({force:true});
  for(const peer of wss.clients)peer.terminate();
  wss.close();agent.destroy();server.closeAllConnections();
  await new Promise(done=>server.close(done));
 }};
}
export {loopback};
