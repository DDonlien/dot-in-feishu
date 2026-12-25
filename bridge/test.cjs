const assert=require('node:assert/strict'),{parse}=require('./bridge.cjs');
const cfg={appId:'cli_fixture',sender:'ou_owner',bot:'ou_bot'};
const e={app_id:cfg.appId,sender:{sender_type:'user',sender_id:{open_id:cfg.sender}},message:{message_type:'text',chat_type:'p2p',content:'{"text":"test"}'}};
assert.equal(parse(e,cfg).text,'test');assert.equal(parse({...e,app_id:'other'},cfg),undefined);
assert.equal(parse({...e,sender:{sender_type:'user',sender_id:{open_id:'other'}}},cfg),undefined);
e.message.chat_type='group';assert.equal(parse(e,cfg),undefined);
assert.equal(parse({...e,message:{...e.message,parent_id:'om_earlier'}},cfg).mentions_bot,false);
e.message.mentions=[{id:{open_id:cfg.bot}}];assert.equal(parse(e,cfg).mentions_bot,true);
const guest={...e,sender:{sender_type:'user',sender_id:{open_id:'ou_guestfixture'}}};assert.equal(parse(guest,cfg).sender_id,'ou_guestfixture');assert.equal(parse({...guest,message:{...e.message,mentions:[]}},cfg),undefined);assert.equal(parse({...guest,message:{...e.message,chat_type:'p2p'}},cfg),undefined);
for(const kind of ['text','post','image','file','audio','media','sticker','share_chat','share_user','interactive','link','merge_forward','future_type']){
 const content=JSON.stringify({image_key:'img_fixture',reference:{opaque:'same'}});
 const packet=parse({...e,message:{...e.message,message_type:kind,content,thread_id:'omt_fixture'}},cfg);
 assert.equal(packet.message_type,kind);assert.equal(packet.source_content,content);assert.equal(packet.thread_id,'omt_fixture');
}
const oversized=parse({...e,message:{...e.message,message_type:'post',content:'x'.repeat(25000)}},cfg);
assert.equal(oversized.source_content,undefined);assert.equal(oversized.content_omitted,true);
e.sender.sender_type='app';assert.equal(parse(e,cfg),undefined);console.log('Bridge filters, generic content and envelope limits passed');
