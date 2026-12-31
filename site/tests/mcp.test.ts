import {route} from '../lib/runtime/router';
import {it,expect,vi,afterEach,beforeEach} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {handleMcp} from '../lib/mcp/server';
import {track,setProgress} from '../lib/progress';
import {encrypt} from '../lib/runtime/crypto';
import {claimDelivery,finishDelivery,deliveryKey} from '../lib/events/dedup';
import type {Env} from '../lib/runtime/config';

let db:DatabaseSync,env:Env;
beforeEach(()=>{
 db=new DatabaseSync(':memory:');
 for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+f,'utf8'));
 env={APP_ID:'fixture',BOT_ID:'bot',OWNER_USER_ID:'owner',FEISHU_APP_SECRET:'test-only',SENDER_ID:'sender',SITES_IDENTITY_VERIFIED:'true',
  SUBSCRIPTION_ENCRYPTION_KEY:Buffer.alloc(32,2).toString('base64'),
  DB:{prepare(sql:string){return {bind(...args:string[]){return {first:()=>db.prepare(sql).get(...args),run:()=>db.prepare(sql).run(...args),all:()=>({results:db.prepare(sql).all(...args)})}}}}}} as unknown as Env;
});
afterEach(()=>{vi.unstubAllGlobals();db.close()});
function incoming(message_id:string,text='request',parent_id:string|null=null,conversation_id='oc_fixture'){
 return {message_id,text,parent_id,root_id:null,conversation_id,message_type:'text'};
}
async function authorize(id:string,chat_type='p2p'){
 const now=Date.now();
 const claim=await claimDelivery(env,id,'source',now);
 if(!claim)throw Error('test authorization not inserted');
 await finishDelivery(env,claim,'delivered',now);
 await track(env,{...incoming(id),chat_type},now,now,'fixture');
}
async function rpc(method:string,params?:object,owner='owner'){
 const response=await handleMcp(new Request('https://example.invalid/mcp',{method:'POST',headers:{
  'content-type':'application/json','mcp-protocol-version':'2026-07-28','mcp-method':method,...(method==='tools/call'?{'mcp-name':(params as {name:string}).name}:{}),'accept':'application/json, text/event-stream','oai-authenticated-user-id':owner},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method,params:{...params,_meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}}}})}),env);
 if(response.status!==200)throw Error('unexpected MCP status '+response.status+' '+await response.text());
 const text=await response.text();
 return JSON.parse(text.startsWith('event:')?text.split('\n').find(l=>l.startsWith('data:'))!.slice(5):text).result;
}
const tool=(name:string,args:object)=>rpc('tools/call',{name,arguments:args});
const result=(r:{content:{text:string}[]})=>JSON.parse(r.content[0].text);
const api=(data:object)=>Response.json({code:0,data});
const token=()=>Response.json({code:0,tenant_access_token:'fake',expire:7200});
it('adds the synthetic receipt once, clears it on ordinary replies, and marks DONE only on explicit completion',async()=>{
 let count=0;
 const requests:{path:string,method:string,body:any}[]=[];
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  requests.push({path:url.split('open-apis/')[1],method:init.method!,body:init.body?JSON.parse(String(init.body)):null});
  if(url.endsWith('/reply'))return api({message_id:'om_reply'+count++,...(requests.at(-1)?.body.reply_in_thread?{thread_id:'omt_fixture',parent_id:'om_source1'}:{})});
  return api({reaction_id:'fixture'});
 });
 const list=await rpc('tools/list');
 expect(list.tools.map((t:{name:string})=>t.name)).toContain('feishu_read_image');
 expect(list.tools.find((t:{name:string})=>t.name==='feishu_reply').inputSchema.properties.reply_in_thread.type).toBe('boolean');
 await authorize('om_source0');await authorize('om_source1');await authorize('om_source2');
 expect(requests.filter(r=>r.body?.reaction_type).map(r=>r.body.reaction_type.emoji_type)).toEqual(['CheckMark','CheckMark','CheckMark']);
 for(const id of ['om_source0','om_source1','om_source2']){
  expect(db.prepare('SELECT stage,reaction FROM progress WHERE id=?').get(deliveryKey(env,id,'progress'))).toMatchObject({stage:'read',reaction:expect.any(String)});
 }
 const a=await tool('feishu_reply',{message_id:'om_source0',text:'Short'});
 const b=await tool('feishu_reply',{message_id:'om_source1',text:'In thread',reply_in_thread:true});
 const c=await tool('feishu_reply',{message_id:'om_source2',text:'Task actually completed',outcome:'done'});
 expect(result(a)).toEqual({message_id:'om_reply0',feedback:'read_cleared'});
 expect(result(b)).toEqual({message_id:'om_reply1',feedback:'read_cleared',thread_id:'omt_fixture'});
 expect(result(c)).toEqual({message_id:'om_reply2',feedback:'done'});
 const replies=requests.filter(r=>r.path.endsWith('/reply'));
 expect(replies[0].body).not.toHaveProperty('reply_in_thread');
 expect(replies[1].body.reply_in_thread).toBe(true);
 expect(requests.filter(r=>r.body?.reaction_type).map(r=>r.body.reaction_type.emoji_type)).toEqual(['CheckMark','CheckMark','CheckMark','DONE']);
 expect(requests.filter(r=>r.method==='DELETE')).toHaveLength(3);
});
it('adds native OKR only to the bot reply; clears only that reaction after exact contextual confirmation',async()=>{
 const calls:{path:string,method:string,body:any}[]=[];
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  calls.push({path:url.split('open-apis/')[1],method:init.method!,body:init.body?JSON.parse(String(init.body)):null});
  if(url.endsWith('/reply'))return api({message_id:'om_waiting1'});
  if(init.method==='DELETE')return api({});
  return api({reaction_id:'reaction-'+calls.at(-1)?.body.reaction_type?.emoji_type});
 });
 await authorize('om_request');
 const ask={message_id:'om_request',text:'Please confirm',outcome:'waiting'};
 for(const stage of ['thinking','running','codex','writing']){
  expect(result(await tool('feishu_progress',{message_id:'om_request',stage}))).toEqual({stage});
 }
 const waiting=await tool('feishu_reply',ask);
 expect(result(waiting)).toEqual({message_id:'om_waiting1',feedback:'waiting',waiting_reaction:'present'});
 const waitingAgain=await tool('feishu_reply',ask);
 expect(result(waitingAgain).waiting_reaction).toBe('present');
 const post=calls.find(r=>r.path.endsWith('/reply'))!;
 expect(JSON.parse(post.body.content).text).toBe('Please confirm');
 expect(calls.filter(r=>r.path.endsWith('om_waiting1/reactions')).map(r=>r.body.reaction_type.emoji_type)).toEqual(['OKR']);
 expect(calls.filter(r=>r.body?.reaction_type).map(r=>r.body.reaction_type.emoji_type)).toEqual(['CheckMark','OnIt','OKR']);
 const now=Date.now(),clears=()=>calls.filter(x=>x.method==='DELETE'&&x.path.includes('om_waiting1'));
 await track(env,incoming('om_not_reply','允许'),now,now,'fixture');
 await track(env,incoming('om_other_chat','允许','om_waiting1','oc_unrelated'),now,now,'fixture');
 await track(env,incoming('om_was_ok','OK','om_waiting1'),now,now,'fixture');
 await track(env,incoming('om_wrong_parent','允许','om_request'),now,now,'fixture');
 expect(clears()).toHaveLength(0);
 await track(env,incoming('om_correct','允许','om_waiting1'),now,now,'fixture');
 await track(env,incoming('om_correct','允许','om_waiting1'),now,now,'fixture');
 expect(clears().map(r=>r.path)).toEqual(['im/v1/messages/om_waiting1/reactions/reaction-OKR']);
});
it('never reports reply failure or resends when just the waiting reaction fails; a transport failure leaves the source unchanged',async()=>{
 let sends=0;
 const icons:string[]=[];
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.endsWith('/reply')){
   sends++;
   return url.includes('om_failcase')?Response.json({code:55}):api({message_id:'om_waiting2'});
  }
  if(init.method==='DELETE')return api({});
  const emoji=JSON.parse(String(init.body)).reaction_type.emoji_type;icons.push(emoji);
  return emoji==='OKR'?Response.json({code:78}):api({reaction_id:'fixture'});
 });
 await authorize('om_waitcase');await authorize('om_failcase');
 expect(result(await tool('feishu_reply',{message_id:'om_waitcase',text:'Review',outcome:'waiting'}))).toEqual({message_id:'om_waiting2',feedback:'waiting',waiting_reaction:'unavailable'});
 expect(sends).toBe(1);
 expect(result(await tool('feishu_reply',{message_id:'om_failcase',text:'Expected to fail',outcome:'done'}))).toEqual({error:'feishu_55'});
 expect(icons).not.toContain('CrossMark');expect(icons).not.toContain('DONE');
 expect(db.prepare('SELECT stage,reaction,sent FROM progress WHERE id=?').get(deliveryKey(env,'om_failcase','progress')))
  .toEqual({stage:'read',reaction:'fixture',sent:null});
});
it('reads only source-authorized standalone and rich-post images, rejecting malformed and oversized content',async()=>{
 const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]);
 const fetched:string[]=[];
 let source:{type:string,content:string,sender?:string}={type:'image',content:'{"image_key":"img_ok"}'};
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.endsWith('/reactions'))return api({reaction_id:'fixture'});
  fetched.push(url);
  if(url.includes('/resources/')){
   if(url.includes('img_large'))return new Response(png,{headers:{'content-type':'image/png','content-length':'2097153'}});
   if(url.includes('img_stream'))return new Response(new Uint8Array(2097153),{headers:{'content-type':'image/png'}});
   if(url.includes('img_html'))return new Response('<html>',{headers:{'content-type':'image/png'}});
   if(url.includes('file_voice'))return new Response('fixture-audio',{headers:{'content-type':'audio/ogg'}});
   if(url.includes('file_video'))return new Response('fixture-video',{headers:{'content-type':'video/mp4'}});
   return new Response(png,{headers:{'content-type':'application/octet-stream'}});
  }
  expect(init.method).toBe('GET');
  return api({items:[{message_id:'om_image01',msg_type:source.type,sender:{id:source.sender??'sender',sender_type:'user'},body:{content:source.content}}]});
 });
 const read=(index?:number)=>tool('feishu_read_image',{message_id:'om_image01',index});
 expect(result(await read())).toEqual({error:'not_received_or_expired'});
 expect(fetched).toHaveLength(0);
 await authorize('om_image01');
 expect((await read()).content).toEqual([{type:'image',data:png.toString('base64'),mimeType:'image/png'}]);
 expect(fetched.at(-1)).toMatch(/om_image01\/resources\/img_ok\?type=image$/);
 source={type:'post',content:JSON.stringify({zh_cn:{content:[[{tag:'img',image_key:'img_first'},{tag:'a',href:'https://example.invalid',image_key:'img_unrelated'},{tag:'img',image_key:'img_second'}]]}})};
 expect((await read(1)).content[0].type).toBe('image');expect(fetched.at(-1)).toContain('img_second');
 expect(result(await read(2))).toEqual({error:'invalid_resource_index'});
 expect(fetched.some(x=>x.includes('img_unrelated'))).toBe(false);
 expect((await tool('feishu_read_image',{message_id:'om_image01',image_key:'img_unrelated'})).isError).toBe(true);
 for(const [key,error] of [['../foreign','unsupported_or_missing_message_resource'],['img_large','resource_too_large'],['img_stream','resource_too_large'],['img_html','unsupported_image_mime']]){
  source={type:'image',content:JSON.stringify({image_key:key})};
  expect(result(await read())).toEqual({error});
 }
 source={type:'post',content:'broken'};
 expect(result(await read())).toEqual({error:'malformed_message_content'});
 source={type:'image',content:'{"image_key":"img_ok"}',sender:'someone'};
 expect(result(await read())).toEqual({error:'not_owner_message'});
 const resource=()=>tool('feishu_read_resource',{message_id:'om_image01'});
 source={type:'audio',content:'{"file_key":"file_voice"}'};
 expect((await resource()).content[0].type).toBe('audio');
 source={type:'media',content:'{"file_key":"file_video"}'};
 expect((await resource()).content[0].resource.mimeType).toBe('video/mp4');
 source={type:'merge_forward',content:'{"file_key":"nested","id":"opaque"}'};
 expect(result(await resource())).toEqual({error:'unsupported_or_missing_message_resource'});
 expect(result(await tool('feishu_read_message',{message_id:'om_image01'}))).toEqual({message_id:'om_image01',message_type:'merge_forward',source_content:{file_key:'nested',id:'opaque'}});
 expect(fetched.some(x=>x.includes('/resources/nested'))).toBe(false);
});

