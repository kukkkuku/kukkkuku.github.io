import { reportFocusResolver } from './reportFocusCriteria'
import { reportReviewersFor, reportReviewerValues, type ReportReviewerKind } from './reportReviewerRows'
import { isProductOfficeHead } from './reportAssignments'
import { isReportDirector } from './reportDirectors'
import { reportValues, type ReportPerson } from './workReportExcel'
import type { WorkReportRow } from './workReport'
import { reportTaskIdentity } from './reportTaskIdentity'
import { canonicalReportTeam } from './reportTeams'
export type ReportCell=string|number|null
export interface ReportExcelLine { pptGenerated?:boolean;imported?:boolean;id:string; sourceKey:string; values:ReportCell[]; supervisor?:boolean; reviewer?:ReportReviewerKind }
export interface ReportReviewEdits { keptIssues?:Record<string,string>;patches:Record<string,Record<number,string>>; removed:string[]; added:(ReportExcelLine&{afterId?:string})[]; removedBatches?:string[][]; order?:string[]; common?:Record<string,Record<string,string>> }
export const emptyReportReview=():ReportReviewEdits=>({patches:{},removed:[],added:[]})
export const REPORT_HEADERS=['NO','구분','본부/공통','LV1 (업무분장)','LV2 (세부업무)','LV3 (업무명)','과제/일반','과제명','난이도','중요도','신규/개선','본부','실','팀','이름','직급','직책','수행/점검','경력','희망','지시','교육','단위업무시간','반복주기','연간소요시간','성과지표','단위','년목표','착수 계획','중간 계획','완료 계획','착수 실적','중간 실적','완료 실적']
const dateCols=[28,29,30,31,32,33]
export function reportCellText(value:ReportCell,index:number):string{
  if(value===null)return ''
  if(dateCols.includes(index)&&typeof value==='number')return new Date((value-25569)*86400000).toISOString().slice(0,10)
  return String(value)
}
function groupKey(row:WorkReportRow){return row.key.replace(/:team:.*$/,'')}
export function reportExcelLines(rows:WorkReportRow[],supervisor?:ReportPerson,officeHead?:ReportPerson):ReportExcelLine[]{
  const result:ReportExcelLine[]=[]
  const groups=new Map<string,WorkReportRow[]>()
  for(const row of rows){const key=groupKey(row);groups.set(key,[...(groups.get(key)??[]),row])}
  for(const [key,group] of groups){
    for(const row of group){
      for(const values of reportValues([row],true)){
        if(isReportDirector(String(values[14]??''),{Q:String(values[16]??'')})||(row.reviewers?.officeHead&&isProductOfficeHead(String(values[14]??''))))continue
        result.push({pptGenerated:row.key.startsWith('ppt:'),id:`${row.key}:person:${encodeURIComponent(String(values[14]??''))}`,sourceKey:row.key,values})
      }
    }
    const last=group[group.length-1]
    const options=reportReviewersFor(last)
    for(const kind of ['officeHead','director'] as const)if(options[kind])result.push({pptGenerated:last.key.startsWith('ppt:'),id:`${key}:${kind==='director'?'supervisor':'officeHead'}`,sourceKey:last.key,values:reportReviewerValues(last,kind,kind==='director'?supervisor:officeHead),supervisor:true,reviewer:kind})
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
  const order=new Map((edits.order??[]).map((id,index)=>[id,index]))
  if(order.size)all.sort((a,b)=>(order.get(a.id)??Number.MAX_SAFE_INTEGER)-(order.get(b.id)??Number.MAX_SAFE_INTEGER))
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
    if(!row.supervisor||row.imported)return row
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
export interface ReportListRow extends WorkReportRow { excelIds:string[]; sourceKey:string }
const columnName=(index:number)=>{let name='';for(let n=index+1;n;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name;return name}
export function reportReviewToTasks(lines:ReportExcelLine[],source:WorkReportRow[],common:ReportReviewEdits['common']={},includeBlank=false,preserveSchedules=false):ReportListRow[]{
  const result=new Map<string,ReportListRow>(),focusFor=reportFocusResolver(source)
  for(const line of lines){
    const v=line.values
    // Keep original Excel rows, but office heads/directors are not task assignees.
    const title=String(v[16]??'').replace(/\s/g,'')
    if(line.supervisor||isReportDirector(String(v[14]??''),{Q:title})||isProductOfficeHead(String(v[14]??''))||/실장|연구소장/.test(title))continue
    if(!includeBlank&&!String(v[5]??'').trim())continue
    const dates=dateCols.map(c=>reportCellText(v[c],c))
    const key=line.imported?JSON.stringify([reportTaskIdentity(String(v[5]??'')),...(preserveSchedules?[canonicalReportTeam(String(v[13]??'')),dates]:[])]):JSON.stringify([line.sourceKey,...v.slice(1,14),dates])
    const original=source.find(r=>r.key===line.sourceKey)
    let task=result.get(key)
    if(!task){
      const ow={...Object.fromEntries(Array.from({length:20},(_,i)=>i+8).map(col=>[columnName(col),reportCellText(v[col],col)])),...original?.ow,...common?.[`list:${line.id}`],...Object.fromEntries([8,9,10,11,12].map(col=>[columnName(col),reportCellText(v[col],col)]))}
      task={key:`list:${line.id}`,sourceKey:line.sourceKey,excelIds:[],sourceRow:original?.sourceRow??0,area:String(v[1]??''),category:String(v[3]??''),group:String(v[4]??''),task:String(v[5]??''),type:String(v[6]??''),team:canonicalReportTeam(String(v[13]??'')),assignees:'',status:original?.status??'',planStart:dates[0],planMid:dates[1],planEnd:dates[2],actualStart:dates[3],actualMid:dates[4],actualEnd:dates[5],months:original?.months??[],imported:original?.imported||lines.some(l=>l.imported&&l.sourceKey===line.sourceKey&&String(l.values[5]??'')===String(v[5]??'')),focus:focusFor(String(v[3]??''),String(v[4]??''))??original?.focus,sourceNote:original?.sourceNote,ow,assigneeOrderManual:common?.[`list:${line.id}`]?._assigneeOrderManual!==undefined?common[`list:${line.id}`]._assigneeOrderManual==='1':original?.assigneeOrderManual,assigneesInitialized:common?.[`list:${line.id}`]?._assigneesInitialized!==undefined?common[`list:${line.id}`]._assigneesInitialized==='1':original?.assigneesInitialized,officeManual:common?.[`list:${line.id}`]?._officeManual!==undefined?common[`list:${line.id}`]._officeManual==='1':original?.officeManual,peopleInfo:{}}
      // 담당자와 팀은 전용 필드에서 출력한다.
      for(const col of ['N','O','P','Q','R'])delete task.ow![col]
      task.ow!.H=String(v[7]??'')
      task.ow!.C=String(v[2]??'')
      result.set(key,task)
    }
    if(line.imported&&!preserveSchedules){const team=canonicalReportTeam(String(v[13]??''));if(team&&!task.team.split(', ').includes(team))task.team=[task.team,team].filter(Boolean).join(', ')}
    task.excelIds.push(line.id)
    if(line.imported&&!preserveSchedules){
      for(const [i,field]of (['planStart','planMid','planEnd','actualStart','actualMid','actualEnd'] as const).entries()){
        const value=dates[i]
        if(!value)continue
        const previous=task[field]
        // Display the full period, while retaining each original person's dates in Excel.
        if(!previous||(i%3===0?value<previous:value>previous))task[field]=value
      }
    }
    const person=String(v[14]??'').trim()
    if(person){
      const names=task.assignees?task.assignees.split(', '):[]
      if(!names.includes(person))task.assignees=[...names,person].join(', ')
      task.peopleInfo![person]=Object.fromEntries([11,12,...Array.from({length:13},(_,i)=>i+15)].map(col=>[columnName(col),reportCellText(v[col],col)]))
    }
  }
  return [...result.values()].map(row=>({...row,peopleInfo:{...row.peopleInfo,...Object.fromEntries(lines.filter(line=>line.supervisor&&line.sourceKey.replace(/:team:.*$/,'')===row.sourceKey.replace(/:team:.*$/,'')).map(line=>[String(line.values[14]??''),Object.fromEntries(Array.from({length:17},(_,i)=>i+11).filter(col=>col!==14).map(col=>[columnName(col),reportCellText(line.values[col],col)]))]))},reviewers:{officeHead:lines.some(line=>line.supervisor&&line.sourceKey.replace(/:team:.*$/,'')===row.sourceKey.replace(/:team:.*$/,'')&&isProductOfficeHead(String(line.values[14]??''))),director:lines.some(line=>line.supervisor&&line.sourceKey.replace(/:team:.*$/,'')===row.sourceKey.replace(/:team:.*$/,'')&&isReportDirector(String(line.values[14]??''),{Q:String(line.values[16]??'')}))}}))
}
export function editReportListRow(lines:ReportExcelLine[],review:ReportReviewEdits,original:ReportListRow,edited:WorkReportRow):ReportReviewEdits{
  const existing=lines.filter(line=>original.excelIds.includes(line.id)),used=new Set<string>()
  const patches={...review.patches},added=[...review.added],removed=new Set(review.removed)
  const participants=edited.reviewers?{...edited,assignees:edited.assignees.split(/[,，/\n·]+/).map(n=>n.trim()).filter(name=>!(edited.reviewers!.director&&isReportDirector(name))&&!(edited.reviewers!.officeHead&&isProductOfficeHead(name))).join(', ')}:edited
  const beforeValues=reportValues([original],true)
  const replacements=reportValues([participants],true).flatMap(proposed=>{
    const samePerson=existing.filter(line=>!used.has(line.id)&&String(line.values[14]??'')===String(proposed[14]??''))
    const matches=original.imported&&samePerson.length?samePerson:[samePerson[0]??existing.find(line=>!used.has(line.id)&&!String(line.values[14]??'').trim())]
    return matches.map(match=>{
      const values=[...proposed],id=match?.id??`manual:${crypto.randomUUID()}`
      used.add(id);removed.delete(id)
      if(match&&original.imported){
        const before=beforeValues.find(v=>String(v[14]??'')===String(values[14]??''))
        // A grouped task can contain repeated people with different teams/hours/dates.
        // Only fields actually changed in the task editor are written back.
        if(before)for(let col=0;col<34;col++)if(reportCellText(values[col],col)===reportCellText(before[col],col))values[col]=match.values[col]
      }
      if(!match)added.push({id,sourceKey:original.sourceKey,imported:edited.imported,values,afterId:original.excelIds[original.excelIds.length-1]})
      patches[id]=Object.fromEntries(values.map((value,col)=>[col,reportCellText(value,col)]))
      return id
    })
  })
  for(const line of existing)if(!used.has(line.id))removed.add(line.id)
  const order:string[]=[];let inserted=false
  for(const line of lines){if(original.excelIds.includes(line.id)){if(!inserted){order.push(...replacements);inserted=true}}else order.push(line.id)}
  if(edited.reviewers){
    const group=original.sourceKey.replace(/:team:.*$/,'')
    const heads=lines.filter(line=>line.supervisor&&line.sourceKey.replace(/:team:.*$/,'')===group)
    const active:string[]=[]
    for(const kind of ['officeHead','director'] as const){
      const existingHeads=heads.filter(line=>kind==='officeHead'?isProductOfficeHead(String(line.values[14]??'')):isReportDirector(String(line.values[14]??''),{Q:String(line.values[16]??'')}))
      if(!edited.reviewers[kind]){existingHeads.forEach(line=>removed.add(line.id));continue}
      if(existingHeads.length){const values=reportReviewerValues(edited,kind);patches[existingHeads[0].id]={...patches[existingHeads[0].id],...Object.fromEntries(values.slice(11,28).map((v,i)=>[i+11,String(v??'')]))};active.push(existingHeads[0].id);existingHeads.slice(1).forEach(line=>removed.add(line.id))}
      else{const id=`manual:reviewer:${crypto.randomUUID()}`;added.push({id,sourceKey:original.sourceKey,values:reportReviewerValues(edited,kind),supervisor:true,reviewer:kind});active.push(id)}
    }
    const headIds=new Set([...heads.map(line=>line.id),...active])
    const without=order.filter(id=>!headIds.has(id))
    const groupParticipants=new Set([...lines.filter(line=>!line.supervisor&&line.sourceKey.replace(/:team:.*$/,'')===group).map(line=>line.id),...replacements])
    const at=Math.max(-1,...without.map((id,index)=>groupParticipants.has(id)&&!removed.has(id)?index:-1))
    without.splice(at+1,0,...active);order.splice(0,order.length,...without)
  }
  return {...review,patches,added,removed:[...removed],order,common:{...review.common,...Object.fromEntries(replacements.map(id=>[`list:${id}`,{...edited.ow,_officeManual:edited.officeManual?'1':'0',_assigneeOrderManual:edited.assigneeOrderManual?'1':'0',_assigneesInitialized:edited.assigneesInitialized?'1':'0'}]))}}
}

export function selectReportExcelLines(fullExcelLines:ReportExcelLine[],listRows:ReportListRow[],excluded:Set<string>){
  const isSelected=(row:ReportListRow)=>!excluded.has(row.sourceKey)&&!row.excelIds.some(id=>excluded.has(`list:${id}`))
  const selectedTasks=listRows.filter(isSelected)
  const selectedIds=new Set(selectedTasks.flatMap(row=>row.excelIds))
  const selectedGroups=new Set(fullExcelLines.filter(row=>selectedIds.has(row.id)).map(row=>row.sourceKey.replace(/:team:.*$/,'')))
  const excludedImportedTasks=new Set(listRows.filter(row=>row.imported&&!isSelected(row)).map(row=>reportTaskIdentity(row.task)))
  return fullExcelLines.filter(row=>{
    if(selectedIds.has(row.id))return true
    // Imported reviewer rows belong in Excel even when absent from the task view.
    if(row.imported)return !excluded.has(row.sourceKey)&&!excluded.has(`list:${row.id}`)&&!excludedImportedTasks.has(reportTaskIdentity(String(row.values[5]??'')))
    return row.supervisor&&selectedGroups.has(row.sourceKey.replace(/:team:.*$/,''))
  }).map((row,index)=>({...row,values:row.values.map((value,col)=>col===0?index+1:value)}))
}

export function canEditReportCell(col:number,actual:boolean){
  return actual ? col===5||col>=31&&col<=33 : col>0&&col<31
}
