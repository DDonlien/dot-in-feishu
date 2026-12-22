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
 const stamp=request.headers.get('x-feishu-time')??'';
 const deny=()=>new Response(null,{status:403});
 if(!env.FEISHU_APP_SECRET||!env.OWNER_USER_ID||!env.SENDER_ID||!/^\d{13}$/.test(stamp)||Math.abs(Date.now()-Number(stamp))>90000)return deny();
 const body=await boundedText(request,128000);
 const signature=createHmac('sha256',env.FEISHU_APP_SECRET).update('FeishuDot:v1:'+stamp+':'+body).digest('hex');
 if(!equal(signature,request.headers.get('x-feishu-signature')??''))return deny();
 if(body==='check')return Response.json({active:await count(env)});
 const parsed=payload.safeParse(JSON.parse(body));
 if(!parsed.success||parsed.data.sender_id!==env.SENDER_ID||(parsed.data.chat_type==='group'&&!parsed.data.mentions_bot))return deny();
 return ingest(env,parsed.data,Date.now(),Date.now(),'mac',ctx);
}
export async function ingest(env:Env,data:z.infer<typeof payload>,now:number,created:number,transport:string,ctx?:Pick<ExecutionContext,'waitUntil'>){
 const id=data.message_id;
 await cleanup(env,now);
 const rows=await env.DB.prepare("SELECT * FROM subscriptions WHERE active=1 AND expires_at>? AND name=? AND owner=? AND conversation='*'").bind(now,name,env.OWNER_USER_ID).all<Subscription>();
 if(!rows.results.length)return new Response(null,{status:409});
 const src=await claimDelivery(env,id,'source',now);
 if(src)await finishDelivery(env,src,'delivered',Date.now());
 const tracking=track(env,data,now,created,transport).catch(()=>null);
 const eventId=deliveryKey(env,id,'event');
 const json=JSON.stringify({eventId,name,timestamp:new Date(now).toISOString(),data,cursor:null});
 const send=async()=>{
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
    if(ok)await timing(env,id,'delivered');else await setProgress(env,id,'failed').catch(()=>null)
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