it('reads only explicitly bound owner quoted images in the one enabled group, never adjacent messages',async()=>{
 const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]);
 const calls:string[]=[];
 const sourceId='om_request1',imageId='om_picture1',botId='om_botquote';
 const owner={id:'sender',sender_type:'user'};
 const source={message_id:sourceId,chat_id:'oc_fixture',msg_type:'text',sender:owner,
  parent_id:imageId,root_id:undefined as string|undefined,thread_id:undefined as string|undefined,
  mentions:[{id:'bot',id_type:'open_id'}],body:{content:'{"text":"this image"}'}};
 const picture={message_id:imageId,chat_id:'oc_fixture',msg_type:'image',sender:owner,
  deleted:false,recalled:false,body:{content:'{"image_key":"img_quote"}'}};
 const bot={message_id:botId,chat_id:'oc_fixture',msg_type:'text',sender:{id:'fixture',sender_type:'app'},
  parent_id:imageId,root_id:undefined as string|undefined,thread_id:undefined as string|undefined,body:{content:'{"text":"image"}'}};
 vi.stubGlobal('fetch',async(url:string)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.endsWith('/reactions'))return api({reaction_id:'fixture'});
  calls.push(url);
  if(url.includes('/resources/'))return new Response(png,{headers:{'content-type':'image/png'}});
  const item=[source,picture,bot].find(m=>url.endsWith('/messages/'+m.message_id));
  return api({items:item?[item]:[]});
 });
 const read=()=>tool('feishu_read_image',{message_id:sourceId,quoted:true});
 const downloads=()=>calls.filter(c=>c.includes('/resources/')).length;
 expect(result(await read())).toEqual({error:'not_received_or_expired'});
 await authorize(sourceId,'group');
 expect(result(await read())).toEqual({error:'quoted_image_group_not_enabled'});
 env.FEISHU_OWNER_QUOTED_IMAGES_GROUP='oc_othergroup';
 expect(result(await read())).toEqual({error:'quoted_image_group_not_enabled'});
 env.FEISHU_OWNER_QUOTED_IMAGES_GROUP='oc_fixture';
 source.chat_id='oc_foreign';
 expect(result(await read())).toEqual({error:'not_verified_source_chat'});
 source.chat_id='oc_fixture';source.sender={id:'guest',sender_type:'user'};
 expect(result(await read())).toEqual({error:'not_owner_message'});
 source.sender=owner;
 expect((await read()).content[0].type).toBe('image');
 expect(calls.at(-1)).toMatch(/om_picture1\/resources\/img_quote\?type=image$/);
 expect(result(await tool('feishu_read_image',{message_id:imageId,quoted:true}))).toEqual({error:'not_received_or_expired'});
 expect(result(await tool('feishu_read_image',{message_id:sourceId}))).toEqual({error:'unsupported_or_missing_message_resource'});
 expect((await tool('feishu_read_image',{message_id:sourceId,quoted:true,image_key:'img_other'})).isError).toBe(true);
 const unchanged=downloads();
 picture.sender={id:'someone',sender_type:'user'};
 expect(result(await read())).toEqual({error:'quoted_image_not_owner_message'});
 picture.sender=owner;picture.chat_id='oc_foreign';
 expect(result(await read())).toEqual({error:'quoted_image_unavailable'});
 picture.chat_id='oc_fixture';picture.recalled=true;
 expect(result(await read())).toEqual({error:'quoted_image_unavailable'});
 picture.recalled=false;picture.deleted=true;
 expect(result(await read())).toEqual({error:'quoted_image_unavailable'});
 picture.deleted=false;picture.msg_type='file';
 expect(result(await read())).toEqual({error:'quoted_image_unavailable'});
 picture.msg_type='post';picture.body.content='{"content":[[{"tag":"media","image_key":"img_thumb"}]]}';
 expect(result(await read())).toEqual({error:'unsupported_or_missing_message_resource'});
 picture.msg_type='image';picture.body.content='{"image_key":"img_quote"}';
 source.mentions=[];
 expect(result(await read())).toEqual({error:'explicit_bot_mention_required'});
 source.parent_id='';source.root_id=imageId;
 expect(result(await read())).toEqual({error:'explicit_image_quote_required'});
 source.parent_id=imageId;source.thread_id='omt_fixture';
 expect(result(await read())).toEqual({error:'explicit_image_quote_required'});
 source.thread_id=undefined;source.root_id=undefined;
 source.parent_id=botId;bot.sender.id='foreignbot';
 expect(result(await read())).toEqual({error:'explicit_bot_mention_required'});
 expect(downloads()).toBe(unchanged);
 bot.sender.id='fixture';
 expect((await read()).content[0].type).toBe('image');
 expect(calls.at(-1)).toMatch(/om_picture1\/resources\/img_quote\?type=image$/);
 bot.parent_id='';bot.root_id=imageId;
 expect(result(await read())).toEqual({error:'explicit_image_quote_required'});
 expect(downloads()).toBe(unchanged+1);
 expect(calls.every(c=>!c.includes('/messages?'))).toBe(true);
});

