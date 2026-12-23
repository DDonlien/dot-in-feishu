import {icons} from './progress';
import {api,target} from './feishu';
import {scopedSource} from './resources';
import {deliveryKey} from './events/dedup';
import {decrypt,encrypt} from './runtime/crypto';
import {Failure,type Env} from './runtime/config';

export const previewStages=['read','running','waiting','done','failed'] as const;
type Stage=typeof previewStages[number];
const styles:Record<Exclude<Stage,'read'>,readonly [string,string]>={
 running:['在做了',icons.running],
 waiting:['待检查','OKR'],done:['已完成',icons.done],failed:['错误',icons.failed]
};
type Result={status:'sent'|'reaction_unconfirmed'|'send_unconfirmed'|'destination_unverified';stage:Stage;message_id?:string;thread_id:string};

export async function statusPreview(env:Env,sourceId:string,stage:Stage):Promise<Result>{
 // Keep the legacy input value for a precise, side-effect-free error. A label-only
 // bot message or emoji would not constitute a genuine Feishu read receipt.
 if(stage==='read')throw new Failure('native_read_receipt_api_unavailable');
 const {chat,token,msg,chatKind}=await scopedSource(env,sourceId);
 const thread=msg.thread_id;
 if((chatKind!=='group'&&chatKind!=='p2p')||!thread||!/^omt_[A-Za-z0-9_-]{5,128}$/.test(thread))
  throw new Failure('status_preview_requires_verified_source_thread');
 const key=deliveryKey(env,sourceId,'status-preview-job:'+stage);
 const intent=deliveryKey(env,sourceId,'status-preview-intent:'+stage);
 // The durable one-shot claim precedes all Feishu writes. An interrupted claim is
 // intentionally not resumed: neither a send nor a reaction with unknown delivery is retried.
 const claim=await env.DB.prepare('INSERT OR IGNORE INTO topic_jobs(id,intent,created) VALUES(?,?,?) RETURNING id')
  .bind(key,intent,Date.now()).first();
 let result:Result={status:'send_unconfirmed',stage,thread_id:thread};
 if(!claim){
  const old=await env.DB.prepare('SELECT result FROM topic_jobs WHERE id=? AND intent=?')
   .bind(key,intent).first<{result:string|null}>();
  return old?.result?JSON.parse(await decrypt(old.result,env.SUBSCRIPTION_ENCRYPTION_KEY,key)):result;
 }
 async function save(){
  const value=await encrypt(JSON.stringify(result),env.SUBSCRIPTION_ENCRYPTION_KEY,key);
  await env.DB.prepare('UPDATE topic_jobs SET result=? WHERE id=? AND intent=?').bind(value,key,intent).run();
 }
 const [label,emoji]=styles[stage];
 try{
  const reply=(await api(env,'im/v1/messages/'+sourceId+'/reply',{
   msg_type:'text',content:JSON.stringify({text:label}),
   reply_in_thread:true,uuid:deliveryKey(env,key,'status-preview-reply').slice(0,48)
  },token)).data;
  const id=target.shape.message_id.safeParse(reply?.message_id);
  if(!id.success||id.data===sourceId||id.data===msg.root_id||id.data===msg.parent_id)return result;
  result={...result,status:'destination_unverified',message_id:id.data};
  let posted=reply;
  if(!posted.chat_id||!posted.thread_id)posted=(await api(env,'im/v1/messages/'+id.data,undefined,token)).data?.items?.[0];
  if(posted?.message_id!==id.data||posted.chat_id!==chat||posted.thread_id!==thread)return result;
  result={...result,status:'reaction_unconfirmed'};
  await save();
  const reaction=(await api(env,'im/v1/messages/'+id.data+'/reactions',{reaction_type:{emoji_type:emoji}},token)).data?.reaction_id;
  if(typeof reaction==='string'&&reaction)result={...result,status:'sent'};
 }catch{/* Preserve confirmed information; no retry. */}
 finally{await save().catch(()=>null)}
 return result;
}
