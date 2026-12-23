'use strict';
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const sdk=require('@larksuiteoapi/node-sdk');
function match(e,appId,code){
 const m=e?.message,s=e?.sender;
 if(e?.app_id!==appId||m?.chat_type!=='p2p'||m.message_type!=='text'||s?.sender_type!=='user'||!/^ou_[a-z0-9]+$/.test(s.sender_id?.open_id))return;
 try{if(JSON.parse(m.content).text.trim()===code)return s.sender_id.open_id}catch{}
}
async function main(){
 const [appId,endpoint]=process.argv.slice(2);
 if(!/^cli_[a-z0-9]+$/.test(appId)||!/^https:\/\/[a-z0-9.-]+\/(?:api\/event|feishu\/webhook)$/.test(endpoint))throw Error();
 const dst=path.join(__dirname,'config.json');
 if(fs.existsSync(dst))throw Error();
 const appSecret=fs.readFileSync(process.env.CREDENTIALS_DIRECTORY?path.join(process.env.CREDENTIALS_DIRECTORY,'feishu'):0,'utf8').trim();
 if(!appSecret)throw Error();
 const logger={trace(){},info(){},warn(){},error(){},debug(){},fatal(){}};
 const api=new sdk.Client({appId,appSecret,logger});
 const r=await api.request({url:'/open-apis/bot/v3/info',method:'GET'});
 const bot=r.bot?.open_id;
 if(!/^ou_[a-z0-9]+$/.test(bot))throw Error();
 const challenge='PAIR-'+crypto.randomBytes(16).toString('hex');
 let paired=false;
 const events=new sdk.EventDispatcher({logger}).register({'im.message.receive_v1':async e=>{
  const sender=match(e,appId,challenge);
  if(!sender||paired||sender===bot)return;
  paired=true;
  try{fs.writeFileSync(dst,JSON.stringify({appId,sender,bot,endpoint},null,2)+'\n',{mode:0o600,flag:'wx'})}
  catch{console.error('Cannot create config.json');process.exit(1)}
  console.log('Paired. Check config.json locally.');setTimeout(()=>process.exit(0),1200);
 }});
 const ws=new sdk.WSClient({appId,appSecret,logger,autoReconnect:true,onReady:()=>console.log('Connected. Only the intended owner should DM the following once within 15 minutes:\n'+challenge)});
 setTimeout(()=>{console.error('Pairing expired');process.exit(1)},900000);
 await ws.start({eventDispatcher:events});
}
if(require.main===module)main().catch(()=>{console.error('Check app ID, secret input, bot ability, endpoint and existing config.json.');process.exit(1)});
module.exports={match};
