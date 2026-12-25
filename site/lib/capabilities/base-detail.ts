import {z} from 'zod';
import {Failure} from '../runtime/config';

// Evidence is pinned in docs/operation-evidence.json. Unknown configuration
// variants are not a license to infer a target, a recipient or an action.
const label=z.string().trim().min(1);
const condition=z.object({
 field_name:label,operator:label,value:z.array(z.unknown()).optional()
}).refine(c=>['isEmpty','isNotEmpty'].includes(c.operator)||Array.isArray(c.value));
const question=z.object({
 id:label,title:label,type:label,required:z.boolean(),
 filter:z.object({conjunction:z.enum(['and','or']),conditions:z.array(condition)}).nullish(),
 select:z.looseObject({options:z.array(z.unknown()).optional(),multiple:z.boolean().optional()}).nullish(),
 number:z.record(z.string(),z.unknown()).nullish(),datetime:z.record(z.string(),z.unknown()).nullish(),
 user:z.looseObject({multiple:z.boolean().optional()}).nullish(),
 link:z.record(z.string(),z.unknown()).nullish(),formula:z.record(z.string(),z.unknown()).nullish(),
 lookup:z.record(z.string(),z.unknown()).nullish()
});
const form=z.object({base_token:label,questions:z.array(question)})
 .refine(v=>new Set(v.questions.map(q=>q.id)).size===v.questions.length);
const summary=z.object({widget_id:label.optional(),block_id:label.optional(),id:label.optional(),
 name:z.string(),type:label.optional(),chart_token:label.nullish(),sub_type:label.nullish()});
const widget=summary.extend({widget_id:label,type:label,
 data_config:z.looseObject({text:z.string().optional()})})
 .refine(v=>v.type!=='text'||typeof v.data_config.text==='string');
// PageDetail.name is asserted in the CLI integration suite. The CLI list
// helper recognises several summary keys. Validate those only when supplied.
const page=z.object({page_id:label.optional(),id:label.optional(),name:z.string(),
 widgets:z.array(summary).optional(),blocks:z.array(summary).optional(),items:z.array(summary).optional()});
const pages=z.looseObject({items:z.array(page).optional(),pages:z.array(page).optional()});
const malformed=():never=>{throw new Failure('unexpected_response_verify_before_retry')};
function parse<T>(schema:z.ZodType<T>,input:unknown):T{
 const result=schema.safeParse(input);
 return result.success?result.data:malformed();
}
function visible(name:string){
 if(!name.trim())throw new Failure('base_resource_not_visible');
}
function target(ids:Record<string,string>,key:string,...values:(string|undefined)[]){
 if(ids[key]&&values.some(v=>v!==undefined&&v!==ids[key]))throw new Failure('response_target_mismatch');
}
export function verifiedBaseResult(op:string,value:unknown,ids:Record<string,string>){
 if(op==='base.form.detail')return parse(form,value);
 if(op==='base.page.block.get'){
  const w=parse(widget,value);
  visible(w.name);
  target(ids,'block_id',w.widget_id,w.block_id,w.id);
  return w;
 }
 if(op==='base.page.get'){
  const p=parse(page,value);
  visible(p.name);
  target(ids,'page_id',p.page_id,p.id);
  for(const rows of [p.widgets,p.blocks,p.items])for(const w of rows??[])visible(w.name);
  return p;
 }
 if(op==='base.page.list'){
  const list=parse(pages,value);
  if(!list.items&&!list.pages)malformed();
  for(const p of [...list.items??[],...list.pages??[]])visible(p.name);
  return list;
 }
 return value;
}