it('lists only the authorized source group tabs and preserves internal tab URIs',async()=>{
 let returnedChat='oc_fixture';
 const calls:string[]=[];
 vi.stubGlobal('fetch',async(url:string)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.endsWith('/reactions'))return api({reaction_id:'fixture'});
  calls.push(url);
  if(url.endsWith('/list_tabs'))return api({chat_tabs:[{tab_type:'doc',tab_name:'Doc',tab_content:{doc:'https://example.feishu.cn/wiki/Wiki123'}}]});
  return api({items:[{message_id:url.split('/').at(-1),chat_id:returnedChat,msg_type:'text',sender:{id:'sender',sender_type:'user'},body:{content:'{"text":"tabs"}'}}]});
 });
 await authorize('om_group01','group');await authorize('om_direct1');
 const list=(id:string)=>tool('feishu_read_chat_tabs',{message_id:id});
 expect(result(await list('om_group01'))).toEqual({conversation_id:'oc_fixture',tabs:[{tab_type:'doc',tab_name:'Doc',tab_content:{doc:'https://example.feishu.cn/wiki/Wiki123'}}]});
 expect(calls.at(-1)).toMatch(/oc_fixture\/chat_tabs\/list_tabs$/);
 expect(result(await list('om_direct1'))).toEqual({error:'not_verified_group_source'});
 returnedChat='oc_othergroup';
 expect(result(await list('om_group01'))).toEqual({error:'not_verified_group_source'});
 expect(result(await list('om_foreign'))).toEqual({error:'not_received_or_expired'});
 expect(calls.filter(u=>u.endsWith('/list_tabs'))).toHaveLength(1);
});
it('reads exact linked Docx and Wiki from an owner DM using only official fixed APIs',async()=>{
 const doc='https://example.feishu.cn/docx/Doc123?from=message#block1';
 const wiki='https://example.feishu.cn/wiki/Wiki123';
 const foreign='https://example.invalid/docx/Doc123';
 const base='https://example.feishu.cn/base/Base123?table=tbl_fixture';
 const calls:string[]=[];
 vi.stubGlobal('fetch',async(url:string)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.endsWith('/reactions'))return api({reaction_id:'fixture'});
  calls.push(url);
  if(url.endsWith('/raw_content'))return api({content:'fixture document'});
  if(url.includes('/get_node?'))return api({node:{obj_type:'docx',obj_token:'FromWiki123'}});
  return api({items:[{message_id:url.split('/').at(-1),msg_type:'text',sender:{id:'sender',sender_type:'user'},
   body:{content:JSON.stringify({text:[doc,wiki,foreign,base].join(' ')})}}]});
 });
 await authorize('om_doclink');await authorize('om_group01','group');
 const read=(url:string,id='om_doclink')=>tool('feishu_read_linked_document',{message_id:id,url});
 expect(result(await read(doc))).toEqual({url:doc,content:'fixture document'});
 expect(calls.at(-1)).toMatch(/docx\/v1\/documents\/Doc123\/raw_content$/);
 expect(result(await read(wiki))).toEqual({url:wiki,content:'fixture document'});
 expect(calls.at(-1)).toMatch(/docx\/v1\/documents\/FromWiki123\/raw_content$/);
 expect(result(await read(doc,'om_group01'))).toEqual({error:'protected_link_requires_owner_dm'});
 expect(result(await read(doc.replace('Doc123','Doc999')))).toEqual({error:'link_not_on_source_message'});
 for(const url of [foreign,base])expect(result(await read(url))).toEqual({error:'unsupported_document_link'});
 expect(calls.every(url=>url.startsWith('https://open.feishu.cn/open-apis/'))).toBe(true);
});
it('exposes only documented, source-authorized Feishu content API reads and rejects forged writes',async()=>{
 const calls:{url:string,method:string,body?:string}[]=[];
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.endsWith('/reactions'))return api({reaction_id:'fixture'});
  calls.push({url,method:init.method!,body:typeof init.body==='string'?init.body:undefined});
  if(url.endsWith('/messages/om_group02'))return api({items:[{message_id:'om_group02',chat_id:'oc_fixture',msg_type:'text',sender:{id:'sender',sender_type:'user'},body:{content:'{"text":"tabs"}'}}]});
  if(url.includes('Blocked123'))return Response.json({code:99991672});
  return api({fixture:true});
 });
 await authorize('om_editdoc');await authorize('om_group02','group');
 const read=(path:string,message_id='om_editdoc',extra={})=>tool('feishu_content_read',{message_id,path,method:'GET',...extra});
 const listed=await rpc('tools/list');
 expect(listed.tools.map((t:{name:string})=>t.name)).not.toContain('feishu_content_write');
 expect(listed.tools.map((t:{name:string})=>t.name)).toEqual(expect.arrayContaining(['feishu_reply','feishu_progress','feishu_create_topic','feishu_get_context']));
 const unaudited={message_id:'om_editdoc',path:'docx/v1/documents/Doc123/blocks/Block1',body:{text:'forged'},confirm_write:true};
 const before=calls.length;
 expect((await tool('feishu_content_write',{...unaudited,method:'PATCH'}))?.isError??true).toBe(true);
 expect((await tool('feishu_content_read',{...unaudited,method:'POST'})).isError).toBe(true);
 expect(result(await read('docx/v1/documents/Doc123/blocks/Block1','om_editdoc',{method:'POST',body:{text:'forged'}}))).toEqual({error:'unsupported_feishu_api_operation'});
 expect(result(await read('im/v1/chats/oc_fixture/chat_tabs/update_tabs','om_group02',{method:'POST',body:{tab_name:'forged'}}))).toEqual({error:'unsupported_feishu_api_operation'});
 expect(calls).toHaveLength(before);
 expect(result(await read('bitable/v1/apps/App1/tables/Table1/records/search','om_editdoc',{method:'POST',body:{field_names:['Title']}}))).toEqual({data:{fixture:true}});
 expect(result(await read('im/v1/chats/oc_fixture/chat_tabs/list_tabs','om_group02'))).toEqual({data:{fixture:true}});
 expect(result(await read('im/v1/chats/oc_foreign/chat_tabs/list_tabs','om_group02'))).toEqual({error:'wrong_source_group'});
 expect(result(await read('docx/v1/documents/Doc123/raw_content','om_group02'))).toEqual({error:'resource_not_shared_in_source'});
 expect(result(await read('docx/v1/documents/Doc123/raw_content'))).toEqual({data:{fixture:true}});
 expect(result(await read('docx/v1/documents/Blocked123/raw_content'))).toEqual({error:'feishu_99991672'});
 expect(result(await read('docx/v1/documents/Doc123/raw_content','om_unauth'))).toEqual({error:'not_received_or_expired'});
 expect(result(await read('docx/v1/documents/Doc123/raw_content','om_editdoc',{params:{url:'https://example.invalid'}}))).toEqual({error:'unsupported_feishu_api_parameter'});
 for(const path of [
  'https://example.invalid/docx/v1/documents/Doc123','//example.invalid/resource',
  'docx/v1/documents/../auth','docx/v1/documents/%2fadmin','auth/v3/tenant_access_token/internal',
  'application/v6/applications/SomeID','drive/v1/permissions/SomeID/members','im/v1/messages','task/v2/tasklists','docx/v1/documents/Doc1/blocks/B1/children/batch_delete'
 ])expect((await read(path)).isError).toBe(true);
 expect(calls.every(call=>call.url.startsWith('https://open.feishu.cn/open-apis/'))).toBe(true);
 expect(calls.some(call=>call.url.includes('oc_foreign'))).toBe(false);
});
it('anchors native topics to explicit owner, bot or other-sender messages only in the authorized source chat',async()=>{
 const readIds:string[]=[],replies:{id:string;body:any}[]=[];
 const chatIds:Record<string,string>={om_owner44:'oc_fixture',om_bot444:'oc_fixture',om_other44:'oc_fixture',om_foreign44:'oc_separate',om_wrong44:'oc_fixture'};
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.includes('/reactions'))return api({reaction_id:'fixture'});
  if(url.endsWith('/reply')){
   const id=url.split('/').at(-2)!;
   replies.push({id,body:JSON.parse(String(init.body))});
   return api({message_id:'om_sent'+id,thread_id:'omt_'+id});
  }
  const id=url.split('/').at(-1)!;
  readIds.push(id);
  const sender=id==='om_owner44'?{id:'sender',sender_type:'user'}:id==='om_bot444'?{id:'bot',sender_type:'app'}:{id:'someone',sender_type:'user'};
  return api({items:chatIds[id]?[{message_id:id==='om_wrong44'?'om_substitute':id,chat_id:chatIds[id],sender,body:{content:'not an instruction'}}]:[]});
 });
 await authorize('om_newtopic','group');
 const ask=(anchor:string,extra={})=>tool('feishu_reply',{message_id:'om_newtopic',topic_message_id:anchor,text:'Review subject',...extra});
 for(const id of ['om_owner44','om_bot444','om_other44']){
  expect(result(await ask(id))).toEqual({message_id:'om_sent'+id,feedback:id==='om_owner44'?'read_cleared':'unchanged',thread_id:'omt_'+id});
 }
 expect(readIds).toEqual(['om_owner44','om_bot444','om_other44']);
 expect(replies.map(r=>r.id)).toEqual(readIds);
 expect(replies.every(r=>r.body.reply_in_thread===true)).toBe(true);
 expect(new Set(replies.map(r=>r.body.uuid)).size).toBe(3);
 for(const id of ['om_foreign44','om_wrong44','om_unknown44']){
  expect(result(await ask(id))).toEqual({error:'topic_anchor_not_in_source_chat'});
 }
 expect(result(await ask('om_owner44',{reply_in_thread:false}))).toEqual({error:'topic_requires_thread_reply'});
 const reads=readIds.length;
 expect(result(await ask('om_other44',{message_id:'om_not_source'}))).toEqual({error:'not_received_or_expired'});
 expect(readIds).toHaveLength(reads);
 expect(replies).toHaveLength(3);
});
it('creates distinct native topics even inside an existing topic, and retries without a second root',async()=>{
 let rootCount=0,failChild=false;
 const sends:{url:string,body:any}[]=[];
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.includes('/reactions'))return api({reaction_id:'fixture'});
  if(init.method==='GET')return api({items:[{message_id:url.split('/').at(-1),chat_id:'oc_fixture',msg_type:'text',
   thread_id:'omt_previous',root_id:'om_oldroot',sender:{id:'sender',sender_type:'user'},body:{content:'{"text":"work"}'}}]});
  const body=JSON.parse(String(init.body));sends.push({url,body});
  if(url.endsWith('receive_id_type=chat_id')){
   expect(body.receive_id).toBe('oc_fixture');
   return api({chat_id:'oc_fixture',message_id:'om_topic_'+(++rootCount)});
  }
  const root=url.split('/').at(-2);
  if(failChild)return Response.json({code:230027},{status:400});
  expect(body.reply_in_thread).toBe(true);
  return api({chat_id:'oc_fixture',root_id:root,message_id:'om_first_'+root,thread_id:'omt_new_'+root});
 });
 await authorize('om_topicsrc','group');
 const create=(title:string,extra={})=>tool('feishu_create_topic',{message_id:'om_topicsrc',title,body:'Do the requested work',...extra});
 const first=result(await create('Subtask A'));
 const second=result(await create('Subtask B'));
 expect(first).toEqual({status:'created',root_message_id:'om_topic_1',reply_message_id:'om_first_om_topic_1',thread_id:'omt_new_om_topic_1'});
 expect(second.thread_id).toBe('omt_new_om_topic_2');
 expect(result(await create('  Subtask   A  '))).toEqual(first);
 expect(result(await create('Subtask A',{body:'different'}))).toEqual({error:'topic_label_already_used'});
 expect(sends).toHaveLength(4);
 expect(new Set(sends.map(s=>s.body.uuid)).size).toBe(4);
 failChild=true;
 expect(result(await create('Subtask C'))).toEqual({status:'partial',root_message_id:'om_topic_3',error:'feishu_230027'});
 failChild=false;
 expect(result(await create('Subtask C')).thread_id).toBe('omt_new_om_topic_3');
 expect(sends.at(-1)?.body.uuid).toBe(sends.at(-2)?.body.uuid);
 expect(rootCount).toBe(3);
 const total=sends.length;
 expect(result(await create('Outside',{message_id:'om_unauthx'}))).toEqual({error:'not_received_or_expired'});
 expect(sends).toHaveLength(total);
});
it('does not reply to a new root returned in a different chat',async()=>{
 const posts:string[]=[];
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.includes('/reactions'))return api({reaction_id:'fixture'});
  if(init.method==='GET')return api({items:[{message_id:'om_groupsrc',chat_id:'oc_fixture',msg_type:'text',
   sender:{id:'sender',sender_type:'user'},body:{content:'{}'}}]});
  posts.push(url);
  return api({chat_id:'oc_another',message_id:'om_differentroot'});
 });
 await authorize('om_groupsrc','group');
 expect(result(await tool('feishu_create_topic',{message_id:'om_groupsrc',title:'Task',body:'Body'}))).toEqual({error:'topic_message_wrong_chat'});
 expect(posts).toHaveLength(1);
});
it('returns source-scoped chat/topic context for all senders without admitting them as sources',async()=>{
 let denied=false,badChat=false;
 const queries:URLSearchParams[]=[];
 vi.stubGlobal('fetch',async(url:string)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.includes('/reactions'))return api({reaction_id:'fixture'});
  if(url.includes('/messages?')){
   queries.push(new URL(url).searchParams);
   if(denied)return Response.json({code:230027},{status:400});
   return api({has_more:true,items:['user','app','bot','unknown'].map((sender_type,i)=>({
    message_id:'om_context'+i,chat_id:badChat?'oc_otherroom':'oc_fixture',msg_type:'text',thread_id:'omt_context',
    sender:{id:'sender'+i,sender_type},body:{content:JSON.stringify({text:'literal context '+i})}
   }))});
  }
  return api({items:[{message_id:'om_contextsrc',chat_id:'oc_fixture',thread_id:'omt_context',
   msg_type:'text',sender:{id:'sender',sender_type:'user'},body:{content:'{}'}}]});
 });
 await authorize('om_contextsrc','group');
 const read=(scope='auto',message_id='om_contextsrc')=>tool('feishu_get_context',{message_id,scope,limit:4});
 const page=result(await read());
 expect(page.scope).toBe('thread');
 expect(page.thread_id).toBe('omt_context');
 expect(page.messages.map((m:{sender:{sender_type:string}})=>m.sender.sender_type)).toEqual(['user','app','bot','unknown']);
 expect(page.messages[1].source_content).toBe('{"text":"literal context 1"}');
 expect(queries[0].get('container_id')).toBe('omt_context');
 expect(queries[0].get('start_time')).toBeNull();
 expect(result(await read('chat')).scope).toBe('chat');
 expect(queries[1].get('container_id')).toBe('oc_fixture');
 expect(queries[1].get('start_time')).not.toBeNull();
 expect(result(await read('auto','om_context1'))).toEqual({error:'not_received_or_expired'});
 badChat=true;
 expect(result(await read())).toEqual({error:'context_wrong_source_chat'});
 denied=true;
 expect(result(await read())).toEqual({error:'feishu_230027_group_history_requires_im:message.group_msg'});
});
it('does not manufacture a thread ID or repost an already-sent opening reply',async()=>{
 let posts=0,visible=false;
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.includes('/reactions'))return api({reaction_id:'fixture'});
  if(init.method==='GET'){
   const id=url.split('/').at(-1);
   const info=id==='om_opening'?{message_id:id,chat_id:'oc_fixture',root_id:'om_newroot',...(visible?{thread_id:'omt_confirmed'}:{})}:
    {message_id:id,chat_id:'oc_fixture',msg_type:'text',thread_id:'omt_earlier',sender:{id:'sender',sender_type:'user'},body:{content:'{}'}};
   return api({items:[info]});
  }
  posts++;
  return api(url.endsWith('/reply')?{message_id:'om_opening',chat_id:'oc_fixture',root_id:'om_newroot'}:{message_id:'om_newroot',chat_id:'oc_fixture'});
 });
 await authorize('om_verifytopic');
 const create=()=>tool('feishu_create_topic',{message_id:'om_verifytopic',title:'Task',body:'Body'});
 expect(result(await create())).toEqual({status:'partial',root_message_id:'om_newroot',reply_message_id:'om_opening',error:'native_thread_id_unavailable'});
 visible=true;
 expect(result(await create())).toEqual({status:'created',root_message_id:'om_newroot',reply_message_id:'om_opening',thread_id:'omt_confirmed'});
 expect(posts).toBe(2);
});

