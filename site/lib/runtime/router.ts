import {webhook} from '../events/webhook';
import {handleMcp} from '../mcp/server';
import {receive} from '../events/delivery';
import type {Env} from './config';
export async function route(req:Request,env:Env,ctx?:Pick<ExecutionContext,'waitUntil'>):Promise<Response|null>{
 const path=new URL(req.url).pathname;
 if(path==='/health')return Response.json({service:'FeishuDot',status:'ok'});
 if(!['/mcp','/feishu/events','/feishu/webhook'].includes(path))return null;
 if(req.method!=='POST')return new Response(null,{status:405});
 try{if(path==='/feishu/webhook')return await webhook(req,env,ctx);return path==='/mcp'?await handleMcp(req,env):await receive(req,env,ctx)}
 catch{return new Response(null,{status:503})}
}
