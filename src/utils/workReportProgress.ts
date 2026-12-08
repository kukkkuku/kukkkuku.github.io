import type { ProgressData } from './progressBoard'
import type { WeekMark } from '../types'
import type { WeekFill } from './sheetImport'
import { blankProgress } from './progressLocal'
import type { WorkReportRow } from './workReport'

export function workReportToProgress(rows: WorkReportRow[], year: number): ProgressData {
  const data = blankProgress(year)
  function weekIndex(text: string, task: string): number | null {
    if (!text.trim()) return null
    const weekly = text.match(/^(?:(20\d{2})년\s*)?(\d{1,2})월\s*(\d)주$/)
    const date = text.match(/^(?:(20\d{2})[-./])?(\d{1,2})[-./](\d{1,2})$/)
    let month = 0, week = 0
    if (weekly) { month=Number(weekly[2]);week=Number(weekly[3]);if(month<1||month>12||week<1||week>5)throw new Error(`${task}: 올바른 주차를 입력해 주세요.`);if(weekly[1]&&Number(weekly[1])!==year)return Number(weekly[1])<year?-1:data.weekCols.length }
    else if (date) {
      month=Number(date[2]);const day=Number(date[3]);const dateYear=Number(date[1]??year);const check=new Date(dateYear,month-1,day)
      if(check.getMonth()!==month-1||check.getDate()!==day)throw new Error(`${task}: 올바른 날짜를 입력해 주세요.`)
      if(dateYear!==year)return dateYear<year?-1:data.weekCols.length
      week=Math.min(Math.ceil(day/7),data.weekCols.filter(w=>w.month===month).length)
    } else throw new Error(`${task}: 일정은 YYYY-MM-DD 또는 ${year}년 1월 1주 형식으로 입력해 주세요.`)
    const index=data.weekCols.findIndex(w=>w.month===month&&w.week===week)
    if(index<0)throw new Error(`${task}: 해당 연도에 없는 주차입니다.`)
    return index
  }
  data.rows=rows.map((r,i)=>{
    const weeks:Record<string,WeekMark>={},fills:Record<string,WeekFill>={}
    const paint=(start:string,end:string,kind:WeekFill)=>{
      const a=weekIndex(start,r.task),b=weekIndex(end,r.task)
      const exactDate=(v:string)=>{const m=v.match(/^(?:(20\d{2})[-./])?(\d{1,2})[-./](\d{1,2})$/);return m?Date.UTC(Number(m[1]??year),Number(m[2])-1,Number(m[3])):null}
      const first=exactDate(start),last=exactDate(end)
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