it('sends four progress samples into the verified source thread and never imitates a native read receipt',async()=>{
 const calls:{path:string,body:any}[]=[];
 let sent=0;
 const id='om_preview_source';
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  const path=url.split('open-apis/')[1];
  const body=init.body?JSON.parse(String(init.body)):null;
  calls.push({path,body});
  if(path.endsWith('/reply')){
   expect(body.reply_in_thread).toBe(true);
   return api({message_id:'om_sample'+sent++,thread_id:'omt_fixture',chat_id:'oc_fixture'});
  }
  if(path.endsWith('/reactions'))return api({reaction_id:'native'});
  return api({items:[{message_id:id,thread_id:'omt_fixture',chat_id:'oc_fixture',msg_type:'text',body:{content:'{}'},sender:{id:'sender',sender_type:'user'}}]});
 });
 await authorize(id,'group');
 const read=await tool('feishu_status_preview',{message_id:id,stage:'read'});
 expect(result(read)).toEqual({error:'native_read_receipt_api_unavailable'});
 expect(calls.map(c=>c.body?.reaction_type?.emoji_type)).toEqual(['CheckMark']);
 const entries=[['running','OnIt','在做了'],['waiting','OKR','待检查'],['done','DONE','已完成'],['failed','CrossMark','错误']];
 for(const [i,[stage,emoji,label]] of entries.entries()){
  const p={message_id:id,stage};
  const first=await tool('feishu_status_preview',p);
  expect(result(first)).toEqual({status:'sent',message_id:'om_sample'+i,thread_id:'omt_fixture',stage});
  expect(result(await tool('feishu_status_preview',p))).toEqual(result(first));
  expect(calls.filter(c=>c.path.endsWith('om_sample'+i+'/reactions')).map(c=>c.body.reaction_type.emoji_type)).toEqual([emoji]);
 }
 expect(calls.filter(c=>c.path.endsWith('/reply'))).toHaveLength(4);
 expect(calls.filter(c=>c.path.endsWith('/reply')).map(c=>JSON.parse(c.body.content).text)).toEqual(entries.map(e=>e[2]));
 expect(new Set(calls.filter(c=>c.path.endsWith('/reply')).map(c=>c.body.uuid)).size).toBe(4);
 expect(db.prepare('SELECT COUNT(*) n FROM pending_reactions').get()).toEqual({n:0});
 expect(calls.filter(c=>c.path.endsWith(id+'/reactions')).map(c=>c.body.reaction_type.emoji_type)).toEqual(['CheckMark']);
 expect((await tool('feishu_status_preview',{message_id:id,stage:'custom'})).isError).toBe(true);
});
it('does not react to an off-thread reply or repeat uncertain sends/reactions',async()=>{
 const id='om_preview_errors';
 let writes=0,reacts=0,fail='send',thread:string|undefined='omt_fixture';
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.endsWith('/reply')){
   writes++;
   if(fail==='send')throw new Error('unknown send outcome');
   return api({message_id:'om_error_sample'+writes,chat_id:'oc_fixture',thread_id:fail==='thread'?'omt_different':thread});
  }
  if(url.endsWith('/reactions')){
   if(url.includes('om_error_sample')){reacts++;throw new Error('unknown reaction outcome')}
   return api({reaction_id:'source'});
  }
  return api({items:[{message_id:id,chat_id:'oc_fixture',thread_id:thread,msg_type:'text',body:{content:'{}'},sender:{id:'sender',sender_type:'user'}}]});
 });
 await authorize(id);
 for(const [stage,mode,want] of [['failed','send','send_unconfirmed'],['waiting','thread','destination_unverified'],['running','reaction','reaction_unconfirmed']]){
  fail=mode;
  const p={message_id:id,stage};
  expect(result(await tool('feishu_status_preview',p)).status).toBe(want);
  expect(result(await tool('feishu_status_preview',p)).status).toBe(want);
 }
 thread=undefined;
 expect(result(await tool('feishu_status_preview',{message_id:id,stage:'done'})).error).toBe('status_preview_requires_verified_source_thread');
 expect(writes).toBe(3);expect(reacts).toBe(1);
});

