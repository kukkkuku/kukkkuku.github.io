import { reportStorageGet } from './reportStorage'
import type { ReportEdits } from './workReport'
import type { ReportReviewEdits, ReportExcelLine } from './workReportReview'
export type ReportFileKind='plan'|'actual'
export function legacyReportYear(edits:ReportEdits,fallback:number,review?:ReportReviewEdits):number{
  const counts=new Map<number,number>()
  for(const patch of Object.values(edits))for(const key of ['planStart','planMid','planEnd','actualStart','actualMid','actualEnd'] as const){const match=String(patch[key]??'').match(/^(20\d{2})/);if(match){const year=Number(match[1]);counts.set(year,(counts.get(year)??0)+1)}}
  for(const patch of Object.values(review?.patches??{}))for(const col of [28,29,30,31,32,33]){const match=String(patch[col]??'').match(/^(20\d{2})/);if(match){const year=Number(match[1]);counts.set(year,(counts.get(year)??0)+1)}}
  return [...counts].sort((a,b)=>b[1]-a[1])[0]?.[0]??fallback
}
export function annualReportEdits(base:string,year:number,legacyYear:number):ReportEdits{
  try{
    const saved=reportStorageGet(`${base}:year:${year}`)
    if(saved){const value=JSON.parse(saved);return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}
    const legacy=JSON.parse(reportStorageGet(base)??'{}') as ReportEdits
    return Object.fromEntries(Object.entries(legacy).flatMap(([key,patch])=>{
      const groups=[['planStart','planMid','planEnd'],['actualStart','actualMid','actualEnd']] as const
      const owners=groups.map(group=>group.map(name=>String(patch[name]??'').match(/^(20\d{2})/)).find(Boolean)?.[1]).map(value=>value?Number(value):null)
      if(!owners.includes(year)&&!(owners.every(value=>value===null)&&year===legacyYear))return []
      const copy={...patch}
      groups.forEach((group,i)=>{if(owners[i]!==null&&owners[i]!==year)for(const name of group)copy[name]=''})
      return [[key,copy]]
    }))
  }catch{return {}}
}
export function reportOutputLines(lines:ReportExcelLine[],kind:ReportFileKind):ReportExcelLine[]{
  if(kind==='actual')return lines
  return lines.map(row=>({...row,values:row.values.map((value,col)=>col>=31?null:value)}))
}
export function reportOutputName(year:number,kind:ReportFileKind){return `${year}년_OW업무${kind==='plan'?'계획':'실적'}.xlsx`}
