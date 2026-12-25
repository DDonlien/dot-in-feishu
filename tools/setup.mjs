// Build the installation inputs from the same public directory used by lark-cli.
// This command cannot grant permissions or send a real user message.
import {parseArgs} from 'node:util';
import {readFile,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const {values}=parseArgs({options:{app:{type:'string'},derive:{type:'boolean'},site:{type:'string'},relay:{type:'string'},refresh:{type:'boolean'},verify:{type:'boolean'},build:{type:'boolean'}}});
const file=new URL('../feishu/scopes.json',import.meta.url);
const root=new URL('../',import.meta.url),site=new URL('site/',root);
if(values.verify||values.build){
 const dependencies=['bridge/node_modules/@larksuiteoapi/node-sdk/package.json','site/node_modules/typescript/bin/tsc','site/node_modules/vitest/vitest.mjs'];
 if(dependencies.some(path=>!existsSync(new URL(path,root))))throw Error('Missing local dependencies. Run node tools/init.mjs from the repository root.');
}
const manifest=JSON.parse(await readFile(file,'utf8'));
const domains='application approval apps attendance base calendar contact docs drive im mail markdown mindnotes minutes note okr sheets slides task vc wiki'.split(' ');
const required={
 tenant:['application:application:self_manage','application:bot.basic_info:read','im:message.group_msg','im:message.group_at_msg:readonly','im:message.p2p_msg:readonly','im:message:send_as_bot','im:message:readonly','im:message:update','im:message.reactions:read','im:message.reactions:write_only','im:chat:read','im:resource','bitable:app'],
 user:['offline_access','bitable:app','wiki:node:retrieve','sheets:spreadsheet:read','im:message.group_msg:get_as_user']
};
function validate(rows,kind){
 if(!Array.isArray(rows)||rows.some(key=>typeof key!=='string'||!/^[a-z0-9_.:-]+$/i.test(key)))throw Error('Invalid '+kind+' scope list');
}
if(values.refresh){
 const r=await fetch('https://open.feishu.cn/lark-cli/apis/scopes.json',{redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('Feishu directory HTTP '+r.status);
 const {scopes}=await r.json();
 for(const name of domains)if(!scopes[name])throw Error('Incomplete directory: '+name);
 for(const kind of ['tenant','user']){
  const all=Object.values(scopes).flatMap(domain=>{const rows=domain[kind+'_scopes'];validate(rows,kind);return rows});
  // The CLI directory is smaller than the console. Never discard console-only scopes.
  const prior=manifest.scopes[kind];
  validate(prior,kind);
  manifest.scopes[kind]=[...new Set([...prior,...all,...required[kind]])].sort();
 }
 console.log('Feishu CLI domains:',Object.keys(scopes).length);
}
for(const kind of ['tenant','user']){
 const rows=manifest.scopes[kind];validate(rows,kind);
 if(!required[kind].every(k=>rows.includes(k))||new Set(rows).size!==rows.length)throw Error('Missing or duplicate scopes: '+kind);
 console.log(kind,rows.length);
}
if(values.refresh)await writeFile(file,JSON.stringify(manifest,null,2)+'\n');
console.log('Import:',fileURLToPath(file));
if(values.app){
 if(!/^cli_[a-z0-9]+$/.test(values.app))throw Error('Bad app ID');
 for(const page of ['auth','event','version'])console.log('https://open.feishu.cn/app/'+values.app+'/'+page);
}
if(values.derive){
 if(!values.app||process.stdin.isTTY)throw Error('Provide --app and a protected pipe with the App Secret. Never paste credentials in arguments or chat.');
 const output=new URL('../site-values.local.json',import.meta.url);
 if(existsSync(output))throw Error('site-values.local.json already exists. Verify the existing binding before continuing.');
 const chunks=[];
 let bytes=0;
 for await(const part of process.stdin){bytes+=part.length;if(bytes>1024)throw Error('Invalid input length');chunks.push(part)}
 const secret=Buffer.concat(chunks).toString('utf8').trim();
 if(!secret||/\s/.test(secret))throw Error('Missing or invalid app credential');
 const call=async(path,token)=>{
  const res=await fetch('https://open.feishu.cn/open-apis/'+path,{
   redirect:'error',signal:AbortSignal.timeout(10000),method:token?'GET':'POST',
   headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
   body:token?undefined:JSON.stringify({app_id:values.app,app_secret:secret})});
  const data=await res.json();
  if(!res.ok||data.code!==0)throw Error('Feishu request rejected '+res.status+' / '+Number(data.code));
  return data;
 };
 const token=(await call('auth/v3/tenant_access_token/internal')).tenant_access_token;
 if(!token)throw Error('No application token');
 const [basic,info]=await Promise.all([call('bot/v3/info',token),call('application/v6/applications/'+values.app+'?lang=zh_cn&user_id_type=open_id',token)]);
 const app=info.data?.app,bot=basic.bot?.open_id,sender=app?.owner?.owner_id;
 if(![bot,sender].every(s=>typeof s==='string'&&/^ou_[a-z0-9]{5,128}$/i.test(s))||bot===sender)throw Error('No verified Feishu owner and bot for this application');
 for(const kind of ['tenant','user']){
  const enabled=new Set((app.scopes||[]).filter(s=>s.token_types?.includes(kind)).map(s=>s.scope));
  const absent=manifest.scopes[kind].filter(s=>!enabled.has(s));
  console.log(kind,'enabled',enabled.size,'template scopes not enabled',absent.length);
  const critical=required[kind].filter(s=>!enabled.has(s));
  if(critical.length){console.warn('Missing',critical.join(', '));process.exitCode=1}
 }
 if(process.exitCode)throw Error('Required scopes missing. Check the published application version and retry. No settings written.');
 await writeFile(output,JSON.stringify({APP_ID:values.app,SENDER_ID:sender,BOT_ID:bot,CALLBACK_ALLOWED_ORIGINS:'https://connectors.api.openai.com'},null,2)+'\n',{flag:'wx',mode:0o600});
 console.log('Prepared app-owner settings. Match this app owner to the intended user before deployment. No secrets written.');
}
if(values.site){
 const u=new URL(values.site);
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('Provide the Site HTTPS root only');
 console.log('Event im.message.receive_v1 →',u.origin+'/feishu/webhook');
 console.log('Owner checks →',u.origin+'/setup');
 for(const [path,status] of [['/health',200],['/feishu/webhook',403],['/mcp',403]]){
  const start=Date.now();
  const res=await fetch(u.origin+path,{redirect:'manual',signal:AbortSignal.timeout(8000),...(path==='/health'?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})});
  const json=res.headers.get('Content-Type')?.includes('application/json');
  const data=json?await res.json():null;
  console.log(path,res.status,json?'JSON':'non-JSON',Date.now()-start,'ms');
  // Sites may deny unauthenticated MCP calls at its edge before they reach the Worker.
  if(path==='/mcp'){
   if(![401,403].includes(res.status))process.exitCode=1;
  }else if(status!==res.status||!json||(path==='/health'&&(data?.service!=='FeishuDot'||data?.status!=='ok')))process.exitCode=1;
 }
 console.log('The Feishu server must independently verify the challenge and deliver a real event.');
}
if(values.relay){
 const u=new URL(values.relay);
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||!/^\/api\/[a-z0-9_-]{1,64}$/.test(u.pathname))throw Error('Expected the HTTPS forwarding endpoint');
 const response=await fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',redirect:'manual',signal:AbortSignal.timeout(5000)});
 if(response.status!==403||!response.headers.get('Content-Type')?.includes('application/json'))throw Error('Forwarder must reject empty requests as JSON');
 console.log('Encrypted webhook fallback →',u.href);
}
if(values.verify||values.build){
 const run=(args,cwd)=>{const r=spawnSync(process.execPath,args,{cwd,stdio:'inherit'});if(r.error)throw r.error;if(r.status!==0)process.exit(r.status||1)};
 run(['tools/check.mjs'],root);
 run(['tools/check-capabilities.mjs'],root);
 run(['tools/check-phase2.mjs'],root);
 run(['node_modules/typescript/bin/tsc','--noEmit'],site);
 run(['node_modules/vitest/vitest.mjs','run'],site);
 run(['tests/workerd-get.mjs'],site);
 if(values.build)run(['scripts/run-framework.mjs','build'],site);
}
