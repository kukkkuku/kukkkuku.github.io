import { normalizeReportTeam, type WorkReportRow } from './workReport'
import type { ReportExcelLine } from './workReportReview'
export interface ReportViewFilters {team:string;lv1:string;lv2:string;lv3:string;query:string}
export type ReportFilterRow=Pick<WorkReportRow,'team'|'category'|'group'|'task'|'assignees'>
export function matchesReportView(row:ReportFilterRow,filter:ReportViewFilters):boolean{
  return (!filter.team||normalizeReportTeam(row.team)===filter.team)&&(!filter.lv1||row.category===filter.lv1)&&(!filter.lv2||row.group===filter.lv2)&&(!filter.lv3||row.task===filter.lv3)&&(!filter.query.trim()||`${row.category} ${row.group} ${row.task} ${row.team} ${row.assignees}`.toLocaleLowerCase().includes(filter.query.trim().toLocaleLowerCase()))
}
export function excelFilterRow(row:ReportExcelLine):ReportFilterRow{return {team:String(row.values[13]??''),category:String(row.values[3]??''),group:String(row.values[4]??''),task:String(row.values[5]??''),assignees:String(row.values[14]??'')}}
export function filterReportExcel(lines:ReportExcelLine[],filters:ReportViewFilters):ReportExcelLine[]{
  const visible=new Set(lines.filter(r=>!r.supervisor&&matchesReportView(excelFilterRow(r),filters)).map(r=>r.id))
  const groups=new Set(lines.filter(r=>visible.has(r.id)).map(r=>r.sourceKey.replace(/:team:.*$/,'')))
  return lines.filter(r=>visible.has(r.id)||(r.supervisor&&groups.has(r.sourceKey.replace(/:team:.*$/,'')))).map((r,i)=>({...r,values:r.values.map((v,col)=>col===0?i+1:v)}))
}
