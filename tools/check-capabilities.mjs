// Offline only. Regenerate tracked output explicitly with --write.
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {openOwnerEnvelope} from './open-owner-envelope.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
const file=p=>new URL('../'+p,import.meta.url);
const json=p=>JSON.parse(readFileSync(file(p),'utf8'));
const {tenant,user}=json('feishu/scopes.json').scopes;
const audit=json('docs/scope-audit.json');
const ops=json('site/lib/capabilities/operations.json');
const events=json('site/lib/capabilities/events.json');
const expected={I:11,P:14,N:90,E:7,R:73,U:7,L:27,Q:32,Z:1};
assert.deepEqual(Object.keys(audit),tenant,'Audit order or permissions changed. Review each difference explicitly.');
for(const [k,n] of Object.entries(expected))assert.equal(Object.values(audit).filter(t=>t===k).length,n,k);
assert.equal(new Set(ops.map(r=>r.op)).size,ops.length);
assert.equal(ops.length,438);
const baseline={
 3:'get_connection_info',4:'get_connection_info',36:'read_shared',47:'read_shared',48:'read_shared',61:'read_shared',64:'read_shared',
 114:'get_user',149:'read_linked_document',182:'list_members',187:'read_chat_tabs',196:'get_conversation',
 203:'群内提及入口',204:'get_messages',206:'私聊入口',209:'reactions',210:'reactions',215:'read_message',216:'edit_message',
 217:'reply / send_message / send_dm',221:'edit_message',222:'upload_* / download_* / read_resource',230:'read_linked_document',
 233:'read_linked_document',253:'read_linked_document'
};
const observed={130:['drive.file.deleted_v1'],131:['drive.file.edit_v1'],132:['drive.file.read_v1'],
 173:['im.chat.access_event.bot_p2p_chat_entered_v1'],181:['im.chat.member.bot.added_v1','im.chat.member.bot.deleted_v1'],
 241:['drive.file.created_in_folder_v1']};
