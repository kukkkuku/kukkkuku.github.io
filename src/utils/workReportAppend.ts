import { normalizeReportTeam } from './workReport'
import { reportTaskIdentity } from './reportTaskIdentity'
import type { ReportExcelLine, ReportReviewEdits } from './workReportReview'
const text=(v:unknown)=>String(v??'').normalize('NFC').replace(/\s+/g,' ').trim()
const key=(line:ReportExcelLine)=>JSON.stringify([reportTaskIdentity(text(line.values[5])),line.supervisor?'reviewer':normalizeReportTeam(text(line.values[13])),text(line.values[14])])
// Append only new task/person rows. Existing edits and the PPT source remain intact.
export function appendReportImport(current:ReportExcelLine[],review:ReportReviewEdits,incoming:ReportExcelLine[]){
  const seen=new Set(current.map(key)),sources=new Map<string,string>(),added:ReportExcelLine[]=[]
  let duplicates=0
  const batch=crypto.randomUUID()
  for(const line of incoming){
    const identity=key(line)
    if(seen.has(identity)){duplicates++;continue}
    seen.add(identity)
    const task=reportTaskIdentity(text(line.values[5])),team=normalizeReportTeam(text(line.values[13]))
    const existing=current.find(row=>reportTaskIdentity(text(row.values[5]))===task&&(line.supervisor||normalizeReportTeam(text(row.values[13]))===team))
    if(!sources.has(line.sourceKey))sources.set(line.sourceKey,existing?.sourceKey??`manual:upload:${batch}:${sources.size}`)
    added.push({...line,id:`manual:upload:${batch}:${added.length}`,sourceKey:sources.get(line.sourceKey)!,imported:true})
  }
  // Replace only empty placeholder people when real assignees arrive for that task/team.
  const placeholders=current.filter(row=>!row.supervisor&&!text(row.values[14])&&added.some(line=>!line.supervisor&&text(line.values[14])&&reportTaskIdentity(text(line.values[5]))===reportTaskIdentity(text(row.values[5]))&&normalizeReportTeam(text(line.values[13]))===normalizeReportTeam(text(row.values[13])))).map(row=>row.id)
  return {review:{...review,added:[...review.added,...added],removed:[...new Set([...review.removed,...placeholders])],...(review.order?{order:[...review.order,...added.map(row=>row.id)]}:{})},added:added.length,duplicates}
}
