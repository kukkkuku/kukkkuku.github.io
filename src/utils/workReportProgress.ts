import { reportSchedulePoint, REPORT_SCHEDULE_FIELDS, type ReportScheduleField } from './reportSchedule'
import type { ProgressData } from './progressBoard'
import type { WeekMark } from '../types'
import type { WeekFill } from './sheetImport'
import { blankProgress } from './progressLocal'
import type { WorkReportRow } from './workReport'

export function workReportToProgress(rows: WorkReportRow[], year: number): ProgressData {
  const data = blankProgress(year)
  const issues=validateWorkReportProgress(rows,year)
  if(issues.length){const issue=issues[0];throw new Error(`${issue.task} · ${issue.label} [${issue.value}]: ${issue.message}`)}
  const weekIndex=(text:string)=>reportSchedulePoint(text,year,data.weekCols).index
  data.rows=rows.map((r,i)=>{
    const weeks:Record<string,WeekMark>={},fills:Record<string,WeekFill>={}
    const paint=(start:string,end:string,kind:WeekFill)=>{
      const a=weekIndex(start),b=weekIndex(end)
      const first=reportSchedulePoint(start,year,data.weekCols).day,last=reportSchedulePoint(end,year,data.weekCols).day
      if((a!==null&&b!==null&&b<a)||(first!==null&&last!==null&&last<first))throw new Error(`${r.task}: 완료 일정이 착수보다 빠릅니다.`)
      if(a!==null&&b!==null)for(let n=Math.max(0,a);n<=Math.min(data.weekCols.length-1,b);n++)fills[data.weekCols[n].key]=kind
      if(a!==null&&a>=0&&a<data.weekCols.length){fills[data.weekCols[a].key]=kind;weeks[data.weekCols[a].key]='S'}
      if(b!==null&&b>=0&&b<data.weekCols.length){fills[data.weekCols[b].key]=kind;weeks[data.weekCols[b].key]=kind==='plan'?'F':'완'}
    }
    paint(r.planStart,r.planEnd,'plan');paint(r.actualStart,r.actualEnd,'actual')
    return {key:`report:${i}:${r.task}`,row:i+2,h:r.area||null,l1:r.category,l2:r.group,l2Tag:r.focus?'중점':null,l3:r.task,
      values:{category:r.type,team:r.team,assignees:r.assignees,status:r.status,stageDev:r.actualMid,doneDate:r.actualEnd,note:[r.sourceNote,r.planMid?`중간보고계획: ${r.planMid}`:''].filter(Boolean).join('\n')},weeks,fills,bg:{},notes:{}}
  })
  return data
}

export interface ReportProgressIssue { rowKey:string; index:number; task:string; location:string; field:ReportScheduleField; label:string; value:string; message:string }
export function validateWorkReportProgress(rows:WorkReportRow[],year:number):ReportProgressIssue[]{
  const weeks=blankProgress(year).weekCols,issues:ReportProgressIssue[]=[]
  rows.forEach((row,index)=>{
    const excelRow=row.key.match(/^list:ow:\d+:(\d+)/)?.[1]
    const location=[row.category,row.group,row.team,excelRow?`원본 엑셀 ${excelRow}행`:`업무 목록 ${index+1}번째`].filter(Boolean).join(' › ')
    const points=new Map<ReportScheduleField,ReturnType<typeof reportSchedulePoint>>()
    for(const [field,label,col]of REPORT_SCHEDULE_FIELDS){const value=row[field]??'',point=reportSchedulePoint(value,year,weeks);points.set(field,point);if(point.error)issues.push({rowKey:row.key,index,task:row.task,location:`${location} · ${col}`,field,label,value,message:point.error})}
    for(const [a,b]of [['planStart','planMid'],['planMid','planEnd'],['planStart','planEnd'],['actualStart','actualMid'],['actualMid','actualEnd'],['actualStart','actualEnd']] as [ReportScheduleField,ReportScheduleField][]){
      const first=points.get(a)!,last=points.get(b)!
      if(first.error||last.error||first.index===null||last.index===null)continue
      if(last.index<first.index||(first.day!==null&&last.day!==null&&last.day<first.day)){
        const [,label,col]=REPORT_SCHEDULE_FIELDS.find(f=>f[0]===b)!
        if(!issues.some(i=>i.rowKey===row.key&&i.field===b))issues.push({rowKey:row.key,index,task:row.task,location:`${location} · ${col}`,field:b,label,value:row[b],message:`${REPORT_SCHEDULE_FIELDS.find(f=>f[0]===a)![1]}보다 빠릅니다.`})
      }
    }
  })
  return issues
}
