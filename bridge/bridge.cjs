const fs=require('node:fs'),crypto=require('node:crypto');
function parse(input,{appId,sender,bot}){
 const m=input.message,who=input.sender;
 const actor=who?.sender_id?.open_id;
 if(!m||input.app_id!==appId||who?.sender_type!=='user'||typeof actor!=='string'||!actor||actor===bot)return;
 const mentions_bot=!!m.mentions?.some(x=>x.id?.open_id===bot);
 // The Site alone knows which owner threads were activated or created by Dot.
 if(actor!==sender){if(m.chat_type!=='group'||!mentions_bot||!/^ou_[A-Za-z0-9_-]{5,128}$/.test(actor)||!['text','post'].includes(m.message_type))return;}
 else if(m.chat_type!=='p2p'&&!(m.chat_type==='group'&&(mentions_bot||m.parent_id||m.root_id||m.thread_id)))return;
 if(typeof m.message_type!=='string'||!m.message_type||m.message_type.length>64)return;
 const raw=typeof m.content==='string'?m.content:'';
 const retain=raw.length<=24000&&Buffer.byteLength(JSON.stringify(raw))<=48000;
 let content=null;
 if(retain)try{content=JSON.parse(raw)}catch{/* still deliver metadata and the original string */}
 const preview=m.message_type==='post'?raw:m.message_type==='file'?content?.file_name:m.message_type==='text'?content?.text:undefined;
 const text=retain&&typeof preview==='string'&&preview.length<=24000&&Buffer.byteLength(JSON.stringify(preview))<=48000?preview:'['+m.message_type+']';
 return {message_id:m.message_id,conversation_id:m.chat_id,chat_type:m.chat_type,sender_id:actor,text,message_type:m.message_type,
  source_content:retain?raw:undefined,content_omitted:!retain,thread_id:m.thread_id||null,parent_id:m.parent_id||null,root_id:m.root_id||null,mentions_bot};
}
function status(state){console.log(new Date().toISOString(),state)}
async function main(){
 const cfg=JSON.parse(fs.readFileSync(require('node:path').join(__dirname,'config.json'),'utf8'));
 const {appId,sender,bot,endpoint}=cfg;
 if(!/^https:\/\/[a-z0-9.-]+\/(?:api\/event|feishu\/webhook)$/.test(endpoint)||!/^cli_[a-z0-9]+$/.test(appId)||![sender,bot].every(x=>/^ou_[a-z0-9]+$/.test(x))||sender===bot)throw Error('missing configuration');
 const appSecret=fs.readFileSync(process.env.CREDENTIALS_DIRECTORY?require('node:path').join(process.env.CREDENTIALS_DIRECTORY,'feishu') : 0,'utf8').trim();
 if(!appSecret)throw Error('missing credential');
 async function post(body){
  const label='FeishuDot:sealed:1',key=crypto.createHmac('sha256',appSecret).update(label).digest();
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(label));
  const packet=JSON.stringify({time:Date.now(),body});
  const encrypted=Buffer.concat([cipher.update(packet,'utf8'),cipher.final(),cipher.getAuthTag()]);
  const encrypt=['v1',iv.toString('base64'),encrypted.toString('base64')].join('.');
  const r=await fetch(endpoint,{method:'POST',redirect:'error',body:JSON.stringify({encrypt}),headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(9000)});
  if(!r.ok)return r.status;
  return (await r.json()).code===0?202:502;
 }
 if(await post('check')!==202)throw Error('no subscription');
 status('subscription_active');
 if(process.argv.includes('--check'))return;
 const sdk=require('@larksuiteoapi/node-sdk');
 const logger={trace(){},info(){},warn(){},error(){},debug(){},fatal(){}};
 const events=new sdk.EventDispatcher({logger}).register({'im.message.receive_v1':async e=>{
   try{
    const data=parse(e,cfg);
    if(!data)return;
    const body=data;
    for (const delay of [0,2500,10000]){
     if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
     const code=await post(body).catch(()=>0);status('event_'+code);
     if(code===202||code===403)break;
    }
   }catch{status('event_error')}
 }});
 const starting=setTimeout(()=>process.exit(1),90000);const ws=new sdk.WSClient({appId,appSecret,logger,autoReconnect:true,onReady:()=>{clearTimeout(starting);status('connected')},onReconnected:()=>{clearTimeout(starting);status('reconnected')},onReconnecting:()=>status('reconnecting'),onError:()=>status('connection_error')});
 await ws.start({eventDispatcher:events});
}
if(require.main===module)main().catch(()=>{console.error('FeishuDot unavailable');process.exit(1)});
module.exports={parse};