const note={
 12:'创建、读取未证明更新应用模式',14:'仅证实页面删除及块增改',33:'表格变更回调不证明该 scope',44:'无可核对的插件读取接口',
 70:'已核实启停、增改，未证实删除',75:'已核实实体列表，未证实空间枚举',
 83:'主题变更需 node:create，未证实通用节点更新',93:'share_info 读取不等于向人或群分享',107:'忙闲接口不等于个人工作时间',
 111:'CardKit 创建、改卡及 ID 转换不证明读卡',113:'缺可核对的模板读取路径与身份',
 151:'docs:document.content:read 是另一权限',152:'文档评论不证明提及查询',155:'个人搜索是另一身份和权限',
 162:'元数据可附带安全等级，字段由飞书按资源返回',195:'仅限本应用建群，权限与群主身份由飞书复核',
 201:'未证实草稿写入的个人端点',204:'读取其他群会话时附加检查，不扩大收件条件',
 212:'发送加急与修改加急状态不同',226:'客户端标识敏感，不返回原值，未证实独立接口',256:'仅证实更新设置'
};
for(const r of ops){
 if(r.explorer)assert.match(r.explorer,/^api-explorer\?[\w&=.-]+$/);
 if(r.doc)assert.match(r.doc,/^[\w/-]+$/);
 assert.match(r.op,/^[a-z][a-z0-9._]*$/);
 assert.match(r.url,/^[a-z_0-9]+\/v[1-9][0-9]*\/(?:[A-Za-z0-9_:]+\/?)+$/);
 assert.ok(!r.url.includes('//')&&r.url.split('/').every(t=>!t.includes(':')||/^:\w+$/.test(t)));
 assert.ok(['GET','POST','PUT','PATCH','DELETE'].includes(r.verb));
 assert.ok(['bot','user'].includes(r.as));
 assert.ok(['read','write','private','upload','download'].includes(r.role));
 assert.ok(r.scopes.length&&r.ref);
 for(const a of [r.fields,r.query,r.scopes,r.also??[],r.optional??[]])assert.equal(new Set(a).size,a.length,r.op);
 for(const s of [...r.scopes,...r.also??[],...r.optional??[]]){
  assert.ok((r.as==='user'?user:tenant).includes(s),r.op+' '+s);
  assert.ok(!['Q','Z'].includes(audit[s]),'Do not expose undocumented scope '+s);
 }
 if(r.verb==='GET')assert.ok(['read','download'].includes(r.role));
 if(r.role==='read')assert.ok(['GET','POST'].includes(r.verb));
 if(r.role==='private')assert.match(r.op,/^(calendar\.setting\.generate_caldav_conf|drive\.permission\.public\.password\.(create|update))$/);
}
const lines=[
 '# 应用权限与本地功能对照表','',
 '使用 node tools/check-capabilities.mjs 复核。本表对照模板，未连接任何租户。分类沿用审计基线，同一操作可关联多项权限。每个操作的 HTTP 方法、固定路径、参数、身份与证据索引见 [operations.json](../site/lib/capabilities/operations.json)。',
 '',
 'I 已有 11，P 原部分接入 14，N 开发候选 90，E 事件 7，R 敏感或管理 73，U 个人身份限定 7，L 宽权限或重叠 27，Q 待证 32，Z 缺直接映射 1。原工具省略 feishu_ 前缀。带“个人”的操作必须独立取得个人同意。“字段”包括条件性权限。所有新增项仅做本地模拟，事件默认关闭。',
 '',
 '|#|权限|分类|原工具|新操作、事件或限制|',
 '|---:|---|:---:|---|---|'
];
for(const [i,s] of tenant.entries()){
 const j=i+1,k=audit[s];
 const hits=ops.filter(r=>[...r.scopes,...r.also??[],...r.optional??[]].includes(s));
 const items=hits.map(r=>(r.as==='user'?'个人 ':'')+(r.optional?.includes(s)?'字段 ':'')+r.op);
 if(['P','N'].includes(k)||k==='R'&&j!==226)assert.ok(hits.some(r=>r.as==='bot'),s);
 if(k==='U')assert.ok(hits.length&&hits.every(r=>r.as==='user'),s);
 if(k==='I'||k==='P')assert.ok(baseline[j],s);
 for(const name of observed[j]??[]){assert.ok(events[name]);items.push('观察 '+name)}
 if(k==='E')assert.ok(items.length,s);
 if(note[j])items.push(note[j]);
 if(k==='L')items.push('重叠或历史授权，不单独推导操作');
 if(k==='Q'||k==='Z')items.push('保留待证，不分派');
 assert.ok(items.length||baseline[j],s);
 lines.push('|'+[j,s,k,baseline[j]??'—',items.join('<br>')||'沿用原实现'].join('|')+'|');
}
lines.push('','## 未包含在应用清单的个人授权','');
for(const r of ops.filter(r=>r.as==='user'&&r.scopes.some(s=>!tenant.includes(s))))lines.push('- '+r.op+' → '+r.scopes.join(' / '));
const out=lines.join('\n')+'\n',dest=file('docs/capabilities-matrix.md');
if(process.argv.includes('--write'))writeFileSync(dest,out);
else assert.ok(readFileSync(dest,'utf8').replace(/\r\n/g,'\n')===out,'Rerun node tools/check-capabilities.mjs --write after manual review');
console.log('Audited',tenant.length,'scopes,',ops.length,'fixed operations,',Object.keys(events).length,'observation rules');

// Ephemeral synthetic fixture only, never load owner keys or files in verification.
const {subtle}=webcrypto;
const keys=await subtle.generateKey({name:'RSA-OAEP',hash:'SHA-256',modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,['encrypt','decrypt']);
const raw=webcrypto.getRandomValues(new Uint8Array(32)),iv=webcrypto.getRandomValues(new Uint8Array(12));
const session=await subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
const b64=x=>Buffer.from(x).toString('base64url');
const packet={alg:'RSA-OAEP-256',enc:'A256GCM',iv:b64(iv),
 wrapped:b64(await subtle.encrypt({name:'RSA-OAEP'},keys.publicKey,raw)),
 ciphertext:b64(await subtle.encrypt({name:'AES-GCM',iv},session,Buffer.from('fixture')))};
const privateJwk=await subtle.exportKey('jwk',keys.privateKey);
assert.equal((await openOwnerEnvelope(privateJwk,packet)).toString(),'fixture');
await assert.rejects(openOwnerEnvelope(privateJwk,{...packet,ciphertext:b64(Buffer.alloc(24))}));
console.log('Owner envelope round-trip and integrity OK (fixture)');
