import type {Env} from './runtime/config';
import {deliveryKey} from './events/dedup';

// Bind an active task to its exact group, app and owner. An unrelated root never wakes Dot.
type Route={conversation_id:string; thread_id?:string|null; root_id?:string|null; parent_id?:string|null};
function routeKey(env:Env,chat:string,id:string) {
 return deliveryKey(env,JSON.stringify([env.APP_ID,env.SENDER_ID,chat,id]),'followup');
}
export async function follows(env:Env,m:Route){
 const ids=[m.parent_id,m.thread_id,m.root_id].filter((x):x is string=>!!x&&/^om[t]?_[A-Za-z0-9_-]{5,128}$/.test(x));
 if(!ids.length)return false;
 const keys=ids.map(id=>routeKey(env,m.conversation_id,id));
 return !!await env.DB.prepare('SELECT id FROM dot_routes WHERE expires_at>? AND id IN ('+keys.map(()=>'?').join(',')+')')
  .bind(Date.now(),...keys).first();
}
export async function remember(env:Env,chat:string,...ids:(string|null|undefined)[]){
 const now=Date.now();
 for(const id of new Set(ids)){
  if(!id||!/^om[t]?_[A-Za-z0-9_-]{5,128}$/.test(id))continue;
  await env.DB.prepare('INSERT INTO dot_routes(id,expires_at) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET expires_at=excluded.expires_at')
   .bind(routeKey(env,chat,id),now+7*86400000).run();
 }
}
export async function receipt(env:Env,kind:'signed_event'|'challenge'|'webhook'|'bridge'|'mac'|'invalid_signature'|'invalid_challenge'|'ingest_failure'){
 await env.DB.prepare('INSERT INTO dot_ingress(kind,seen,total) VALUES(?,?,1) ON CONFLICT(kind) DO UPDATE SET seen=excluded.seen,total=total+1')
  .bind(kind,Date.now()).run();
}