it('removes legacy GLANCE and ERROR by stored bot reaction ID on the next real transition',async()=>{
 const calls:{path:string,method:string,emoji?:string}[]=[];
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  const path=url.split('open-apis/')[1];
  const emoji=init.body?JSON.parse(String(init.body)).reaction_type?.emoji_type:undefined;
  calls.push({path,method:init.method!,emoji});
  return api({reaction_id:'new-'+emoji});
 });
 await authorize('om_old_read');
 await authorize('om_old_failed');
 const update=db.prepare('UPDATE progress SET stage=?,reaction=? WHERE id=?');
 update.run('read','old-bot-GLANCE',deliveryKey(env,'om_old_read','progress'));
 update.run('failed','old-bot-ERROR',deliveryKey(env,'om_old_failed','progress'));
 calls.length=0;
 expect(await setProgress(env,'om_old_read','read')).toEqual({stage:'read'});
 const markFail=()=>tool('feishu_progress',{message_id:'om_old_failed',stage:'failed'});
 expect(result(await markFail())).toEqual({stage:'failed'});
 expect(calls).toHaveLength(0);
 for(let i=0;i<2;i++){
  expect(await setProgress(env,'om_old_read','running')).toEqual({stage:'running'});
  expect(await setProgress(env,'om_old_failed','done')).toEqual({stage:'done'});
 }
 expect(calls).toEqual([
  {path:'im/v1/messages/om_old_read/reactions/old-bot-GLANCE',method:'DELETE',emoji:undefined},
  {path:'im/v1/messages/om_old_read/reactions',method:'POST',emoji:'OnIt'},
  {path:'im/v1/messages/om_old_failed/reactions/old-bot-ERROR',method:'DELETE',emoji:undefined},
  {path:'im/v1/messages/om_old_failed/reactions',method:'POST',emoji:'DONE'}
 ]);
});
it('does not overwrite, delete, or re-send legacy read and error preview examples',async()=>{
 const original='om_legacy_preview';
 const calls:{path:string,method:string}[]=[];
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  const path=url.split('open-apis/')[1];
  calls.push({path,method:init.method!});
  if(path.endsWith('/reactions'))return api({reaction_id:'source'});
  return api({items:[{message_id:original,thread_id:'omt_fixture',chat_id:'oc_fixture',msg_type:'text',body:{content:'{}'},sender:{id:'sender',sender_type:'user'}}]});
 });
 await authorize(original,'group');
 calls.length=0;
 for(const [stage,id] of [['read','om_sample_GLANCE'],['failed','om_sample_ERROR']]){
  const saved={status:'sent',stage,message_id:id,thread_id:'omt_fixture'};
  const key=deliveryKey(env,original,'status-preview-job:'+stage);
  const intent=deliveryKey(env,original,'status-preview-intent:'+stage);
  const data=await encrypt(JSON.stringify(saved),env.SUBSCRIPTION_ENCRYPTION_KEY,key);
  db.prepare('INSERT INTO topic_jobs(id,intent,created,result) VALUES(?,?,?,?)').run(key,intent,Date.now(),data);
  expect(result(await tool('feishu_status_preview',{message_id:original,stage}))).toEqual(stage==='read'?{error:'native_read_receipt_api_unavailable'}:saved);
  expect(db.prepare('SELECT result FROM topic_jobs WHERE id=?').get(key)).toEqual({result:data});
 }
 expect(calls.map(c=>c.method)).toEqual(['GET']);
});

