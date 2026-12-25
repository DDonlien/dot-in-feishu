// Read only the repository's pinned local SDK declarations. Never instantiate an API client.
import ts from '../site/node_modules/typescript/lib/typescript.js';
import {readFileSync} from 'node:fs';
const rel=p=>new URL('../'+p,import.meta.url);
const src=readFileSync(rel('bridge/node_modules/@larksuiteoapi/node-sdk/types/index.d.ts'),'utf8');
const sf=ts.createSourceFile('index.d.ts',src,ts.ScriptTarget.Latest,false);
const text=n=>n?.getText(sf);
const flatten=t=>t&&ts.isUnionTypeNode(t)?t.types.find(v=>v.kind!==ts.SyntaxKind.UndefinedKeyword):t;
function children(t){return flatten(t)?.members?.filter(n=>n.name)??[]}
const prop=(t,k)=>children(t).find(c=>c.name.text===k)?.type;
function shape(t,d=0){
 if(!t||d>6)return 'any';
 if(ts.isUnionTypeNode(t)){
  const types=t.types.filter(v=>v.kind!==ts.SyntaxKind.UndefinedKeyword);
  if(types.every(v=>ts.isLiteralTypeNode(v)))return types.map(v=>v.literal.text??text(v)).join('|');
  return types.length===1?shape(types[0],d):'any';
 }
 if(ts.isTypeLiteralNode(t)){
  return Object.fromEntries(children(t).map(c=>[c.name.text+(c.questionToken?'?':''),shape(c.type,d+1)]));
 }
 if(ts.isArrayTypeNode(t))return [shape(t.elementType,d+1)];
 if(ts.isTypeReferenceNode(t)&&text(t.typeName)==='Array')return [shape(t.typeArguments[0],d+1)];
 return ['string','number','boolean'].includes(text(t))||ts.isLiteralTypeNode(t)?text(t).replace(/"/g,''):'any';
}
const key=v=>{
 const q=new URLSearchParams(v.split('?').at(-1));
 return ['project','version','resource','apiName'].map(x=>q.get(x)).join('.');
};
const sdk=new Map();
export const eventContracts=new Map();
function visit(n){
 if(ts.isPropertySignature(n)&&n.type&&ts.isFunctionTypeNode(n.type)){
  if(typeof n.name.text==='string'&&n.name.text.includes('.')&&n.type.parameters[0]?.name?.text==='data')
   eventContracts.set(n.name.text,shape(n.type.parameters[0].type));
  const doc=src.slice(n.pos,n.getStart(sf));
  const id=doc.match(/api-explorer\?[^ \n}]+/)?.[0];
  if(!id)return;
  const k=key(id),p=n.type.parameters[0]?.type,res=n.type.type.typeArguments?.[0];
  const contract={path:shape(prop(p,'path')??null),q:shape(prop(p,'params')??null),b:shape(prop(p,'data')??null),out:shape(prop(res,'data')??null)};
  if(!sdk.has(k))sdk.set(k,contract);
  return;
 }
 ts.forEachChild(n,visit);
}
visit(sf);
export function lookup(r){return r.explorer?sdk.get(key(r.explorer)):undefined}
export const operations=JSON.parse(readFileSync(rel('site/lib/capabilities/operations.json'),'utf8'));
export const names=v=>v&&typeof v==='object'?Object.keys(v).map(x=>x.replace(/\?$/,'')):[];
export const required=v=>v&&typeof v==='object'?Object.keys(v).filter(x=>!x.endsWith('?')):[];
if(process.argv.includes('--report')){
 const matches=operations.filter(lookup);
 console.log('SDK matches',matches.length,'Missing SDK paths',operations.filter(x=>x.ref.includes('/')&&!lookup(x)).map(x=>x.op));
 for(const r of matches){
  const s=lookup(r);
  for(const [k,a] of [['path',[...r.url.matchAll(/:(\w+)/g)].map(x=>x[1])],['q',r.query],['b',r.fields]]){
   const missing=names(s[k]).filter(x=>!a.includes(x)),extra=a.filter(x=>!names(s[k]).includes(x));
   if(missing.length||extra.length)console.log(r.op,k,'missing='+missing,'extra='+extra);
  }
 }
}
