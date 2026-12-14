import { blankProgress } from './progressLocal'
import type { WorkReportRow } from './workReport'
import { REPORT_SCHEDULE_FIELDS, reportSchedulePoint, type ReportScheduleField } from './reportSchedule'
export type ScheduleScope='plan'|'actual'|'all'
export interface ScheduleYearChange { index:number; field:ReportScheduleField; label:string; task:string; before:string; after:string }
export interface ScheduleYearSkip extends ScheduleYearChange { reason:string }
const fieldsFor=(scope:ScheduleScope)=>REPORT_SCHEDULE_FIELDS.filter(([field])=>scope==='all'||field.startsWith(scope))
export function reportScheduleYears(rows:WorkReportRow[],scope:ScheduleScope):number[]{
  return [...new Set(rows.flatMap(row=>fieldsFor(scope).flatMap(([field])=>{const m=row[field]?.trim().match(/^(20\d{2})(?=[-./년])/);return m?[Number(m[1])]:[]})))].sort((a,b)=>a-b)
}
export function previewReportYearChange(rows:WorkReportRow[],from:number,to:number,scope:ScheduleScope){
  const changes:ScheduleYearChange[]=[],skipped:ScheduleYearSkip[]=[]
  if(!Number.isInteger(from)||!Number.isInteger(to)||from===to||to<2000||to>2099)return {changes,skipped}
  const weeks=blankProgress(to).weekCols
  rows.forEach((row,index)=>{
    for(const [field,label]of fieldsFor(scope)){
      const before=row[field]??'',match=before.trim().match(/^(20\d{2})(?=[-./년])/)
      if(!match||Number(match[1])!==from)continue
      const after=before.replace(/^(\s*)20\d{2}/,(_whole,spaces:string)=>`${spaces}${to}`)
      const item={index,field,label,task:row.task,before,after},point=reportSchedulePoint(after,to,weeks)
      if(point.error)skipped.push({...item,reason:point.error})
      else changes.push(item)
    }
  })
  return {changes,skipped}
}
