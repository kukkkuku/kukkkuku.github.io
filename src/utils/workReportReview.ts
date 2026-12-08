import { reportValues, type ReportPerson } from './workReportExcel'
import type { WorkReportRow } from './workReport'
import { canonicalReportTeam } from './reportTeams'
export type ReportCell=string|number|null
export interface ReportExcelLine { id:string; sourceKey:string; values:ReportCell[]; supervisor?:boolean }
export interface ReportReviewEdits { patches:Record<string,Record<number,string>>; removed:string[]; added:(ReportExcelLine&{afterId?:string})[] }
export const emptyReportReview=():ReportReviewEdits=>({patches:{},removed:[],added:[]})
export const REPORT_HEADERS=['NO','구분','본부/공통','LV1 (업무분장)','LV2 (세부업무)','LV3 (업무명)','과제/일반','과제명','난이도','중요도','신규/개선','본부','실','팀','이름','직급','직책','수행/점검','경력','희망','지시','교육','단위업무시간','반복주기','연간소요시간','성과지표','단위','년목표','착수 계획','중간 계획','완료 계획','착수 실적','중간 실적','완료 실적']
const dateCols=[28,29,30,31,32,33]
export function reportCellText(value:ReportCell,index:number):string{
  if(value===null)return ''
  if(dateCols.includes(index)&&typeof value==='number')return new Date((value-25569)*86400000).toISOString().slice(0,10)
  return String(value)
}
function groupKey(row:WorkReportRow){return row.key.replace(/:team:.*$/,'')}
export function reportExcelLines(rows:WorkReportRow[],supervisor?:ReportPerson):ReportExcelLine[]{
  const result:ReportExcelLine[]=[]
  const groups=new Map<string,WorkReportRow[]>()
  for(const row of rows){const key=groupKey(row);groups.set(key,[...(groups.get(key)??[]),row])}
  for(const [key,group] of groups){
    for(const row of group){
      for(const values of reportValues([row],true)){
        if(values[14]==='김의석'&&values[16]==='연구소장')continue
        result.push({id:`${row.key}:person:${encodeURIComponent(String(values[14]??''))}`,sourceKey:row.key,values})
      }
    }
    const last=group[group.length-1]
    const values=reportValues([{...last,team:'디자인연구소',assignees:'김의석',peopleInfo:{김의석:{...supervisor?.info,L:'디자인연구소',M:'',N:'디자인연구소',P:supervisor?.info.P??'',Q:'연구소장',R:'점검',W:'',X:'',Y:''}}}],true)[0]
    result.push({id:`${key}:supervisor`,sourceKey:last.key,values,supervisor:true})
  }
  return result
}
export function applyReportReview(base:ReportExcelLine[],edits:ReportReviewEdits):ReportExcelLine[]{
  const selectedKeys=new Set(base.map(r=>r.sourceKey))
  const all:ReportExcelLine[]=[],seen=new Set<string>()
  const visit=(row:ReportExcelLine)=>{
    if(seen.has(row.id))return
    seen.add(row.id)
    if(!row.supervisor)all.push(row)
    for(const child of edits.added.filter(r=>r.afterId===row.id).sort((a,b)=>Number(!!a.supervisor)-Number(!!b.supervisor)))visit(child)
    if(row.supervisor)all.push(row)
  }
  for(const row of base)visit(row)
  for(const row of edits.added)if(!row.afterId&&(!row.sourceKey||row.sourceKey.startsWith('manual:')||selectedKeys.has(row.sourceKey)))visit(row)
  const revised=all.filter(r=>!edits.removed.includes(r.id)).map((row,i)=>{
    const values=[...row.values],patch=edits.patches[row.id]??{}
    for(const [col,text] of Object.entries(patch)){
      const index=Number(col);values[index]=[22,23,24,27].includes(index)&&text.trim()&&Number.isFinite(Number(text))?Number(text):text||null
    }
    if(patch[24]===undefined&&(patch[22]!==undefined||patch[23]!==undefined))values[24]=typeof values[22]==='number'&&typeof values[23]==='number'?values[22]*values[23]:null
    values[13]=canonicalReportTeam(String(values[13]??''))
    values[0]=i+1
    return {...row,values}
  })
  return revised.map(row=>{
    if(!row.supervisor)return row
    const parent=revised.find(r=>!r.supervisor&&r.sourceKey===row.sourceKey)
    if(!parent)return row
    const values=[...row.values]
    for(const col of [1,2,3,4,5,6,7,8,9,10,28,29,30,31,32,33])if(edits.patches[row.id]?.[col]===undefined)values[col]=parent.values[col]
    return {...row,values}
  })
}
export function reportReviewValues(lines:ReportExcelLine[]):ReportCell[][]{
  return lines.map(row=>row.values.map((value,index)=>{
    if(dateCols.includes(index)&&typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)){
      const parsed=new Date(`${value}T00:00:00Z`)
      if(Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value)return parsed.getTime()/86400000+25569
    }
    return value
  }))
}
export function reportReviewToTasks(lines:ReportExcelLine[],source:WorkReportRow[]):WorkReportRow[]{
  const result=new Map<string,WorkReportRow>()
  for(const line of lines){
    if(line.supervisor)continue
    const v=line.values
    if(!String(v[5]??'').trim())continue
    const dates=dateCols.map(c=>reportCellText(v[c],c))
    const key=JSON.stringify([line.sourceKey,v[5],v[13],dates])
    const original=source.find(r=>r.key===line.sourceKey)
    let task=result.get(key)
    if(!task){task={key,sourceRow:0,area:String(v[1]??''),category:String(v[3]??''),group:String(v[4]??''),task:String(v[5]??''),type:String(v[6]??''),team:canonicalReportTeam(String(v[13]??'')),assignees:'',status:original?.status??'',planStart:dates[0],planMid:dates[1],planEnd:dates[2],actualStart:dates[3],actualMid:dates[4],actualEnd:dates[5],months:[],focus:original?.focus,sourceNote:original?.sourceNote};result.set(key,task)}
    const person=String(v[14]??'').trim()
    if(person){const names=task.assignees?task.assignees.split(', '):[];if(!names.includes(person))task.assignees=[...names,person].join(', ')}
  }
  return [...result.values()]
}