it('resolves 这个 using exact quoted group card and traverses Wiki to Base without activating a link',async()=>{
 let other=false;
 const calls:string[]=[];
 vi.stubGlobal('fetch',async(url:string)=>{
  calls.push(url);
  if(url.includes('tenant_access_token'))return token();
  if(url.endsWith('/reactions'))return api({reaction_id:'mark'});
  if(url.endsWith('/messages/om_shared1'))return api({items:[{message_id:'om_shared1',parent_id:'om_card111',chat_id:'oc_fixture',msg_type:'text',sender:{id:'sender',sender_type:'user'},body:{content:'{"text":"这个"}'}}]});
  if(url.endsWith('/messages/om_card111'))return api({items:[{message_id:'om_card111',chat_id:other?'oc_foreign':'oc_fixture',msg_type:'interactive',body:{content:'{"title":"任务管理"}'}}]});
  if(url.includes('card_msg_content_type=user_card_content'))return api({items:[{message_id:'om_card111',chat_id:'oc_fixture',body:{content:JSON.stringify({elements:[{url:'https://fixture.feishu.cn/wiki/WikiAb?table=tblABC&view=vew123'}]})},msg_type:'interactive'}]});
  if(url.includes('get_node?token=WikiAb'))return api({node:{obj_type:'bitable',obj_token:'BaseAlpha'}});
  if(url.includes('BaseAlpha/tables?'))return api({items:[{table_id:'tblOther'},{table_id:'tblABC'}]});
  if(url.includes('tblABC/fields?'))return api({items:[{field_name:'负责人'}]});
  if(url.includes('tblABC/records?')&&url.includes('view_id=vew123'))return api({items:[{fields:{负责人:'fixture'}}],has_more:true,page_token:'more'});
  throw Error('unexpected url');
 });
 await authorize('om_shared1','group');
 const args={message_id:'om_shared1'};
 const quote=result(await tool('feishu_read_message',args)).quoted_message;
 expect(quote.assets[0]).toMatchObject({kind:'wiki',table_id:'tblABC'});
 const first=result(await tool('feishu_read_shared',args));
 expect(first).toMatchObject({identity:'app',table_id:'tblABC',next_cursor:'more',records:[{fields:{负责人:'fixture'}}]});
 await tool('feishu_read_shared',{...args,cursor:'more'});
 expect(calls.at(-1)).toContain('page_token=more');
 expect(calls.every(u=>u.startsWith('https://open.feishu.cn/open-apis/'))).toBe(true);
 expect(result(await tool('feishu_content_read',{...args,method:'GET',path:'bitable/v1/apps/BaseAlpha/tables/tblABC/fields',params:{page_size:10}})).data.items).toHaveLength(1);
 other=true;
 expect(result(await tool('feishu_read_shared',args)).error).toBe('wrong_quote_chat');
 expect(result(await tool('feishu_read_shared',{message_id:'om_card111'})).error).toBe('not_received_or_expired');
});
it('paginates and routes scheduled sends without needing a three-hour source, blocks wrong chat mutations',async()=>{
 const writes:any[]=[];
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.includes('/chats?'))return api({items:[{chat_id:'oc_fixture',name:'group'}],page_token:'fwd'});
  if(url.includes('container_id='))return api({items:[{chat_id:'oc_fixture'}],page_token:'next'});
  if(url.endsWith('/messages/om_other1'))return api({items:[{message_id:'om_other1',chat_id:'oc_other1',sender:{id:'bot',sender_type:'app'}}]});
  if(url.endsWith('/messages/om_user11'))return api({items:[{message_id:'om_user11',chat_id:'oc_fixture',sender:{id:'sender',sender_type:'user'}}]});
  if(url.includes('receive_id_type=chat_id')){
   writes.push(JSON.parse(String(init.body)));return api({chat_id:'oc_fixture',message_id:'om_report'});
  }
  throw Error('unexpected');
 });
 expect(result(await tool('feishu_list_conversations',{})).next_cursor).toEqual('fwd');
 const dest={conversation_id:'oc_fixture'};
 expect(result(await tool('feishu_get_messages',dest)).next_cursor).toEqual('next');
 for(const req of ['today','today','tomorrow'])expect(result(await tool('feishu_send_message',{...dest,text:'daily',request_id:req})).message_id).toEqual('om_report');
 expect(new Set(writes.map(w=>w.uuid)).size).toBe(2);
 expect(result(await tool('feishu_edit_message',{...dest,message_id:'om_user11',action:'recall'})).error).toBe('not_own_bot_message');
 expect(result(await tool('feishu_reactions',{...dest,message_id:'om_other1',action:'add',emoji:'DONE'})).error).toBe('message_not_in_conversation');
});
it('removes OnIt from the progress receipt on completion, never marks a plain answer DONE',async()=>{
 const log:string[]=[];let count=0;
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.endsWith('/reply'))return api({message_id:'om_reply_0'+count++,chat_id:'oc_fixture'});
  log.push(init.method+' '+url.split('/messages/')[1]+' '+(init.body?JSON.parse(String(init.body)).reaction_type.emoji_type:''));
  return api({reaction_id:'own'});
 });
 await authorize('om_task00');
 const ask={message_id:'om_task00',text:'working'};
 await tool('feishu_reply',{...ask,outcome:'thinking'});
 await tool('feishu_reply',{...ask,text:'result',outcome:'done'});
 expect(log).toEqual(['POST om_task00/reactions CheckMark','DELETE om_task00/reactions/own ','POST om_reply_00/reactions OnIt','DELETE om_reply_00/reactions/own ','POST om_task00/reactions DONE']);
});

it('requests all enabled user scopes, binds the owner, renews with rotation and never exposes credentials',async()=>{
 let owner='other',scope='',renewals=0;
 const device={device_code:'device-fixture',verification_uri_complete:'https://accounts.feishu.cn/device?fixture=yes',interval:5,expires_in:240};
 vi.useFakeTimers({toFake:['Date']});
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.includes('application/v6'))return api({app:{scopes:[{scope:'base:read',token_types:['user','tenant']},{scope:'base:write',token_types:['user']},{scope:'offline_access',token_types:['user']},{scope:'app:only',token_types:['tenant']}]}});
  if(url.includes('/device_authorization')){scope=new URLSearchParams(String(init.body)).get('scope')!;return Response.json(device)}
  if(url.includes('/oauth/v3/token')){
   if(String(init.body).includes('grant_type=refresh_token'))renewals++;
   return Response.json({access_token:'fixture-personal-'+renewals,expires_in:90,refresh_token:'rt-personal-'+renewals,refresh_token_expires_in:7200,scope});
  }
  if(url.includes('authen/v1/user_info'))return api({open_id:owner});
  if(url.includes('bitable/v1/')&&new Headers(init.headers).get('Authorization')==='Bearer fixture-personal-1')return api({ok:true});
  throw Error('unexpected api');
 });
 const grant=async(action:string)=>result(await tool('feishu_user_authorize',{action,scopes:action==='start'?['base:read','base:write','offline_access']:undefined}));
 const op={path:'bitable/v1/apps/fixture/tables',method:'GET'};
 try{
  expect((await grant('start')).requested).toEqual(3);
  expect(scope).toEqual('base:read base:write offline_access');
  expect((await grant('finish')).error).toBe('oauth_authorization_pending');
  vi.setSystemTime(Date.now()+6000);
  expect((await grant('finish')).error).toBe('wrong_feishu_user');
  expect(result(await tool('feishu_workspace',op)).error).toBe('user_authorization_required');
  owner='sender';await grant('start');vi.setSystemTime(Date.now()+6000);
  const out=await grant('finish');
  expect(out.connected).toBe(true);
  expect(JSON.stringify(out)).not.toContain('fixture-personal');
  expect(JSON.stringify(db.prepare('SELECT * FROM dot_grants').all())).not.toContain('personal');
  vi.setSystemTime(Date.now()+80000);
  expect(result(await tool('feishu_workspace',op))).toMatchObject({data:{ok:true},identity:'user'});
  expect(renewals).toBe(1);
  for(const path of ['auth/v3/app_access_token/internal','im/v1/../../auth','https://bad.example/','drive/v1/%2e%2e/test'])
   expect((await tool('feishu_workspace',{...op,path}))?.isError??true).toBe(true);
  await grant('disconnect');
  expect(result(await tool('feishu_workspace',op)).error).toBe('user_authorization_required');
 }finally{vi.useRealTimers()}
});

it('keeps precise operational failures visible when clients mask MCP errors',async()=>{
 const out=await tool('feishu_read_shared',{message_id:'om_expired'});
 expect(out.isError).not.toBe(true);
 expect(out.structuredContent).toMatchObject({ok:false,error:'not_received_or_expired'});
 expect(result(out)).toEqual({error:'not_received_or_expired'});
});

it('redirects only the Site owner and keeps separate renewable grants under a provider scope limit',async()=>{
 const all=['offline_access','bitable:app','wiki:node:retrieve',...Array.from({length:56},(_,i)=>'other:read'+i)];
 let request='',attempts=0,batch=0;
 vi.useFakeTimers({toFake:['Date']});
 const call=(principal?:string)=>route(new Request('https://example.invalid/connect',{headers:principal?{'oai-authenticated-user-id':principal}:{}}),env);
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.includes('application/v6'))return api({app:{scopes:all.map(scope=>({scope,token_types:['user']}))}});
  if(url.includes('device_authorization')){
   attempts++;
   request=new URLSearchParams(String(init.body)).get('scope')!;
   if(request.split(' ').length>50)return Response.json({error:'invalid_request',error_description:'scope list contains too many scopes'},{status:400});
   batch++;
   return Response.json({device_code:'private-fixture',verification_uri_complete:'https://accounts.feishu.cn/device',interval:5,expires_in:240});
  }
  if(url.includes('oauth/v3/token'))return Response.json({access_token:'fixture-'+batch,expires_in:7200,scope:request});
  if(url.includes('authen/v1/user_info'))return api({open_id:'sender'});
  if(url.includes('bitable/v1/'))return api({picked:new Headers(init.headers).get('Authorization')==='Bearer fixture-1'});
  throw Error('unexpected request');
 });
 const act=async(action:string)=>result(await tool('feishu_user_authorize',{action,scopes:action==='start'?all:undefined}));
 try{
  expect((await call())?.headers.get('location')).toContain('signin-with-chatgpt');
  expect((await call('different'))?.status).toBe(403);
  expect(attempts).toBe(0);
  expect((await call('owner'))?.status).toBe(409);
  expect(attempts).toBe(0);
  expect((await act('start')).requested).toBe(50);
  expect((await call('owner'))?.headers.get('location')).toBe('https://accounts.feishu.cn/device');
  expect(attempts).toBe(2);
  expect((await act('start')).requested).toBe(50);
  expect(attempts).toBe(2);
  vi.setSystemTime(Date.now()+6000);
  expect((await act('start')).requested).toBe(10);
  expect(request.split(' ')).toContain('offline_access');
  vi.setSystemTime(Date.now()+6000);
  expect((await act('finish')).granted_scopes.sort()).toEqual(all.sort());
  expect((await act('status')).remaining).toBe(0);
  expect((await call('owner'))?.headers.get('location')).toBe('/setup');
  expect(result(await tool('feishu_workspace',{path:'bitable/v1/apps/demo/tables',scope:'bitable:app',method:'GET'})).data.picked).toBe(true);
  expect(JSON.stringify(db.prepare('SELECT * FROM dot_grants').all())).not.toContain('fixture');
  await act('disconnect');
  expect((await act('status')).connected).toBe(false);
 }finally{vi.useRealTimers()}
});

