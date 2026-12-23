import {api,auth,target} from './feishu';
import {scopedSource} from './resources';
import {readIdentity} from './access';
import {Failure,type Env} from './runtime/config';

type Asset={kind:string;token:string;table_id?:string;view_id?:string;url?:string};
type Message={message_id:string;msg_type:string;body:{content:string};chat_id?:string;deleted?:boolean};
const opaque=/^[A-Za-z0-9_-]{5,128}$/;
export function links(content:unknown){
 const found=new Map<string,Asset>();
 function add(a:Asset){
  if(!opaque.test(a.token)||found.size>=12)return;
  const key=[a.kind,a.token,a.table_id??''].join('/');
  if(!found.has(key)||a.url)found.set(key,a);
 }
 function visit(v:unknown,depth=0){
  if(depth>12)return;
  if(typeof v==='string'){
   if(v.length>80000)return;
   if(/^\s*[\[{]/.test(v)){try{visit(JSON.parse(v),depth+1);return}catch{/* textual content */}}
   for(const raw of v.match(/https:\/\/[^\s<>"'，。；）】\])\\]+/gu)??[]){
    let u:URL;
    try{u=new URL(raw.replaceAll('&amp;','&'))}catch{continue}
    if(u.username||u.password||u.port||!/(^|\.)(feishu\.cn|larksuite\.com)$/i.test(u.hostname))continue;
    const m=/^\/(base|wiki|docx|sheets|bitable|doc|tasklist)\/([a-zA-Z0-9_-]{5,128})\/?$/.exec(u.pathname);
    if(!m)continue;
    const table=u.searchParams.get('table'),view=u.searchParams.get('view');
    add({kind:m[1]==='bitable'?'base':m[1],token:m[2],url:u.href,
     ...(table&&opaque.test(table)?{table_id:table}:{}),...(view&&opaque.test(view)?{view_id:view}:{})});
   }
  }else if(v&&typeof v==='object'){
   const row=v as Record<string,unknown>;
   if(typeof row.app_token==='string')add({kind:'base',token:row.app_token,...(typeof row.table_id==='string'&&opaque.test(row.table_id)?{table_id:row.table_id}:{})});
   if(typeof row.spreadsheet_token==='string')add({kind:'sheets',token:row.spreadsheet_token});
   if(typeof row.tasklist_guid==='string')add({kind:'tasklist',token:row.tasklist_guid});
   if(typeof row.token==='string'&&typeof row.type==='string'&&['bitable','base','docx','sheet','wiki'].includes(row.type))
    add({kind:row.type==='bitable'?'base':row.type==='sheet'?'sheets':row.type,token:row.token});
   for(const value of Object.values(row))visit(value,depth+1);
  }
 }
 visit(content);
 return [...found.values()];
}
function compact(m:Message){
 const text=m.body.content;
 return {message_id:m.message_id,message_type:m.msg_type,assets:links(text),
  content:text.slice(0,6000),truncated:text.length>6000};
}
export async function quoted(env:Env,chat:string,id:string,bot:string){
 if(!target.shape.message_id.safeParse(id).success)throw new Failure('invalid_parent_id');
 const find=async(token:string)=>{
  const item=(await api(env,'im/v1/messages/'+id,undefined,token)).data?.items?.find((m:Message)=>m.message_id===id);
  if(!item||item.deleted||typeof item.body?.content!=='string')throw new Failure('quoted_message_unavailable');
  if(item.chat_id!==chat)throw new Failure('wrong_quote_chat');
  const result=compact(item);
  if(!result.assets.length&&['interactive','share_card','post'].includes(item.msg_type)){
   // Feishu may return a flattened card without the action URL. Never pick a nearby unrelated card.
   const params=new URLSearchParams({container_id_type:'chat',container_id:chat,page_size:'50',sort_type:'ByCreateTimeDesc',card_msg_content_type:'user_card_content'});
   if(/^\d{13}$/.test(item.create_time))params.set('end_time',String(Math.floor(Number(item.create_time)/1000)+1));
   try{
    const full=(await api(env,'im/v1/messages?'+params,undefined,token)).data?.items?.find((m:Message)=>m.message_id===id&&m.chat_id===chat&&!m.deleted);
    if(full?.body?.content)return compact(full);
   }catch(e){return {...result,card_error:e instanceof Failure?e.category:'card_unavailable'}}
  }
  return result;
 };
 try{return await find(bot)}
 catch(e){
  if(e instanceof Failure&&e.category==='wrong_quote_chat')throw e;
  const user=await readIdentity(env,bot,'im');
  if(user===bot)throw e;
  return find(user);
 }
}
export async function quotedContext(env:Env,chat:string,id?:string|null){
 if(!id||!target.shape.message_id.safeParse(id).success)return;
 const result=async()=>quoted(env,chat,id,await auth(env));
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  return await Promise.race([result(),new Promise<{lookup:string}>(resolve=>{
   timer=setTimeout(()=>resolve({lookup:'use_feishu_read_message'}),1600);
  })]);
 }catch(e){return {lookup:'use_feishu_read_message',reason:e instanceof Failure?e.category:'unavailable'}}
 finally{clearTimeout(timer)}
}
export async function assetsFor(env:Env,id:string){
 const {chat,msg,token}=await scopedSource(env,id);
 const parent=msg.parent_id||msg.root_id;
 const ref=parent?await quoted(env,chat,parent,token):undefined;
 const assets=[...(ref?.assets??[]),...links(msg.body.content)];
 return {token,assets,ref};
}
async function resolve(env:Env,asset:Asset,token:string){
 if(asset.kind!=='wiki')return asset;
 const node=(await api(env,'wiki/v2/spaces/get_node?token='+asset.token,undefined,token)).data?.node;
 if(!node||!opaque.test(node.obj_token)||typeof node.obj_token!=='string')throw new Failure('wiki_target_unavailable');
 return {...asset,kind:node.obj_type==='bitable'?'base':node.obj_type==='sheet'?'sheets':node.obj_type,token:node.obj_token};
}
export async function verifyResource(env:Env,id:string,path:string,token:string){
 const {assets}=await assetsFor(env,id);
 for(const original of assets){
  if(original.kind==='wiki'&&path==='wiki/v2/spaces/get_node?token='+original.token)return;
  const a=await resolve(env,original,token);
  const prefix:Record<string,string[]>={base:['bitable/v1/apps/'],docx:['docx/v1/documents/'],sheets:['sheets/v3/spreadsheets/','sheets/v2/spreadsheets/'],tasklist:['task/v2/tasklists/']};
  if(prefix[a.kind]?.some(p=>path===p+a.token||path.startsWith(p+a.token+'/')))return;
 }
 throw new Failure('resource_not_shared_in_source');
}
export async function readShared(env:Env,id:string,index:number,table?:string,cursor?:string,limit=25){
 const {token:bot,assets,ref}=await assetsFor(env,id);
 if(!assets[index])return {assets,quoted_message:ref??null,status:'no_supported_link_in_message'};
 const readWith=async(token:string)=>{
 const asset=await resolve(env,assets[index],token);
 const get=async(path:string)=>(await api(env,path,undefined,token)).data;
 const page=new URLSearchParams({page_size:String(limit),...(cursor?{page_token:cursor}:{})});
 const details={asset,identity:token===bot?'app':'user',asset_count:assets.length};
 if(asset.kind==='base'){
  const base='bitable/v1/apps/'+asset.token+'/tables';
  const tables=await get(base+'?page_size=100');
  const selected=table||asset.table_id||tables.items?.[0]?.table_id;
  if(!selected)return {...details,tables};
  if(!opaque.test(selected)||typeof selected!=='string')throw new Failure('invalid_table_id');
  const path=base+'/'+selected;
  const fields=await get(path+'/fields?page_size=100');
  if(asset.view_id&&(!table||table===asset.table_id))page.set('view_id',asset.view_id);
  const records=await get(path+'/records?'+page);
  return {...details,tables,table_id:selected,fields:fields.items,records:records.items,has_more:records.has_more,next_cursor:records.page_token};
 }
 if(asset.kind==='sheets')return {...details,sheets:await get('sheets/v3/spreadsheets/'+asset.token+'/sheets/query')};
 if(asset.kind==='docx')return {...details,document:await get('docx/v1/documents/'+asset.token+'/raw_content')};
 if(asset.kind==='tasklist')return {...details,tasks:await get('task/v2/tasklists/'+asset.token+'/tasks?'+page)};
 return {...details,status:'unsupported_resource_kind'};
 };
 // Shared items stay available even if personal consent has expired or only covers
 // unrelated APIs. Only a read rejected by Feishu can retry using the owner's grant.
 try{return await readWith(bot)}
 catch(e){
  if(!(e instanceof Failure)||!/^feishu_(?:[0-9]+|http_40[13])$/.test(e.category))throw e;
  const kind=assets[index].kind;
  const user=await readIdentity(env,bot,kind==='base'?'bitable':kind);
  if(user===bot)throw e;
  return readWith(user);
 }
}
