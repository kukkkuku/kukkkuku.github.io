import type { ProgressData } from './progressBoard'
// Copy colors only: task data, dates, column layout and dimensions stay intact.
export function withProgressHeaderTemplate(target:ProgressData,reference:ProgressData):ProgressData{
  const source=reference.headerStyle;if(!source)return target
  const fields={...target.headerStyle?.fields},normalize=(s:string)=>s.replace(/\s/g,'')
  for(const field of target.fields){const ref=reference.fields.find(f=>f.id===field.id)??reference.fields.find(f=>normalize(f.label)===normalize(field.label));if(ref)fields[field.id]=source.fields[ref.id]??null}
  const weeks:Record<string,string|null>={}
  for(const week of target.weekCols){const ref=reference.weekCols.find(w=>w.month===week.month&&w.week===week.week);weeks[week.key]=(ref?source.weeks[ref.key]:null)??source.months[week.month]??null}
  return {...target,headerStyle:{h:source.h??source.l2,l2:source.l2,l3:source.l3,months:{...source.months},weeks,fields,groups:(target.headerStyle?.groups??[]).map(group=>({...group,bg:source.groups.find(g=>g.label===group.label)?.bg??group.bg}))}}
}
