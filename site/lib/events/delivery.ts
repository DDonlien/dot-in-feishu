import {settleConsent} from '../access';
import {follows,remember,receipt} from '../routing';
import {role,trackQuestion,groupText} from '../group-question';
import {quotedContext} from '../references';
import {track,timing,setProgress} from '../progress';
import type {z} from 'zod';
import {createHmac} from 'node:crypto';
import {type Env,boundedText} from '../runtime/config';
import {equal,decrypt} from '../runtime/crypto';
import {cleanup,type Subscription} from '../storage';
import {payload,name} from '../feishu';
import {CallbackClient} from './callback';
import {claimDelivery, finishDelivery, deliveryKey} from './dedup';

export async function receive(request:Request,env:Env,ctx?:Pick<ExecutionContext,'waitUntil'>){
 if(env.FEISHU_DIRECT_ONLY==='true')return new Response(null,{status:403});
 const stamp=request.headers.get('x-feishu-time')??'';
 const deny=()=>new Response(null,{status:403});
 if(!env.FEISHU_APP_SECRET||!env.OWNER_USER_ID||!env.SENDER_ID||!/^\d{13}$/.test(stamp)||Math.abs(Date.now()-Number(stamp))>90000)return deny();
 const body=await boundedText(request,128000);
 const signature=createHmac('sha256',env.FEISHU_APP_SECRET).update('FeishuDot:v1:'+stamp+':'+body).digest('hex');
 if(!equal(signature,request.headers.get('x-feishu-signature')??''))return deny();
 if(body==='check')return Response.json({active:await count(env)});
 const parsed=payload.safeParse(JSON.parse(body));
 if(!parsed.success||!role(env,parsed.data))return deny();
 return ingest(env,parsed.data,Date.now(),Date.now(),'mac',ctx);
}
export async function ingest(env:Env,data:z.infer<typeof payload>,now:number,created:number,transport:string,ctx?:Pick<ExecutionContext,'waitUntil'>){
 const id=data.message_id;
 const request_role=role(env,data);
 if(!request_role)return new Response(null,{status:403});
 const question=request_role==='group_question';
 const follow=!question&&data.chat_type==='group'&&!data.mentions_bot;
 if(follow&&!await follows(env,data))return new Response(null,{status:403});
 if(transport==='mac'||transport==='bridge'||transport==='webhook')await receipt(env,transport);
 if(!question&&data.chat_type==='group')await remember(env,data.conversation_id,id,data.thread_id);
 await env.DB.prepare('DELETE FROM dot_routes WHERE expires_at<?').bind(now).run();
 await cleanup(env,now);
 const rows=await env.DB.prepare("SELECT * FROM subscriptions WHERE active=1 AND expires_at>? AND name=? AND owner=? AND conversation='*'").bind(now,name,env.OWNER_USER_ID).all<Subscription>();
 if(!rows.results.length)return new Response(null,{status:409});
 if(question)await trackQuestion(env,data,now);
 else{const src=await claimDelivery(env,id,'source',now);if(src)await finishDelivery(env,src,'delivered',Date.now());}
 const tracking=question?Promise.resolve():track(env,data,now,created,transport).catch(()=>null);
 // New owner interactions finish the most recent user-approved challenge.
 // A pending, declined or expired consent must never block normal bot delivery.
 if(!question&&ctx)ctx.waitUntil(settleConsent(env).catch(()=>undefined));
 const eventId=deliveryKey(env,id,'event');

 const send=async()=>{
  // Enrich after acknowledgement. A missing card or a slow document API must not lose a request.
  const quoted=question?undefined:await quotedContext(env,data.conversation_id,data.parent_id||data.root_id);
  const envelope={...data,request_role};
  if(question){delete envelope.source_content; if(data.message_type==='post')envelope.text=JSON.parse(groupText({msg_type:'post',body:{content:data.source_content}})??'{"text":""}').text;}
  delete envelope.quoted_message;
  delete envelope.followup;
  const json=JSON.stringify({eventId,name,timestamp:new Date(now).toISOString(),data:{...envelope,
   ...(follow?{followup:true}:{}),...(quoted?{quoted_message:JSON.stringify(quoted)}:{})},cursor:null});
  for(const row of rows.results){
   const claim=await claimDelivery(env,id,row.id,Date.now());
   if(!claim)continue;
   let ok=false;
   try{
    const secret=await decrypt(row.secret!,env.SUBSCRIPTION_ENCRYPTION_KEY,row.id);
    const client=new CallbackClient(env.CALLBACK_ALLOWED_ORIGINS);
    for(let i=0;i<3;i++){
     try{
      const res=await client.post(row.callback,secret,row.id,eventId,json,Date.now(),now+18000);
      ok=res.ok;
      await res.body?.cancel();
      if(ok||(res.status<500&&res.status!==429))break;
     }catch{if(ok)break}
     await new Promise(r=>setTimeout(r,400*(i+1)));
    }
   }finally{await finishDelivery(env,claim,ok?'delivered':'failed',Date.now());
    if(!question){if(ok)await timing(env,id,'delivered');else await setProgress(env,id,'failed').catch(()=>null)}
   }
  }
  await tracking;
 };
 if(ctx)ctx.waitUntil(send());else await send();
 return new Response(null,{status:202});
}
export async function count(env:Env){
 return (await env.DB.prepare("SELECT count(*) AS n FROM subscriptions WHERE owner=? AND name=? AND active=1 AND expires_at>?").bind(env.OWNER_USER_ID,name,Date.now()).first<{n:number}>())?.n??0;
}
