const cfg=require('./config.json');
const assert=require('node:assert/strict'),{parse}=require('./bridge.cjs');
const e={app_id:cfg.appId,sender:{sender_type:'user',sender_id:{open_id:cfg.sender}},message:{message_type:'text',chat_type:'p2p',content:'{"text":"test"}'}};
assert.equal(parse(e).text,'test');assert.equal(parse({...e,app_id:'other'}),undefined);
assert.equal(parse({...e,sender:{sender_type:'user',sender_id:{open_id:'other'}}}),undefined);
e.message.chat_type='group';assert.equal(parse(e),undefined);
e.message.mentions=[{id:{open_id:cfg.bot}}];assert.equal(parse(e).mentions_bot,true);
e.sender.sender_type='app';assert.equal(parse(e),undefined);console.log('6 checks passed');
