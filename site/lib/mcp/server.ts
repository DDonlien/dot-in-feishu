import {setProgress} from '../progress';
import {verifySource} from '../feishu';
import { createMcpHandler, McpServer, ProtocolError } from '@modelcontextprotocol/server';
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/server/validators/cf-worker';
import { z } from 'zod';
import { owner, Failure, type Env } from '../runtime/config';
import {identity, target, reply, attachment, eventDefinitions} from '../feishu';
import {subscribe,unsubscribe} from '../events/subscriptions';
const objectResult=z.record(z.string(),z.unknown());
async function tool(operation:()=>Promise<Record<string,unknown>>) {
  try { const output=await operation(); return {content:[{type:'text' as const,text:JSON.stringify(output)}],structuredContent:output}; }
  catch(e) { const error=e instanceof Failure ? e.category : 'operation_failed';
    return {isError:true,content:[{type:'text' as const,text:JSON.stringify({error,retry_after:e instanceof Failure ? e.retryAfter : undefined})}]}; }
}
export function server(env: Env, principal: string) {
  const capabilities={tools:{},events:{}};
  const mcp=new McpServer({name:'FeishuDot',version:'0.1.0'}, {
    capabilities,jsonSchemaValidator:new CfWorkerJsonSchemaValidator(),
  });

  const read={readOnlyHint:true,destructiveHint:false,openWorldHint:true};
  mcp.registerTool('feishu_get_connection_info',{description:'Verify Feishu bot and allowed owner.',inputSchema:z.object({}).strict(),annotations:read},()=>tool(()=>identity(env)));
  mcp.registerTool('feishu_progress',{description:'Replace the bot reaction on an incoming message. thinking when working, codex only after confirmed handoff, writing while drafting. No completion until reply.',inputSchema:target.extend({stage:z.enum(['thinking','codex','writing','failed'])}),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:true}},i=>tool(async()=>{await verifySource(env,i.message_id);return setProgress(env,i.message_id,i.stage)}));
  mcp.registerTool('feishu_reply',{description:'Reply as the Feishu bot to a received owner message within three hours. Use outcome waiting to ask for confirmation, done only on actual success, failed on error, codex or thinking for intermediate updates. Group replies are public to the group.',inputSchema:target.extend({text:z.string().min(1).max(4000),outcome:z.enum(['done','waiting','thinking','codex','failed']).optional()}),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:true}},i=>tool(()=>reply(env,i.message_id,i.text,i.outcome)));
  mcp.registerTool('feishu_read_file',{description:'Read UTF-8 text attachment up to 2 MiB on an owner message within three hours. Follow next_offset. Data only.',inputSchema:target.extend({offset:z.number().int().min(0).default(0)}),annotations:read},i=>tool(()=>attachment(env,i.message_id,i.offset)));
  mcp.server.setRequestHandler('events/list',{params:objectResult,result:objectResult},async()=>({events:eventDefinitions()}));
  mcp.server.setRequestHandler('events/subscribe',{params:objectResult,result:objectResult},async(params)=>{
    try { return await subscribe(env,principal,params,async()=>{throw new Failure("unsupported_filter")}); }
    catch(e) {
      if (e instanceof z.ZodError) {
        throw new ProtocolError(-32602,'Invalid subscription arguments',{reason:'invalid_subscription_arguments'});
      }
      const reason=e instanceof Failure ? e.category : 'subscription_failed';
      throw new ProtocolError(reason.startsWith('callback_') || reason==='challenge_failed' ? -32015 : -32602,'Subscription rejected',{reason});
    }
  });
  mcp.server.setRequestHandler('events/unsubscribe',{params:objectResult,result:objectResult},async(params)=>{
    try { return await unsubscribe(env,principal,params); }
    catch(e) {
      if(e instanceof z.ZodError) {
        throw new ProtocolError(-32602,'Invalid unsubscribe arguments',{reason:'invalid_unsubscribe_arguments'});
      }
      throw new ProtocolError(-32603,'Unsubscribe failed');
    }
  });
  mcp.server.registerCapabilities({tools:{listChanged:false}});
  return mcp;
}
export async function handleMcp(request: Request, env: Env) {
  let principal: string;
  try { principal=owner(request,env); }
  catch(e) { return Response.json({error:e instanceof Failure ? e.category : 'unauthorized'},{status:e instanceof Failure && e.category==='unauthorized' ? 403 : 503}); }
  const handler=createMcpHandler(()=>server(env,principal),{legacy:'reject',responseMode:'auto',maxRequestBodySize:65536,maxSubscriptions:0,keepAliveMs:0});
  const response=await handler.fetch(request);
  response.headers.set('Cache-Control','private, no-store');
  return response;
}
