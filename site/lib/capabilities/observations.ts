import {z} from 'zod';
import {deliveryKey} from '../events/dedup';
import {type Env} from '../runtime/config';
import {source,fail} from './catalog';
import {bound} from './authority';
import events from './events.json';

const pair=z.object({event:z.string().refine(v=>Object.hasOwn(events,v)),resource_id:z.string().regex(/^[a-zA-Z0-9_.-]{1,256}$/)}).strict();
export const observation=source.extend(pair.shape);
type Pair=z.infer<typeof pair>;
function allowed(env:Env,i:Pair){
 if(!env.FEISHU_OBSERVATIONS)return false;
 try{return z.array(pair).max(128).parse(JSON.parse(env.FEISHU_OBSERVATIONS)).some(p=>p.event===i.event&&p.resource_id===i.resource_id)}
 catch{return false}
}
const ttl=3600_000;
const prefix=(env:Env,i:Pair)=>deliveryKey(env,JSON.stringify([env.APP_ID,env.BOT_ID,env.SENDER_ID,env.OWNER_USER_ID,i.event,i.resource_id]),'observations')+'.';
function field(obj:unknown,path:string):unknown{
 return path.split('.').reduce<unknown>((value,k)=>value&&typeof value==='object'&&Object.hasOwn(value,k)?(value as Record<string,unknown>)[k]:undefined,obj);
}
// Called only after encrypted envelope, signature, timestamp, token and app verification.
// No instruction, URL, credential, user ID, filename or payload is persisted or forwarded.
export async function observe(env:Env,h:Record<string,unknown>,event:unknown,now:number){
 if(!env.FEISHU_OBSERVATIONS||!env.SENDER_ID||(env.FEISHU_OBSERVATION_TENANT&&h.tenant_key!==env.FEISHU_OBSERVATION_TENANT)||h.app_id!==env.APP_ID||typeof h.event_type!=='string'||
   !Object.hasOwn(events,h.event_type)||typeof h.event_id!=='string'||!h.event_id||h.event_id.length>256||
   !Number.isSafeInteger(Number(h.create_time))||Math.abs(now-Number(h.create_time))>300000)return;
 const rule=events[h.event_type as keyof typeof events];
 const parsed=pair.safeParse({event:h.event_type,resource_id:field(event,rule.field)});
 if(!parsed.success||!allowed(env,parsed.data))return;
 const a=field(event,rule.actor);
 if(rule.actor==='operator_id_list'?(!Array.isArray(a)||a.length!==1||a[0]?.open_id!==env.SENDER_ID):a!==env.SENDER_ID)return;
 if(env.FEISHU_OBSERVATION_TENANT&&['operator_tenant_key','operator.tenant_key'].some(k=>field(event,k)!==undefined&&field(event,k)!==h.tenant_key))return;
 if(field(event,'operator_type')!==undefined&&field(event,'operator_type')!=='user')return;
 await record(env,parsed.data,h.event_id,now);
}
const sealed=z.object({kind:z.literal('observation.v1'),app_id:z.string(),bot_id:z.string(),sender_id:z.string(),
 tenant_key:z.string().min(1),event_type:pair.shape.event,resource_id:pair.shape.resource_id,
 event_id:z.string().regex(/^[a-zA-Z0-9_.-]{1,256}$/),create_time:z.number().int().positive()}).strict();
// Only called after the existing per-application AEAD check and envelope freshness check.
export async function observeBridge(env:Env,value:unknown,now:number){
 const result=sealed.safeParse(value);
 if(!result.success||!env.FEISHU_OBSERVATION_TENANT||!env.SENDER_ID||!env.BOT_ID)return false;
 const v=result.data,p={event:v.event_type,resource_id:v.resource_id};
 if(v.app_id!==env.APP_ID||v.bot_id!==env.BOT_ID||v.sender_id!==env.SENDER_ID||
    v.tenant_key!==env.FEISHU_OBSERVATION_TENANT||Math.abs(now-v.create_time)>300000||!allowed(env,p))return false;
 await record(env,p,v.event_id,now);
 return true;
}
async function record(env:Env,p:Pair,eventId:string,now:number){
 const key=prefix(env,p)+deliveryKey(env,eventId,'observation-event');
 await env.DB.prepare("INSERT OR IGNORE INTO event_dedup(key,state,claim_token,claim_expires_at,expires_at) VALUES(?,'delivered',NULL,0,?)").bind(key,now+ttl).run();
 await env.DB.prepare("DELETE FROM event_dedup WHERE expires_at<=? AND length(key)=129").bind(now).run();
}
export async function observations(env:Env,i:z.infer<typeof observation>){
 await bound(env,i);
 if(!allowed(env,i))fail('event_resource_not_enabled');
 const p=prefix(env,i);
 const row=await env.DB.prepare("SELECT COUNT(*) AS total,MAX(expires_at) AS latest FROM event_dedup WHERE key>=? AND key<? AND expires_at>?")
  .bind(p,p+'g',Date.now()).first<{total:number;latest:number|null}>();
 return {event:i.event,within_seconds:ttl/1000,total:row?.total??0,latest_received_ms:row?.latest?row.latest-ttl:null};
}
