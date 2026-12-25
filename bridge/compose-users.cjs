// Run in a private deployment directory. Only the selected instance's files are mounted.
const fs=require('node:fs'),path=require('node:path');
const services={},secrets={},networks={},apps=new Set(),sites=new Set();
// POSIX mode bits are required for proof of private files. On Windows run in a WSL Linux
// filesystem, not an NTFS mount; the standalone Windows bridge remains supported.
if(process.platform==='win32')throw Error('Use a private POSIX deployment directory (Linux/macOS or WSL Linux filesystem)');
const root='instances';
const rootStat=fs.lstatSync(root);
if(!rootStat.isDirectory()||(rootStat.mode&0o077))throw Error('Unprotected instances directory');
for(const id of fs.readdirSync(root).sort()){
 if(id.startsWith('.'))continue;
 const dir=path.join(root,id);
 if(!/^[a-z][a-z0-9-]{0,45}$/.test(id)||!fs.lstatSync(dir).isDirectory()||(fs.lstatSync(dir).mode&0o077))throw Error('Bad or unprotected instance directory');
 const config=dir+'/config.json',secret=dir+'/secret';
 for(const file of [config,secret]){
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||!stat.size||(stat.mode&0o077))throw Error('Missing or unprotected file: '+file);
 }
 const {appId,bot,sender,endpoint,observations}=JSON.parse(fs.readFileSync(config,'utf8'));
 if(!/^cli_[a-z0-9]+$/.test(appId)||![bot,sender].every(x=>/^ou_[a-z0-9]+$/.test(x))||bot===sender||
    !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.chatgpt\.site\/feishu\/webhook$/.test(endpoint))throw Error('Bad config: '+id);
 if(apps.has(appId)||sites.has(endpoint))throw Error('Repeated application or Site: '+id);
 apps.add(appId);sites.add(endpoint);
 const name='dot-'+id;
 const observationVolumes=[];
 if(observations?.length){
  for(const p of ['observations.cjs','events.json'])if(!fs.lstatSync(p).isFile())throw Error('Observation adapters must be installed explicitly');
  observationVolumes.push('./observations.cjs:/app/observations.cjs:ro','./events.json:/site/lib/capabilities/events.json:ro');
 }
 secrets[name]={file:'./'+secret};
 networks[name]={};
 services[name]={
  image:'${BRIDGE_IMAGE:-node:24-bookworm-slim}',restart:'unless-stopped',init:true,
  user:'${BRIDGE_UID:?set BRIDGE_UID}:${BRIDGE_GID:?set BRIDGE_GID}',working_dir:'/app',
  command:['node','bridge.cjs'],read_only:true,cap_drop:['ALL'],security_opt:['no-new-privileges:true'],
  environment:{CREDENTIALS_DIRECTORY:'/run/secrets'},networks:[name],
  volumes:['./bridge.cjs:/app/bridge.cjs:ro','./node_modules:/app/node_modules:ro','./'+config+':/app/config.json:ro',...observationVolumes],
  secrets:[{source:name,target:'feishu'}],logging:{driver:'json-file',options:{'max-size':'2m','max-file':'2'}}
 };
}
if(!apps.size)throw Error('No instances');
console.log(JSON.stringify({services,networks,secrets},null,2));
