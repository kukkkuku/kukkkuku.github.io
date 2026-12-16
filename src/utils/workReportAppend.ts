import { normalizeReportTeam } from './workReport'
import { reportTaskIdentity } from './reportTaskIdentity'
import { reportCellText, type ReportExcelLine, type ReportReviewEdits } from './workReportReview'
const text=(v:unknown)=>String(v??'').normalize('NFC').replace(/\s+/g,' ').trim()
const taskOf=(line:ReportExcelLine)=>reportTaskIdentity(text(line.values[5]))
const key=(line:ReportExcelLine)=>JSON.stringify([taskOf(line),line.supervisor?'reviewer':normalizeReportTeam(text(line.values[13])),text(line.values[14])])
const automatic=(line:ReportExcelLine)=>!line.imported&&(line.pptGenerated??line.id.startsWith('ppt:'))
const signature=(line:ReportExcelLine)=>JSON.stringify(line.values.slice(1).map((v,i)=>i+1===13?normalizeReportTeam(text(v)):text(reportCellText(v,i+1))))
const multiset=(lines:ReportExcelLine[])=>{const counts=new Map<string,number>();for(const l of lines)counts.set(signature(l),(counts.get(signature(l))??0)+1);return counts}
export function reportImportReconciliation(current:ReportExcelLine[],incoming:ReportExcelLine[]){
  const tasks=new Set(incoming.map(taskOf)),identities=new Set(incoming.map(key)),replaced:ReportExcelLine[]=[]
  for(const task of tasks){const old=current.filter(l=>taskOf(l)===task&&(automatic(l)||l.imported)),next=incoming.filter(l=>taskOf(l)===task),a=multiset(old),b=multiset(next);if(old.some(automatic)||a.size!==b.size||[...a].some(([k,n])=>b.get(k)!==n))replaced.push(...old)}
  return {unmatchedTasks:[...new Set(current.filter(line=>!tasks.has(taskOf(line))).map(taskOf))],ids:replaced.map(line=>line.id),excluded:replaced.filter(line=>!identities.has(key(line))).length,updated:replaced.filter(line=>identities.has(key(line))).length}
}
// The original Excel roster and values take precedence over PPT-generated defaults.
// Explicit manual additions remain intact; matching previously imported rows
// are reconciled too, so older downloaded/reuploaded files can be cleaned.
export function appendReportImport(current:ReportExcelLine[],review:ReportReviewEdits,incoming:ReportExcelLine[]){
  const reconciliation=reportImportReconciliation(current,incoming),replaced=new Set(reconciliation.ids)
  const seen=multiset(current.filter(line=>!replaced.has(line.id))),sources=new Map<string,string>(),added:ReportExcelLine[]=[]
  const byTask=new Map<string,string>(),byTeam=new Map<string,string>()
  for(const line of current){const task=taskOf(line),team=normalizeReportTeam(text(line.values[13]));if(!byTask.has(task))byTask.set(task,line.sourceKey);const pair=JSON.stringify([task,team]);if(!byTeam.has(pair))byTeam.set(pair,line.sourceKey)}
  let duplicates=0
  const batch=crypto.randomUUID()
  for(const line of incoming){
    const identity=signature(line),remaining=seen.get(identity)??0
    if(remaining>0){seen.set(identity,remaining-1);duplicates++;continue}
    const task=taskOf(line),team=normalizeReportTeam(text(line.values[13]))
    const existing=line.supervisor?byTask.get(task):byTeam.get(JSON.stringify([task,team]))
    if(!sources.has(line.sourceKey))sources.set(line.sourceKey,existing??`manual:upload:${batch}:${sources.size}`)
    added.push({...line,id:`manual:upload:${batch}:${added.length}`,sourceKey:sources.get(line.sourceKey)!,pptGenerated:false,imported:true})
  }
  const peopleAdded=new Set(added.filter(line=>!line.supervisor&&text(line.values[14])).map(line=>JSON.stringify([taskOf(line),normalizeReportTeam(text(line.values[13]))])))
  const placeholders=current.filter(row=>!row.supervisor&&!text(row.values[14])&&peopleAdded.has(JSON.stringify([taskOf(row),normalizeReportTeam(text(row.values[13]))]))).map(row=>row.id)
  const removedNow=new Set([...reconciliation.ids,...placeholders])
  return {before:current.length,after:current.length-removedNow.size+added.length,unmatchedTasks:reconciliation.unmatchedTasks,review:{...review,added:[...review.added,...added],removed:[...new Set([...review.removed,...reconciliation.ids,...placeholders])],...(review.order?{order:[...review.order,...added.map(row=>row.id)]}:{})},added:added.length,duplicates,pptExcluded:reconciliation.excluded,pptUpdated:reconciliation.updated}
}
