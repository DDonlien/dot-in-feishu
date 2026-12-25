import {type Input,type Operation,fail} from './catalog';
import {deliveryKey} from '../events/dedup';
import {canonical} from '../runtime/crypto';
import type {Env} from '../runtime/config';
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,256}$/.test(v)&&!['all','everyone','*'].includes(v);
const ids=(v:unknown)=>Array.isArray(v)&&v.length>0&&v.length<=50&&v.every(id)&&new Set(v).size===v.length;
const obj=(v:unknown)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length>0;

export function payload(env:Env,i:Input,r:Operation){
 const b={...i.body},q=i.query,op=i.operation;
 const nonce=deliveryKey(env,canonical(i),'operation-uuid').slice(0,40);
 if(['im.message.forward','im.message.merge_forward','im.thread.forward','im.send.rich','im.message.system'].includes(op)){
  if(!id(b.receive_id)||!((q.receive_id_type==='chat_id'&&b.receive_id.startsWith('oc_'))||
   (q.receive_id_type==='open_id'&&b.receive_id.startsWith('ou_'))||(q.receive_id_type==='thread_id'&&b.receive_id.startsWith('omt_'))))fail('explicit_recipient_required');
  if(op==='im.message.merge_forward'&&!ids(b.message_id_list))fail('explicit_messages_required');
 }
 if(op==='im.reply.rich'||op==='im.send.rich'||op==='im.message.system'){
  const kinds=op==='im.message.system'?['system']:['post','interactive','share_chat','share_user','sticker'];
  if(!kinds.includes(String(b.msg_type))||!obj(b.content))fail('invalid_rich_message');
  if(op==='im.reply.rich')b.reply_in_thread=true;
  b.content=JSON.stringify(b.content);b.uuid=nonce;
 }
 if(op==='base.dashboard.share.update'||op==='base.form.share.update'){
  const permitted=op==='base.dashboard.share.update'?['show_source']:['allow_anonymous','require_login'];
  if(Object.keys(b).length!==1||
    (b.access_scope!==undefined&&!['invite','tenant','anyone'].includes(String(b.access_scope))))fail('single_share_change_required');
  if(b.settings!==undefined){
   const fields=Object.entries(b.settings as Record<string,unknown>);
   if(fields.length!==1||!permitted.includes(fields[0][0])||typeof fields[0][1]!=='boolean')fail('single_share_change_required');
  }
 }
 if(op==='base.workflow.update'||op==='base.workflow.create'){
  // PUT replaces the definition. Never infer omitted steps, targets or activation.
  if(!Array.isArray(b.steps)||!b.steps.length||!b.steps.every(s=>id(s?.id)&&id(s?.type)&&
    s.data&&typeof s.data==='object'&&!Array.isArray(s.data))||
    new Set(b.steps.map(s=>s.id)).size!==b.steps.length)fail('workflow_steps_required');
 }
 if(op.startsWith('base.dashboard.block.')&&b.position!==undefined){
  const position=b.position as Record<string,unknown>;
  if(!['x','y','w','h'].every(k=>Number.isFinite(position[k])))fail('complete_position_required');
 }
 if(op==='im.batch.send'){
  if((b.department_ids!==undefined)===(b.open_ids!==undefined)||!ids(b.department_ids??b.open_ids)||
    (Array.isArray(b.open_ids)&&!b.open_ids.every(s=>s.startsWith('ou_')))||typeof b.msg_type!=='string'||!obj(b.content??b.card))fail('invalid_batch');
  if(!['text','image','post','share_chat','interactive'].includes(b.msg_type)||
    (b.msg_type==='interactive'?(!obj(b.card)||b.content!==undefined):(!obj(b.content)||b.card!==undefined)))fail('invalid_batch');
 }
 if(op.startsWith('bot.menu.')&&!id(b.user_id))fail('explicit_user_required');
 if(op==='im.follow_up'&&(!Array.isArray(b.follow_ups)||!b.follow_ups.length||b.follow_ups.length>5||
   !b.follow_ups.every(v=>typeof v?.content==='string'&&v.content.trim())))fail('invalid_follow_up');
 if(op.startsWith('im.message.urgent_')&&!ids(b.user_id_list))fail('explicit_recipient_required');
 if(['im.chat.members.create','im.chat.members.delete'].includes(op)&&!ids(b.id_list))fail('explicit_members_required');
 if(op.startsWith('im.chat.managers.')&&!ids(b.manager_ids))fail('explicit_managers_required');
 if(op==='im.message.list'&&(!id(q.container_id)||!['chat','thread'].includes(String(q.container_id_type))||
    (q.container_id_type==='thread'&&(q.start_time!==undefined||q.end_time!==undefined))))fail('invalid_history_filter');
 if((b.bot_id!==undefined&&b.bot_id!==env.BOT_ID)||(q.bot_id!==undefined&&q.bot_id!==env.BOT_ID))fail('wrong_bot');
 if(op==='im2.feed_card.bot_time_sentive'&&b.bot_id!==env.BOT_ID)fail('wrong_bot');
 if(op==='drive.permission.member.create'&&(!id(b.member_type)||!id(b.member_id)||!id(b.perm)))fail('explicit_members_required');
 if(op==='drive.permission.member.batch_create'&&(!Array.isArray(b.members)||!b.members.length||b.members.length>50||
   !b.members.every(m=>id(m?.member_id)&&id(m?.member_type)&&id(m?.perm))))fail('explicit_members_required');
 if(op==='calendar.event.attendee.batch_delete'){
  if((b.attendee_ids!==undefined)===(b.delete_ids!==undefined))fail('explicit_attendees_required');
  if(b.attendee_ids!==undefined&&!ids(b.attendee_ids))fail('explicit_attendees_required');
  if(b.delete_ids!==undefined&&(!Array.isArray(b.delete_ids)||!b.delete_ids.length||b.delete_ids.length>50||!b.delete_ids.every(row=>{
   const field=({user:'user_id',chat:'chat_id',resource:'room_id',third_party:'third_party_email'} as Record<string,string>)[row?.type];
   return !!field&&Object.keys(row).length===2&&(field==='third_party_email'?/^[^@\s]+@[^@\s]+$/.test(row[field]):id(row[field]));
  })))fail('explicit_attendees_required');
 }
 if(op==='bitable.app.table.record.batch_delete'&&!ids(b.records))fail('explicit_records_required');
 if(op==='calendar.join'&&!id(b.share_token))fail('share_token_required');
 if(op==='calendar.transfer'&&!id(b.to_user_id))fail('new_organizer_required');
 if(op==='drive.permission.member.transfer_owner'&&(!id(b.member_id)||!id(b.member_type)))fail('new_owner_required');
 if(op.startsWith('drive.permission.public.password.')&&(!id(q.type)||i.body))fail('explicit_file_type_required');
 if(op==='calendar.setting.generate_caldav_conf'&&(typeof b.device_name!=='string'||!b.device_name.trim()))fail('device_required');
 if(op==='sheets.image'&&(typeof b.range!=='string'||!/^[a-zA-Z0-9_-]+![a-zA-Z]+[1-9]\d*(:[a-zA-Z]+[1-9]\d*)?$/.test(b.range)))fail('sheet_range_required');
 if(op==='sheets.values.batch_get'&&typeof q.ranges!=='string')fail('sheet_ranges_required');
 if(r.role==='upload'&&op!=='sheets.image'&&(!id(b.parent_type)||!id(b.parent_node)||Object.keys(b).some(k=>!['parent_node','parent_type','extra','file_token'].includes(k))))fail('upload_destination_required');
 if(r.role==='upload'&&b.file_token!==undefined&&!id(b.file_token))fail('invalid_version_target');
 if(r.role==='upload'&&b.extra!==undefined&&typeof b.extra!=='string')fail('invalid_extra');
 if(r.role==='write'&&!Object.keys(i.ids).length&&!Object.keys(b).length&&!Object.keys(q).length&&
  !['calendar.subscription','calendar.unsubscription'].includes(op))fail('explicit_target_required');
 if(op==='drive.user.remove_subscription'&&!q.event_type)fail('event_type_required');
 return i.body?b:undefined;
}
