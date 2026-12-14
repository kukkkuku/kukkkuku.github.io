import { reportSchedulePoint } from './reportSchedule'
import { buildWorkReportRows, type WorkReportRow } from './workReport'
import type { Drafts, ProgressData } from './progressBoard'
export interface ActualUpdate { key:string; task:string; before?:WorkReportRow; after:WorkReportRow; changes:string[] }
const norm=(s:string)=>s.normalize('NFC').replace(/\s+/g,' ').trim()
// Empty progress cells never erase manually entered actual dates. Only unambiguous Lv3 matches update.
export function actualUpdates(current:WorkReportRow[],data:ProgressData,drafts:Drafts,year:number):{updates:ActualUpdate[];issues:string[]}{
  if(data.year!==year)return {updates:[],issues:[`${year}년 추진현황을 먼저 선택해 주세요. 현재 연결: ${data.year??'연도 미확인'}년`]}
  const imported=buildWorkReportRows(data,drafts,[...new Set([...data.rows,...drafts.newRows].map(r=>r.l1))])
  const updates:ActualUpdate[]=[],issues:string[]=[]
  const names=new Map<string,WorkReportRow[]>()
  for(const row of imported)names.set(norm(row.task),[...(names.get(norm(row.task))??[]),row])
  for(const [name,candidates] of names){
    const targets=current.filter(r=>norm(r.task)===name)
    if(candidates.length>1){issues.push(`${candidates[0].task}: 같은 업무명이 여러 건이어서 자동 반영하지 않습니다.`);continue}
    const incoming=candidates[0]
    if(!targets.length){updates.push({key:`new:${incoming.key}`,task:incoming.task,after:{...incoming,key:`manual:progress:${crypto.randomUUID()}`},changes:['새 과제 추가']});continue}
    for(const before of targets){
      const after={...before},changes:string[]=[]
      for(const [key,label] of [['actualStart','착수 실적'],['actualMid','중간 실적'],['actualEnd','완료 실적'],['type','분류'],['category','LV1'],['group','LV2']] as const){
        const value=incoming[key]
        if(key.startsWith('actual')&&value){
          const point=reportSchedulePoint(value,year,data.weekCols)
          if(point.error){issues.push(`${incoming.task} · ${label}: ${value} — ${point.error}`);continue}
          // A weekly marker cannot replace a more precise date within the same week.
          if(/월.*주$/.test(value)&&before[key]&&reportSchedulePoint(before[key],year,data.weekCols).index===point.index)continue
        }
        if(value&&value!==before[key]){after[key]=value;changes.push(`${label}: ${before[key]||'—'} → ${value}`)}
      }
      if(changes.length)updates.push({key:before.key,task:before.task,before,after,changes})
    }
  }
  return {updates,issues}
}
