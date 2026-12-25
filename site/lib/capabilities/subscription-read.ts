import {subscriptionReadAvailable} from './get-body-runtime';
import https from 'node:https';
import {Buffer} from 'node:buffer';
import {Failure} from '../runtime/config';
import {decodeApi} from '../feishu';

// The documented GET requires a JSON body. Standard fetch rejects it. Do not
// move it into an undocumented query parameter or retry under another identity.
export async function readSubscription(path:string,body:Record<string,unknown>|undefined,token:string){
 if(!/^drive\/v1\/files\/[A-Za-z0-9_@.+-]+\/subscriptions\/[A-Za-z0-9_@.+-]+$/.test(path)||
   path.includes('..')||!body||Object.keys(body).length!==1||!['doc','docx','wiki'].includes(String(body.file_type)))
  throw new Failure('invalid_subscription_target');
 if(!subscriptionReadAvailable())throw new Failure('get_body_runtime_unsupported');
 const bytes=Buffer.from(JSON.stringify(body));
 const response=await new Promise<Response>((resolve,reject)=>{
  const fail=()=>reject(new Failure('get_body_transport_unavailable'));
  const req=https.request({hostname:'open.feishu.cn',port:443,path:'/open-apis/'+path,method:'GET',
   signal:AbortSignal.timeout(9000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Content-Length':bytes.length}},
   res=>{
    const chunks:Buffer[]=[];let n=0;
    res.on('data',(chunk:Buffer)=>{
     n+=chunk.length;
     if(n>300000){res.destroy();fail();return}
     chunks.push(chunk);
    });
    res.on('aborted',fail);res.on('error',fail);
    res.on('end',()=>{
     if(!res.statusCode||res.statusCode>=300&&res.statusCode<400||!n)return fail();
     try{resolve(new Response(new Uint8Array(Buffer.concat(chunks)),{status:res.statusCode}))}catch{fail()}
    });
   });
  req.on('error',fail);
  req.end(bytes);
 });
 return decodeApi(response);
}
