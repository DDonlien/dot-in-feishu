import {webhookSettings} from './webhook-settings';
import {webhook} from '../events/webhook';
import {handleMcp} from '../mcp/server';
import {receive} from '../events/delivery';
import {type Env,Failure,owner} from './config';
import {authorizeUser} from '../access';

async function connect(req:Request,env:Env){
 // Browser entry for an owner-initiated Feishu device request. No auth data in
 // the inbound URL and no user grant until Feishu confirms the bound open_id.
 const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'};
 const redirect=(location:string)=>new Response(null,{status:303,headers:{...headers,Location:location}});
 if(req.method!=='GET')return new Response(null,{status:405,headers});
 if(req.headers.get('purpose')==='prefetch'||req.headers.get('sec-purpose')?.includes('prefetch'))
  return new Response(null,{status:204,headers});
 if(!req.headers.get('oai-authenticated-user-id'))return redirect('/signin-with-chatgpt?return_to=%2Fconnect');
 try{owner(req,env)}catch{return new Response(null,{status:403,headers})}
 try{
  const result=await authorizeUser(env,'resume');
  if('verification_url' in result&&!result.user_code)return redirect(result.verification_url);
  if('connected' in result&&result.connected)return redirect('/setup');
  return Response.json({error:'use_private_dot_authorization'},{status:409,headers});
 }catch(e){
  return Response.json({error:e instanceof Failure?e.category:'authorization_service_unavailable'},{status:503,headers});
 }
}
export async function route(req:Request,env:Env,ctx?:Pick<ExecutionContext,'waitUntil'>):Promise<Response|null>{
 const path=new URL(req.url).pathname;
 if(path==='/setup/webhook')return webhookSettings(req,env).catch(()=>new Response(null,{status:400}));
 if(path==='/connect')return connect(req,env);
 if(path==='/health')return Response.json({service:'FeishuDot',status:'ok'});
 if(!['/mcp','/feishu/events','/feishu/webhook'].includes(path))return null;
 if(req.method!=='POST')return new Response(null,{status:405});
 try{if(path==='/feishu/webhook')return await webhook(req,env,ctx);return path==='/mcp'?await handleMcp(req,env):await receive(req,env,ctx)}
 catch{return new Response(null,{status:503})}
}
