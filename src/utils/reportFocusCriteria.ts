import type { WorkReportRow } from './workReport'
const normalize=(value:string)=>value.normalize('NFC').replace(/\s+/g,'').replace(/s\/w/ig,'SW').toLocaleLowerCase()
// PPT focus is separate from Excel's task/general/daily classification.
// Detailed Excel task names differ from the PPT's umbrella task names.
export function reportFocusResolver(rows:WorkReportRow[]){
  const ppt=rows.filter(row=>row.key.startsWith('ppt:')&&typeof row.focus==='boolean')
  const source=ppt.length?ppt:rows.filter(row=>typeof row.focus==='boolean')
  const byPair=new Map<string,Set<boolean>>(),byGroup=new Map<string,Set<boolean>>()
  for(const row of source){const group=normalize(row.group);if(!group)continue;for(const [map,key]of [[byPair,`${normalize(row.category)}|${group}`],[byGroup,group]] as const){const flags=map.get(key)??new Set<boolean>();flags.add(row.focus!);map.set(key,flags)}}
  return (category:string,group:string):boolean|undefined=>{const flags=byPair.get(`${normalize(category)}|${normalize(group)}`)??byGroup.get(normalize(group));return flags?.size===1?[...flags][0]:undefined}
}
