// A local workerd probe. All hostnames are replaced BEFORE starting the isolate.
// The binding accepts a synthetic token and one path only. No external calls.
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const site=fileURLToPath(new URL('../',import.meta.url));
const route='/open-apis/drive/v1/files/fixture/subscriptions/probe';
const bundle=await build({
 absWorkingDir:site,write:false,bundle:true,platform:'node',format:'esm',target:'es2022',
 stdin:{resolveDir:site,contents:[
 "import {readSubscription} from './lib/capabilities/subscription-read';",
 "import https from 'node:https';",
 "export default {async fetch(){",
 "const raw=await new Promise((resolve,reject)=>{",
 "const bytes=Buffer.from(JSON.stringify({file_type:'docx'}));",
 "const req=https.request({hostname:'fixture.invalid',port:443,path:'/open-apis/drive/v1/files/fixture/subscriptions/probe',method:'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer synthetic','Content-Length':bytes.length}},res=>{",
 "let data='';res.on('data',x=>data+=x.toString());res.on('end',()=>resolve(JSON.parse(data).code));});req.on('error',reject);req.end(bytes);});",
 "try{const out=await readSubscription('drive/v1/files/fixture/subscriptions/probe',{file_type:'docx'},'synthetic');",
 "return Response.json({raw,ok:out.data?.subscription_id==='probe'})}catch(e){return Response.json({raw,error:e.name,category:e.category??'transport_rejected'})}}}"
 ].join('\n')},
 plugins:[{name:'local-only',setup(b){b.onLoad({filter:/subscription-read\.ts$/},({path})=>{
  const input=readFileSync(path,'utf8');
  assert.ok(input.includes("hostname:'open.feishu.cn'"));
  return {loader:'ts',contents:input.replaceAll('open.feishu.cn','fixture.invalid')};
 })}}]
});
const script=bundle.outputFiles[0].text;
assert.ok(!script.includes('open.feishu.cn'));
let calls=0,bodySeen=false,intercepted=0,wire;
const server=createServer(async(req,res)=>{
 calls++;
 const parts=[];
 for await(const chunk of req)parts.push(chunk);
 bodySeen=req.method==='GET'&&req.url===route&&req.headers.authorization==='Bearer synthetic'&&Buffer.concat(parts).toString()==='{"file_type":"docx"}';
 res.setHeader('Content-Type','application/json');
 res.end(JSON.stringify({code:bodySeen?0:400,data:{subscription_id:'probe'}}));
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
let mf;
try{
 mf=new Miniflare({modules:true,script,host:'127.0.0.1',port:0,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],
  outboundService:async req=>{
   intercepted++;
   if(req.url!=='https://fixture.invalid'+route||req.method!=='GET')return new Response(null,{status:403});
   const bytes=Buffer.from(await req.arrayBuffer());
   wire={method:req.method,receivedBytes:bytes.length,authMatches:req.headers.get('authorization')==='Bearer synthetic'};
   const {request}=await import('node:http');
   return new Promise((resolve,reject)=>{
    const r=request({hostname:'127.0.0.1',port:server.address().port,path:route,method:req.method,
     headers:{'Content-Length':bytes.length,Authorization:req.headers.get('authorization')||''}},res=>{
     const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve(new Response(Buffer.concat(chunks),{status:res.statusCode})));
    });
    r.on('error',reject);r.end(bytes);
   });
  }});
 const result=await (await mf.dispatchFetch('http://fixture.invalid/probe')).json();
 console.log({result,calls,intercepted,bodySeen,wire});
 assert.deepEqual(wire,{method:'GET',receivedBytes:0,authMatches:true});
 assert.equal(result.raw,400,'If the pinned runtime now preserves GET bodies, review the guard');
 assert.equal(result.category,'get_body_runtime_unsupported');
 assert.equal(intercepted,1,'The guarded operation must not reach the network');
 assert.equal(calls,1);
 assert.equal(bodySeen,false);
}finally{
 await mf?.dispose();
 server.closeAllConnections();
 server.close();
}
