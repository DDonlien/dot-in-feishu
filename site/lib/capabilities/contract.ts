import {verifiedBaseResult} from './base-detail';
import {Failure} from '../runtime/config';
import table from './contracts.json';

type Fields=Record<string,string>;
type Contract={q:Fields;b:Fields;out:Fields};
const contracts=new Map<string,Contract>(Object.entries(table));
export function contract(op:string){
 const c=contracts.get(op);
 if(!c)throw new Failure('missing_contract');
 return c;
}
function fits(fields:Fields,value:unknown,request:boolean){
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 for(const [field,type] of Object.entries(fields)){
  const key=field.replace(/\?$/,'');
  if(!Object.hasOwn(value,key)){
   if(!field.endsWith('?'))return false;
   continue;
  }
  const v=(value as Record<string,unknown>)[key];
  if(v===null&&field.endsWith('?')&&(!request||key==='parent_id'))continue;
  if(request&&!field.endsWith('?')&&typeof v==='string'&&!v.trim())return false;
  if(type==='any')continue;
  const actual=Array.isArray(v)?'array':v===null?'null':typeof v;
  if(!type.split('|').includes(actual))return false;
 }
 return true;
}
export function validateRequest(op:string,q:unknown,b:unknown){
 const c=contract(op);
 if(!fits(c.q,q,true))throw new Failure('invalid_or_missing_query_parameter');
 if(!fits(c.b,b??{},true))throw new Failure('invalid_or_missing_body_field');
}
export function validateResult(op:string,data:unknown,ids:Record<string,string>={}){
 const c=contract(op);
 if(!fits(c.out,data??{},false))throw new Failure('unexpected_response_verify_before_retry');
 return verifiedBaseResult(op,data,ids);
}
