import { normalizeReportTeam } from './workReport'
import { reportTaskIdentity } from './reportTaskIdentity'
import { reportCellText, type ReportExcelLine, type ReportReviewEdits } from './workReportReview'
const text=(v:unknown)=>String(v??'').normalize('NFC').replace(/\s+/g,' ').trim()
const taskOf=(line:ReportExcelLine)=>reportTaskIdentity(text(line.values[5]))
const key=(line:ReportExcelLine)=>JSON.stringify([taskOf(line),line.supervisor?'reviewer':normalizeReportTeam(text(line.values[13])),text(line.values[14])])
const automatic=(line:ReportExcelLine)=>!line.imported&&(line.pptGenerated??line.id.startsWith('ppt:'))
export function reportImportReconciliation(current:ReportExcelLine[],incoming:ReportExcelLine[]){
  const tasks=new Set(incoming.map(taskOf)),identities=new Set(incoming.map(key)),originals=new Map<string,ReportExcelLine>()
  for(const line of incoming)if(!originals.has(key(line)))originals.set(key(line),line)
  const same=(a:ReportExcelLine,b:ReportExcelLine)=>a.values.slice(1).every((v,i)=>i+1===13?normalizeReportTeam(text(v))===normalizeReportTeam(text(b.values[i+1])):text(reportCellText(v,i+1))===text(reportCellText(b.values[i+1],i+1)))
  const replaced=current.filter(line=>tasks.has(taskOf(line))&&(automatic(line)||(line.imported&&(!originals.has(key(line))||!same(line,originals.get(key(line))!)))))
  return {unmatchedTasks:[...new Set(current.filter(line=>!tasks.has(taskOf(line))).map(taskOf))],ids:replaced.map(line=>line.id),excluded:replaced.filter(line=>!identities.has(key(line))).length,updated:replaced.filter(line=>identities.has(key(line))).length}
}
// The original Excel roster and values take precedence over PPT-generated defaults.
// Explicit manual additions remain intact; matching previously imported rows
// are reconciled too, so older downloaded/reuploaded files can be cleaned.
export function appendReportImport(current:ReportExcelLine[],review:ReportReviewEdits,incoming:ReportExcelLine[]){
  const reconciliation=reportImportReconciliation(current,incoming),replaced=new Set(reconciliation.ids)
  const seen=new Set(current.filter(line=>!replaced.has(line.id)).map(key)),sources=new Map<string,string>(),added:ReportExcelLine[]=[]
  const byTask=new Map<string,string>(),byTeam=new Map<string,string>()
  for(const line of current){const task=taskOf(line),team=normalizeReportTeam(text(line.values[13]));if(!byTask.has(task))byTask.set(task,line.sourceKey);const pair=JSON.stringify([task,team]);if(!byTeam.has(pair))byTeam.set(pair,line.sourceKey)}
  let duplicates=0
  const batch=crypto.randomUUID()
  for(const line of incoming){
    const identity=key(line)
    if(seen.has(identity)){duplicates++;continue}
    seen.add(identity)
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
