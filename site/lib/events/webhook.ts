import {observe,observeBridge} from '../capabilities/observations';
import {eventKeys} from '../runtime/webhook-settings';
import {createHmac,createHash,createDecipheriv} from 'node:crypto';
import {decrypt,equal} from '../runtime/crypto';
import {type Env,boundedText} from '../runtime/config';
import {payload} from '../feishu';
import {role} from '../group-question';
import {receipt} from '../routing';
import {count,ingest} from './delivery';

export async function webhook(req:Request,env:Env,ctx?:Pick<ExecutionContext,'waitUntil'>){
 const reject=()=>Response.json({code:403,msg:'request rejected'},{status:403});
 const note=(kind:Parameters<typeof receipt>[1])=>{
   const task=receipt(env,kind).catch(()=>console.error('ingress_metric_unavailable'));
   if(ctx)ctx.waitUntil(task);
 };
 const now=Date.now();
 try{
  const raw=await boundedText(req,300000);
  const input=JSON.parse(raw);
  const encrypt=input?.encrypt;
  if(typeof encrypt==='string'&&encrypt.startsWith('v1.')){
   if(env.FEISHU_DIRECT_ONLY==='true')return reject();
   if(!env.FEISHU_APP_SECRET||!env.OWNER_USER_ID||!env.SENDER_ID)return reject();
   const k=createHmac('sha256',env.FEISHU_APP_SECRET).update('FeishuDot:sealed:1').digest('base64');
   const packet=JSON.parse(await decrypt(encrypt,k,'FeishuDot:sealed:1'));
   if(!Number.isSafeInteger(packet.time)||Math.abs(now-packet.time)>90000)return reject();
   const ok=()=>Response.json({code:0});
   if(packet.body==='check')return await count(env)>0?ok():new Response(null,{status:409});
   if(packet.body?.kind==='observation.v1'){
    if(!await observeBridge(env,packet.body,now))return reject();
    return ok();
   }
   const parsed=payload.safeParse(packet.body);
   if(!parsed.success||!role(env,parsed.data))return reject();
   const res=await ingest(env,parsed.data,now,now,'bridge',ctx);
   return res.ok?ok():res;
  }
  if(typeof encrypt!=='string'&&input?.type!=='url_verification')return reject();
  const keys=await eventKeys(env);
  if(!keys)return reject();
  const {key,token}=keys;
  const ts=req.headers.get('x-lark-request-timestamp'),nonce=req.headers.get('x-lark-request-nonce'),signature=req.headers.get('x-lark-signature');
  const signed=!!(ts&&nonce&&signature&&/^\d{10}$/.test(ts)&&Math.abs(Number(ts)*1000-now)<300000&&equal(createHash('sha256').update(ts+nonce+key+raw).digest('hex'),signature));
  // Some installations validate the URL before enabling event encryption.
  // A valid verification token can answer a challenge, never admit a plaintext message.
  if(input?.type==='url_verification'&&typeof input.challenge==='string'&&typeof input.token==='string'&&equal(input.token,token)){
   note('challenge');
   return Response.json({challenge:input.challenge});
  }
  if(typeof encrypt!=='string')return reject();
  const bytes=Buffer.from(encrypt,'base64');
  const decipher=createDecipheriv('aes-256-cbc',createHash('sha256').update(key).digest(),bytes.subarray(0,16));
  const data=JSON.parse(Buffer.concat([decipher.update(bytes.subarray(16)),decipher.final()]).toString());
  if(data.type==='url_verification'){
   if(typeof data.challenge!=='string'||typeof data.token!=='string'||!equal(data.token,token)){note('invalid_challenge');return reject()}
   note('challenge');
   return Response.json({challenge:data.challenge});
  }
  const h=data.header;
  if(!signed||!h||typeof h.token!=='string'||!equal(h.token,token)||h.app_id!==env.APP_ID){note('invalid_signature');return reject()}
  note('signed_event');
  const ack=()=>Response.json({code:0});
  if(h.event_type!=='im.message.receive_v1'){await observe(env,h,data.event,now);return ack()}
  const {message:m,sender}=data.event;
  const actor=sender?.sender_id?.open_id;
  if(!m||typeof m!=='object'||sender?.sender_type!=='user'||typeof actor!=='string'||!actor)return ack();
  const mentions_bot=!!m.mentions?.some((x:{id?:{open_id?:string}})=>x.id?.open_id===env.BOT_ID);
  if(m.chat_type!=='p2p'&&m.chat_type!=='group')return ack();
  const rawContent=typeof m.content==='string'?m.content:'';
  const retain=rawContent.length<=24000&&Buffer.byteLength(JSON.stringify(rawContent))<=48000;
  let content: {text?:unknown,file_name?:unknown} | null=null;
  if(retain)try{content=JSON.parse(rawContent)}catch{/* still deliver metadata and the original string */}
  const preview=m.message_type==='post'?rawContent:m.message_type==='file'?content?.file_name:m.message_type==='text'?content?.text:undefined;
  const text=retain&&typeof preview==='string'&&preview.length<=24000&&Buffer.byteLength(JSON.stringify(preview))<=48000?preview:'['+m.message_type+']';
  const p=payload.safeParse({message_id:m.message_id,conversation_id:m.chat_id,chat_type:m.chat_type,sender_id:actor,text,message_type:m.message_type,
   source_content:retain?rawContent:undefined,content_omitted:!retain,thread_id:m.thread_id||null,parent_id:m.parent_id||null,root_id:m.root_id||null,mentions_bot});
  if(!p.success||!role(env,p.data))return ack();
  const created=Number(m.create_time)||now;
  if(created<now-3*3600000||created>now+300000)return ack();
  const job=ingest(env,p.data,now,created,'webhook').then(r=>{if(r.status>=400&&r.status!==403)note('ingest_failure')}).catch(()=>note('ingest_failure'));
  if(ctx)ctx.waitUntil(job);else await job;
  return ack();
 }catch{console.warn('feishu_webhook_invalid_envelope');return reject()}
}
