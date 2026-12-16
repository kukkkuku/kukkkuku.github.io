import { isReportDirector, reportDirectorNames } from './reportDirectors'
import { reportTaskIdentity } from './reportTaskIdentity'
import { splitReportPeople } from './workReport'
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
  const directors=reportDirectorNames(rows)
  const weekIndex=(text:string)=>reportSchedulePoint(text,year,data.weekCols).index
  const source=rows.map((r,i)=>{
    const weeks:Record<string,WeekMark>={},fills:Record<string,WeekFill>={}
    const paint=(start:string,end:string,kind:WeekFill)=>{
      const a=weekIndex(start),b=weekIndex(end)
      const first=reportSchedulePoint(start,year,data.weekCols).day,last=reportSchedulePoint(end,year,data.weekCols).day
      if((a!==null&&b!==null&&b<a)||(first!==null&&last!==null&&last<first))throw new Error(`${r.task}: 완료 일정이 착수보다 빠릅니다.`)
      if(a!==null&&b!==null)for(let n=Math.max(0,a);n<=Math.min(data.weekCols.length-1,b);n++)fills[data.weekCols[n].key]=kind
      if(a!==null&&a>=0&&a<data.weekCols.length){fills[data.weekCols[a].key]=kind;weeks[data.weekCols[a].key]='S'}
      if(b!==null&&b>=0&&b<data.weekCols.length){fills[data.weekCols[b].key]=kind;weeks[data.weekCols[b].key]=kind==='plan'?'F':'완'}
    }
    paint(r.planStart,r.planEnd,'plan')
    const planMid=weekIndex(r.planMid)
    if(planMid!==null&&planMid>=0&&planMid<data.weekCols.length)fills[data.weekCols[planMid].key]='plan'
    paint(r.actualStart,r.actualEnd,'actual')
    const actualMid=weekIndex(r.actualMid)
    if(actualMid!==null&&actualMid>=0&&actualMid<data.weekCols.length){const key=data.weekCols[actualMid].key;if(fills[key]!=='actual'&&weeks[key]==='F')delete weeks[key];fills[key]='actual'}
    const eligible=splitReportPeople(r.assignees).filter(name=>!isReportDirector(name,r.peopleInfo?.[name],directors)&&!/실장/.test((r.peopleInfo?.[name]?.Q??r.ow?.Q??'').replace(/\s/g,'')))
    return {key:`report:${i}:${r.task}`,row:i+2,h:r.area||r.category.match(/브랜드\s*디자인|제품\s*디자인|SW\s*디자인|ESG\s*과제|AI\s*과제/)?.[0]||null,l1:r.category,l2:r.group,l2Tag:r.focus?'중점':null,l3:r.task,
      values:{category:r.type,team:eligible.length||!r.assignees?r.team:'',assignees:eligible.join(', '),status:r.status,stageDev:r.actualMid,doneDate:r.actualEnd,note:[r.sourceNote,r.planMid?`중간보고계획: ${r.planMid}`:''].filter(Boolean).join('\n')},weeks,fills,bg:{},notes:{}}
  })
  // 동일 Lv3는 한 행으로 합친다. 계획은 모든 담당자의 기간을 합집합으로 칠한다.
  const groups=new Map<string,typeof source[number]>()
  const join=(a:string,b:string)=>[...new Set([a,b].flatMap(splitReportPeople))].join(', ')
  for(const row of source){
    const key=reportTaskIdentity(row.l3)
    if(!key)continue
    const current=groups.get(key)
    if(!current){groups.set(key,{...row,l3:key,weeks:{...row.weeks},fills:{...row.fills},values:{...row.values}});continue}
    current.values.assignees=join(current.values.assignees,row.values.assignees)
    current.values.team=join(current.values.team,row.values.team)
    const alternate=row.l1!==current.l1||row.l2!==current.l2?`추가 분류: ${row.l1} / ${row.l2}`:''
    current.values.note=[...new Set([current.values.note,row.values.note,alternate].flatMap(text=>text.split('\n')).filter(Boolean))].join('\n')
    current.l2Tag=current.l2Tag||row.l2Tag
    if(current.values.status!==row.values.status)current.values.status=''
    if(current.values.doneDate!==row.values.doneDate)current.values.doneDate=''
    if(row.values.stageDev&&!current.values.stageDev)current.values.stageDev=row.values.stageDev
    for(const [week,kind]of Object.entries(row.fills)){
      // 한 칸에 계획과 실적이 겹치면 실적을 우선 표시한다.
      if(current.fills[week]==='actual'&&kind==='plan')continue
      const previous=current.fills[week]
      current.fills[week]=kind
      const incoming=row.weeks[week]
      if(incoming&&(previous!==kind||incoming==='완'||!current.weeks[week]))current.weeks[week]=incoming
      else if(previous!==kind)delete current.weeks[week]
    }
  }
  data.rows=[...groups.values()].map((row,index)=>({...row,key:`report:${index}:${row.l3}`,row:index+2}))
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
        if(!issues.some(i=>i.rowKey===row.key&&i.field===b))issues.push({rowKey:row.key,index,task:row.task,location:`${location} · ${col}`,field:b,label,value:row[b],message:`${REPORT_SCHEDULE_FIELDS.find(f=>f[0]===a)![1]} (${row[a]})보다 빠릅니다.`})
      }
    }
  })
  return issues
}