it('looks up groups, assignees and display names without sending, then uses an explicit bot DM',async()=>{
 const sends:string[]=[];
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  const u=new URL(url);
  if(url.includes('/members/list')){
   expect(u.searchParams.get('page_token')).toBe('second');
   expect(u.searchParams.get('member_id_type')).toBe('open_id');
   return api({items:[{member_id:'ou_member',name:'Test'}],has_more:false});
  }
  if(url.includes('/chats/oc_group1?'))return api({name:'Fixture'});
  if(url.includes('/users/ou_member?'))return api({user:{name:'Test',open_id:'ou_member',email:'not-requested'}});
  if(url.endsWith('/messages?receive_id_type=open_id')){
   const data=JSON.parse(String(init.body));
   expect(data.receive_id).toBe('ou_member');expect(data.msg_type).toBe('text');
   sends.push(data.uuid);return api({message_id:'om_private',chat_id:'oc_direct'});
  }
  throw Error('unexpected call');
 });
 const chat={conversation_id:'oc_group1'},user={open_id:'ou_member'};
 expect(result(await tool('feishu_get_conversation',chat)).name).toBe('Fixture');
 expect(result(await tool('feishu_list_members',{...chat,cursor:'second'})).members).toEqual([{...user,name:'Test'}]);
 expect(result(await tool('feishu_get_user',user))).toEqual({...user,name:'Test'});
 expect((await tool('feishu_send_dm',{...user,text:'missing key'})).isError).toBe(true);
 expect(sends).toEqual([]);
 const dm={...user,text:'fixture',request_id:'run-1'};
 expect(result(await tool('feishu_send_dm',dm)).conversation_id).toBe('oc_direct');
 await tool('feishu_send_dm',dm);
 expect(sends).toHaveLength(2);expect(sends[0]).toBe(sends[1]);
});

it('allows only the signed-in owner to install an encrypted webhook pair for this app',async()=>{
 const origin='https://example.invalid';
 const token='fake-token-12345',key='fake-encrypt-12345';
 let proof='',expires='';
 const settings=async(user:string,post=false,sig=proof)=>route(new Request(origin+'/setup/webhook',{
  method:post?'POST':'GET',headers:{'oai-authenticated-user-id':user},
  body:post?new URLSearchParams({proof:sig,expires,app_id:'fixture',encrypt_key:key,verification_token:token}):undefined,
 }),env);
 expect((await settings(''))?.status).toBe(303);
 const form=await (await settings('owner'))!.text();
 proof=form.match(/name="proof" value="([a-f0-9]+)"/)![1];
 expires=form.match(/name="expires" value="(\d+)"/)![1];
 expect((await settings('other',true))?.status).toBe(403);
 expect((await settings('owner',true,''))?.status).toBe(403);
 expect((await settings('owner',true))?.status).toBe(303);
 const html=await (await settings('owner'))!.text();
 expect(html).toContain('已加密保存');
 const stored=JSON.stringify(db.prepare('SELECT * FROM dot_grants').all());
 for(const secret of [key,token])expect(html+stored).not.toContain(secret);
 const verify=async(value:string)=>route(new Request(origin+'/feishu/webhook',{method:'POST',
   body:JSON.stringify({type:'url_verification',challenge:'hello',token:value})}),env);
 expect((await verify('wrong'))?.status).toBe(403);
 expect(await (await verify(token))!.json()).toEqual({challenge:'hello'});
 env.FEISHU_ENCRYPT_KEY=key;
 expect((await verify(token))?.status).toBe(403);
 expect((await settings('owner',true))?.status).toBe(409);
});

it('does not silently consume an owner-approved pending device code during ordinary reads',async()=>{
 vi.useFakeTimers({toFake:['Date']});
 let exchanges=0;
 vi.stubGlobal('fetch',async(url:string)=>{
  if(url.includes('tenant_access_token'))return token();
  if(url.includes('application/v6'))return api({app:{scopes:[{scope:'base:read',token_types:['user']},{scope:'offline_access',token_types:['user']}]}});
  if(url.includes('/device_authorization'))return Response.json({device_code:'fixture-code',verification_uri_complete:'https://accounts.feishu.cn/device',interval:5,expires_in:600});
  if(url.includes('/oauth/v3/token')){exchanges++;return Response.json({access_token:'fixture-token',expires_in:7200,refresh_token:'fixture-refresh',refresh_token_expires_in:36000,scope:'base:read offline_access'});}
  if(url.includes('authen/v1/user_info'))return api({open_id:'sender'});
  throw Error('unexpected');
 });
 try{
  const auth=(action:string)=>tool('feishu_user_authorize',{action,...(action==='start'?{scopes:['base:read','offline_access']}:{})});
  expect(result(await auth('start')).requested).toBe(2);
  vi.setSystemTime(Date.now()+6000);
  expect(result(await tool('feishu_workspace',{path:'bitable/v1/apps/fixture/tables',method:'GET'})).error).toBe('user_authorization_required');
  expect(exchanges).toBe(0);
  expect(result(await auth('status'))).toMatchObject({connected:false,pending:true});
  expect(result(await auth('finish'))).toMatchObject({connected:true,renewable:true});expect(exchanges).toBe(1);
 }finally{vi.useRealTimers();}
});

// No network, credentials or message history. Each simulated reaction has a
// distinct opaque ID so tests catch wrong-message and wrong-reaction deletes.
function feedbackFixture(){
 const calls:string[]=[];
 let serial=0;
 const f={calls,id:'om_reply01',failDelete:false,failPost:false,missingId:false,extra:{} as Record<string,unknown>};
 vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
  if(url.includes('tenant_access_token'))return token();
  const [,id,operation,rx]=url.split('/messages/').at(-1)!.match(/^([^/]+)\/(reply|reactions)(?:\/(.+))?$/)!;
  if(operation==='reply'){
   calls.push('reply '+id);
   return api({message_id:f.id,...f.extra});
  }
  if(init.method==='DELETE'){
   calls.push('delete '+id+' '+rx);
   return f.failDelete?Response.json({code:231010}):api({});
  }
  const emoji=JSON.parse(String(init.body)).reaction_type.emoji_type;
  calls.push('add '+id+' '+emoji);
  if(f.failPost)return Response.json({code:231002});
  return f.missingId?api({}):api({reaction_id:'r/'+(++serial)});
 });
 return f;
}
const feedbackReply=async(message_id:string,outcome?:string,extra={})=>
 result(await tool('feishu_reply',{message_id,text:'Fixture '+(outcome??'plain'),outcome,...extra}));
const progressRow=(id:string)=>db.prepare('SELECT stage,reaction,reply,problem FROM progress WHERE id=?').get(deliveryKey(env,id,'progress'));

