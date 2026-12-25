// No network, secrets, or side effects unless the operator requests --write.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {operations,lookup,names,required,eventContracts} from './sdk-contracts.mjs';
const file=p=>new URL('../'+p,import.meta.url);
const json=p=>JSON.parse(readFileSync(file(p),'utf8'));
const c=json('site/lib/capabilities/contracts.json');
const events=json('site/lib/capabilities/events.json');
const fx=json('site/tests/fixtures/operations.json');
const review=json('docs/operation-evidence.json');
const risks=json('docs/scope-audit.json');
const unresolved=json('docs/unverified-scopes.json');
same(Object.keys(unresolved),Object.keys(risks).filter(k=>['Q','Z'].includes(risks[k])),'unverified scopes');
for(const [k,v] of Object.entries(unresolved)){
 assert.equal(v.dispatch,false,k);assert.equal(v.matched_public_permission_rows,0,k);
 assert.ok(v.cli.every(p=>p==='internal/registry/scope_priorities.json'),k);
}
const normalize=p=>p.replace(/:\w+|\{\w+\}/g,':x').replace(/\/$/,'').toLowerCase();
function same(a,b,reason){assert.deepEqual([...a].sort(),[...b].sort(),reason)}
for(const o of [fx,c,review])same(Object.keys(o),operations.map(r=>r.op),'one record per operation');
let nSdk=0,nPage=0,nBoth=0,nFields=0,nChanged=0,nApproval=0;
const as=a=>a==='bot'?'应用':'本人';
const lines=['# 操作复查前后对照表','',
 '离线复核。输入、回执及权限分别见 [字段表](../site/lib/capabilities/contracts.json)、[样例](../site/tests/fixtures/operations.json)、[证据和修改前原值](operation-evidence.json)。',
 '参数列和回执列仅计顶层字段，零表示仅有通用结构、空回执或专用传输。条件许可和身份须在实际调用时再查。','',
 '|操作|证据|身份|逐次确认|查询 / 请求体 / 回执|调整项|',
 '|---|---|---|---|---|---|'];
for(const r of operations){
 const k=r.op,e=review[k],s=lookup(r),contract=c[k];
 assert.equal(r.as,e.as,k);assert.equal(e.method,r.verb,k);assert.equal(e.path,r.url,k);
 assert.deepEqual(e.scopes,[...r.scopes,...r.also??[]],k);
 assert.deepEqual(e.optional,r.optional??[],k);
 assert.equal(e.sdk,!!s,k);
 assert.ok(e.evidence,k);
 same(names(contract.q),r.query,k);same(names(contract.b),r.fields,k);
 if(r.as==='user'||r.role!=='read'||e.scopes.some(v=>risks[v]==='R'))assert.ok(e.approval,k);
 if(e.approval)nApproval++;
 if(s){
  nSdk++;
  same(names(s.path),[...r.url.matchAll(/:(\w+)/g)].map(v=>v[1]),k);
  for(const t of ['q','b','out']){
   if(r.role==='upload'&&t==='out'){assert.deepEqual(contract.out,{file_token:'string'});continue}
   const supplied=t==='b'&&r.role==='upload'?['file_name','size','file','checksum']:[];
   same(names(s[t]).filter(n=>!supplied.includes(n)),names(contract[t]),k);
   for(const x of required(s[t]))assert.ok(supplied.includes(x)||required(contract[t]).includes(x),k+' '+x);
  }
 }
 if(r.ref==='cli'){
  assert.match(e.cli_sha256,/^[a-f0-9]{64}$/);
  assert.ok(e.cli_scope_matches.some(s=>e.scopes.includes(s)),k);
 }
 if(e.doc_path){
  nPage++;if(s)nBoth++;
  assert.equal(r.doc,e.evidence,k);
  assert.equal(normalize(e.doc_path),normalize(r.url),k);
  assert.equal(e.doc_method,r.verb,k);
  assert.match(e.doc_sha256,/^[a-f0-9]{64}$/);
  assert.ok(e.identity.includes(r.as),k);
  assert.ok(e.official.some(v=>e.scopes.includes(v)),k);
 }else if(!s)assert.match(e.evidence,/^(?:shortcuts\/.+\.go|internal\/registry\/.+\.json)$/);
 const diff=Object.keys(e.previous);
 if(diff.length)nChanged++;
 if(names(contract.out).length)nFields++;
 const source=[s?'SDK':'',e.doc_path?'接口页':'',!s&&!e.doc_path?(r.ref==='registry'?'目录':'CLI'):''].filter(Boolean).join(' + ');
 lines.push('|'+[k,source,(e.previous.as?as(e.previous.as)+' → ':'')+as(r.as),e.approval?'是':'否',
  ['q','b','out'].map(t=>names(contract[t]).length).join(' / '),diff.join(', ')||'—'].join('|')+'|');
}
assert.deepEqual([nSdk,nPage,nBoth,nFields,nApproval,nChanged],[318,346,315,350,329,66]);
assert.equal(Object.keys(events).length,24);
for(const [k,rule] of Object.entries(events)){
 if(['card.action.trigger','url.preview.get'].includes(k)){
  assert.deepEqual(rule,{actor:'operator.open_id',field:'context.open_message_id'});continue;
 }
 const obj=eventContracts.get(k);
 const pick=(v,path)=>path.split('.').reduce((a,key)=>a?.[key]??a?.[key+'?'],v);
 assert.equal(pick(obj,rule.field),'string',k);
 const a=pick(obj,rule.actor);
 assert.equal(rule.actor==='operator_id_list'?pick(a?.[0],'open_id'):a,'string',k);
}
const out=file('docs/operation-matrix.md'),content=lines.join('\n')+'\n';
if(process.argv.includes('--write'))writeFileSync(out,content);
else assert.ok(readFileSync(out,'utf8').replace(/\r\n/g,'\n')===content,'Review and regenerate operation matrix');
console.log('Checked',operations.length,'operations,',nPage,'document snapshots,',nSdk,'SDK declarations and 24 event selectors');
