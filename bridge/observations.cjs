'use strict';
const {createHash}=require('node:crypto');
// Loaded only for an explicit opt-in. No HTTP listener or raw callback proxy.
const rules=require('../site/lib/capabilities/events.json');
const valid=x=>typeof x==='string'&&/^[a-zA-Z0-9_.-]{1,256}$/.test(x);
const read=(obj,path)=>path.split('.').reduce((o,k)=>o&&Object.hasOwn(o,k)?o[k]:undefined,obj);
function observationDispatcher(delegate,cfg,post){
 const {appId,sender,bot,observationTenant:tenant,observations}=cfg;
 if(!observations?.length)return delegate;
 if(![appId,sender,bot,tenant].every(valid)||sender===bot||!Array.isArray(observations)||observations.length>128||
    observations.some(i=>!i||typeof i.event!=='string'||!Object.hasOwn(rules,i.event)||!valid(i.resource_id)))throw Error('invalid observation policy');
 const known=new Map(),pending=new Map();
 async function dispatch(raw,params){
  const h=raw?.header,t=h?.event_type;
  if(typeof t!=='string'||!Object.hasOwn(rules,t))return delegate.invoke(raw,params);
  // The SDK WS client supplies a parsed v2 frame only after WSS session authentication.
  // Never expose this internal dispatcher to an HTTP adapter.
  const now=Date.now(),e=raw.event;
  if(params?.needCheck!==false||raw.schema!=='2.0'||!e||typeof e!=='object'||Array.isArray(e)||
    h.app_id!==appId||h.tenant_key!==tenant||!valid(h.event_id)||!/^\d{13}$/.test(String(h.create_time))||
    Math.abs(now-Number(h.create_time))>300000)return;
  const {field,actor}=rules[t],rid=read(e,field),who=read(e,actor);
  if(!valid(rid)||!observations.some(i=>i.event===t&&i.resource_id===rid))return;
  if(actor==='operator_id_list'?(!Array.isArray(who)||who.length!==1||who[0]?.open_id!==sender):who!==sender)return;
  if([e.operator_tenant_key,e.operator?.tenant_key].some(key=>key!==undefined&&key!==tenant))return;
  if(e.operator_type!==undefined&&e.operator_type!=='user')return;
  const id=createHash('sha256').update(JSON.stringify([t,rid,h.event_id])).digest('hex');
  for(const [k,end] of known)if(end<=now)known.delete(k);
  if(known.has(id))return;
  if(pending.has(id))return pending.get(id);
  if(pending.size>=128)throw Error('observation backpressure');
  const body={kind:'observation.v1',app_id:appId,bot_id:bot,sender_id:sender,tenant_key:tenant,event_type:t,
    resource_id:rid,event_id:h.event_id,create_time:Number(h.create_time)};
  const attempt=Promise.resolve().then(()=>post(body)).then(code=>{
   if(code!==202)throw Error('observation delivery failed');
   if(known.size>=4096)known.delete(known.keys().next().value);
   known.set(id,Date.now()+600000);
  }).finally(()=>pending.delete(id));
  pending.set(id,attempt);
  return attempt;
 }
 return {invoke:dispatch};
}
module.exports={observationDispatcher};