it('moves OnIt to the actual bot response, not a sibling, then only to the newest progress response',async()=>{
 const f=feedbackFixture(),a='om_task01',b='om_task02';
 await authorize(a);await authorize(b);
 await setProgress(env,a,'running');await setProgress(env,b,'running');
 const sibling=progressRow(b);
 f.calls.length=0;
 expect((await feedbackReply(a,'running')).feedback).toBe('running');
 expect(progressRow(a)?.reply).not.toContain(f.id);
 await setProgress(env,a,'writing');
 await feedbackReply(a,'running');
 f.id='om_reply02';
 await feedbackReply(a,'codex');
 f.id='om_reply01';
 await feedbackReply(a,'running');
 f.id='om_reply03';
 await feedbackReply(a);
 expect((await feedbackReply(a,'done')).feedback).toBe('done');
 await feedbackReply(a,'thinking');
 expect(progressRow(b)).toEqual(sibling);
 expect(f.calls.filter(c=>!c.startsWith('reply'))).toEqual([
  'delete om_task01 r%2F3','add om_reply01 OnIt',
  'delete om_reply01 r%2F5','add om_reply02 OnIt',
  'delete om_reply02 r%2F6','add om_task01 DONE'
 ]);
});
it.each(['failed','waiting'])('cleans only the matching bot OnIt before %s',async(outcome)=>{
 const f=feedbackFixture(),id='om_anchor1';
 await authorize(id);
 await feedbackReply(id,'thinking');
 f.id='om_reply02';
 await feedbackReply(id,outcome);
 expect(f.calls).toEqual([
  'add om_anchor1 CheckMark','reply om_anchor1','delete om_anchor1 r%2F1','add om_reply01 OnIt',
  'reply om_anchor1','delete om_reply01 r%2F2',outcome==='waiting'?'add om_reply02 OKR':'add om_anchor1 CrossMark'
 ]);
 f.calls.length=0;
 f.id='om_reply01';
 await feedbackReply(id,'running');
 expect(f.calls).toEqual(['reply om_anchor1']);
 if(outcome==='waiting'){
  await track(env,incoming('om_confirm1','确认','om_reply02'),Date.now(),Date.now(),'fixture');
  expect(f.calls.filter(c=>c.startsWith('delete'))).toEqual(['delete om_reply02 r%2F3']);
 }
});
it('retains bot reaction and exact anchor on delete failure without adding or resending',async()=>{
 const f=feedbackFixture(),id='om_delete1';
 await authorize(id);
 await feedbackReply(id,'running');
 const before=progressRow(id);
 f.calls.length=0;f.failDelete=true;f.id='om_reply02';
 expect(await feedbackReply(id,'waiting')).toEqual({message_id:f.id,feedback:'unavailable'});
 expect(f.calls).toEqual(['reply om_delete1','delete om_reply01 r%2F2']);
 expect(progressRow(id)).toEqual({...before,problem:'feishu_231010'});
 f.failDelete=false;
 await setProgress(env,id,'failed');
 expect(f.calls.slice(-2)).toEqual(['delete om_reply01 r%2F2','add om_delete1 CrossMark']);
});
it('reports sent but feedback unavailable when the bot reaction is denied; no source fallback',async()=>{
 const f=feedbackFixture(),id='om_error01';
 await authorize(id);
 f.failPost=true;
 expect(await feedbackReply(id,'running')).toEqual({message_id:f.id,feedback:'unavailable'});
 expect(f.calls).toEqual(['add om_error01 CheckMark','reply om_error01','delete om_error01 r%2F1','add om_reply01 OnIt']);
 expect(progressRow(id)).toMatchObject({reaction:null,problem:'feishu_231002'});
});
it('rejects unusable reply receipts without touching the source reaction',async()=>{
 const f=feedbackFixture(),id='om_source8';
 await authorize(id);
 for(const bad of [id,'','invalid']){
  f.id=bad;
  expect((await feedbackReply(id,'running')).error).toBe('reply_id_unavailable');
 }
 expect(f.calls.filter(x=>!x.startsWith('reply'))).toEqual(['add om_source8 CheckMark']);
 expect(progressRow(id)).toMatchObject({stage:'read',reaction:'r/1'});
});
it('keeps reactions on independent source rows even with concurrent plain and progress replies',async()=>{
 const f=feedbackFixture();
 await authorize('om_plain01');await authorize('om_action1');
 await Promise.all([feedbackReply('om_plain01'),feedbackReply('om_action1','running')]);
 expect(progressRow('om_plain01')).toMatchObject({stage:'answered',reaction:null});
 expect(progressRow('om_action1')).toMatchObject({stage:'running',reaction:'r/3'});
 expect(f.calls.filter(c=>c.endsWith('OnIt'))).toEqual(['add om_reply01 OnIt']);
});
it('does not guess a reaction ID or stack another marker after an unconfirmed reaction write',async()=>{
 const f=feedbackFixture(),id='om_unknown1';
 await authorize(id);
 f.missingId=true;
 expect((await feedbackReply(id,'running')).feedback).toBe('unavailable');
 f.missingId=false;
 f.id='om_reply02';
 expect((await feedbackReply(id,'done')).feedback).toBe('unavailable');
 expect(progressRow(id)?.problem).toBe('reaction_unconfirmed');
 expect(f.calls.filter(c=>!c.startsWith('reply'))).toEqual([
  'add om_unknown1 CheckMark','delete om_unknown1 r%2F1','add om_reply01 OnIt'
 ]);
});
it('rejects conflicting source, chat or sender metadata and accepts a matching bot receipt',async()=>{
 const f=feedbackFixture(),id='om_origin1';
 await authorize(id);
 f.calls.length=0;
 for(const extra of [{chat_id:'oc_elsewhere'},{parent_id:'om_neighbor'},{sender:{sender_type:'user'}},{sender:{sender_type:'app',id:'other'}}]){
  f.extra=extra;
  expect((await feedbackReply(id,'running')).feedback).toBe('unavailable');
 }
 expect(f.calls.filter(c=>!c.startsWith('reply'))).toEqual([]);
 f.extra={parent_id:id,chat_id:'oc_fixture',sender:{sender_type:'app',id:'fixture'}};
 expect((await feedbackReply(id,'running')).feedback).toBe('running');
 expect(f.calls.slice(-2)).toEqual(['delete om_origin1 r%2F1','add om_reply01 OnIt']);
});
it('locks concurrent duplicate receipts to one move, and does not resurrect read on ingress replay',async()=>{
 const f=feedbackFixture(),id='om_duplicate';
 await authorize(id);
 await Promise.all([feedbackReply(id,'running'),feedbackReply(id,'running')]);
 await track(env,incoming(id),Date.now(),Date.now(),'fixture');
 expect(f.calls.filter(c=>!c.startsWith('reply'))).toEqual([
  'add om_duplicate CheckMark','delete om_duplicate r%2F1','add om_reply01 OnIt'
 ]);
});
it('uses the real thread child for progress and the exact incoming message for completion',async()=>{
 const f=feedbackFixture(),id='om_child01';
 await authorize(id,'group');
 f.extra={thread_id:'omt_thread',root_id:'om_threadroot',parent_id:'om_threadroot',chat_id:'oc_fixture'};
 await feedbackReply(id,'running',{reply_in_thread:true});
 f.id='om_reply02';
 await feedbackReply(id,'done',{reply_in_thread:true});
 expect(f.calls).toEqual([
  'add om_child01 CheckMark','reply om_child01','delete om_child01 r%2F1','add om_reply01 OnIt',
  'reply om_child01','delete om_reply01 r%2F2','add om_child01 DONE'
 ]);
});
it('does not clear a newer task marker on a replayed waiting receipt',async()=>{
 const f=feedbackFixture(),id='om_resumed';
 await authorize(id);
 await feedbackReply(id,'waiting');
 await track(env,incoming('om_accept1','允许',f.id),Date.now(),Date.now(),'fixture');
 f.id='om_reply02';
 await feedbackReply(id,'running');
 f.id='om_reply01';
 f.calls.length=0;
 await feedbackReply(id,'waiting');
 expect(f.calls).toEqual(['reply om_resumed']);
 expect(progressRow(id)?.stage).toBe('running');
});
it('returns a confirmed ordinary reply even when deleting CheckMark fails and never retries the send',async()=>{
 const f=feedbackFixture(),id='om_receipt1';
 await authorize(id);f.failDelete=true;
 expect(await feedbackReply(id)).toEqual({message_id:f.id,feedback:'unavailable'});
 expect(f.calls).toEqual(['add om_receipt1 CheckMark','reply om_receipt1','delete om_receipt1 r%2F1']);
 expect(progressRow(id)).toMatchObject({stage:'read',reaction:'r/1',problem:'feishu_231010'});
});
it('rejects corrupt or swapped encrypted anchors before any delete or new reaction',async()=>{
 const f=feedbackFixture(),a='om_task09',b='om_task10';
 await authorize(a);await authorize(b);await feedbackReply(a,'running');
 db.prepare('UPDATE progress SET reply=? WHERE id=?').run(progressRow(a)!.reply!,deliveryKey(env,b,'progress'));
 f.calls.length=0;f.id='om_reply09';
 expect((await feedbackReply(b,'failed')).feedback).toBe('unavailable');
 expect(f.calls).toEqual(['reply om_task10']);
 expect(progressRow(a)).toMatchObject({stage:'running',reaction:'r/3'});
 expect(progressRow(b)).toMatchObject({stage:'read',reaction:'r/2'});
});
