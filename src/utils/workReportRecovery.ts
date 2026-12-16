import { reportStorageGet, reportStorageSet, reportStorageKeys, reportStorageWrite } from './reportStorage'
import { accountScope } from './accountScope'
import { readReportDocuments, saveReportDocument, type ReportDocument } from './workReportDocuments'
import type { ReportReviewEdits } from './workReportReview'
export interface RecoverableReport {key:string;copies:string[];year:number;kind:'plan'|'actual';rows:number;changes:number;raw:string}
export function recoverableReportDrafts():RecoverableReport[]{
  const scope=accountScope(),byRaw=new Map<string,RecoverableReport>()
  for(const key of reportStorageKeys()){
    if(!key.startsWith('work-report')||!key.includes(`:${scope}:`)||!key.endsWith(':excel'))continue
    const raw=reportStorageGet(key);if(!raw)continue
    try{const review=JSON.parse(raw) as ReportReviewEdits;if(!Array.isArray(review.added)||!review.patches||!review.added.length)continue
      const existing=byRaw.get(raw);if(existing){existing.copies.push(key);continue}
      const year=Number(key.match(/:year:(20\d{2}):excel$/)?.[1]);if(!year)continue
      byRaw.set(raw,{key,copies:[key],year,kind:key.includes(':actual:')?'actual':'plan',rows:review.added.length,changes:Object.keys(review.patches).length,raw})
    }catch{/* Unreadable originals are retained for backup. */}
  }
  return [...byRaw.values()].sort((a,b)=>b.rows-a.rows||b.changes-a.changes)
}
async function archive(value:unknown){return new Promise<void>((resolve,reject)=>{const open=indexedDB.open('pace-work-report-recovery',1);open.onupgradeneeded=()=>open.result.createObjectStore('snapshots');open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,tx=db.transaction('snapshots','readwrite');tx.objectStore('snapshots').put(value,crypto.randomUUID());tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>{db.close();reject(tx.error)};tx.onabort=()=>{db.close();reject(tx.error)}}})}
export async function restoreReportDraft(key:string):Promise<ReportDocument>{
  const candidate=recoverableReportDrafts().find(c=>c.key===key);if(!candidate)throw Error('복구할 편집본을 찾지 못했습니다. 원본은 변경하지 않았습니다.')
  const documents=readReportDocuments(),base=key.replace(/:year:20\d{2}:excel$/,''),source=documents.find(d=>d.storageBase===base),scope=accountScope(),id=`${candidate.year}:${candidate.kind}:recovered:${crypto.randomUUID()}`
  const document:ReportDocument={id,year:candidate.year,kind:candidate.kind,storageBase:`work-report-document:v1:${scope}:${id}`,updatedAt:new Date().toISOString(),ppt:source?.ppt??null,sourceRows:source?.sourceRows??[],edits:JSON.parse(reportStorageGet(key.slice(0,-6))??'{}'),review:JSON.parse(candidate.raw),excluded:source?.excluded??[],templateName:null,importAudit:{name:'복구된 임시 편집본',sheet:'브라우저에 보관된 데이터',imported:candidate.rows,skipped:0,issues:[]}}
  if(!source)document.review.added=document.review.added.map(line=>({...line,imported:true}))
  // Archive every original before any cleanup. Only byte-identical redundant
  // caches may be removed; the selected original and existing saved docs remain.
  const originals=Object.fromEntries(candidate.copies.map(k=>[k,reportStorageGet(k)]))
  await archive({createdAt:new Date().toISOString(),originals,documents,recoveredDocument:document})
  for(const duplicate of candidate.copies.slice(1))if(reportStorageGet(duplicate)===candidate.raw)await reportStorageWrite([[duplicate,null]])
  await saveReportDocument(document)
  return document
}
export function cachedReportReview(document:ReportDocument):ReportReviewEdits{
  try{const raw=reportStorageGet(`${document.storageBase}:year:${document.year}:excel`);if(raw){const v=JSON.parse(raw);if(v?.patches&&Array.isArray(v.added)&&Array.isArray(v.removed))return v}}catch{/* Preserve the saved document. */}
  return document.review
}
export function cachedReportEdits(document:ReportDocument){
  try{const raw=reportStorageGet(`${document.storageBase}:year:${document.year}`);if(raw){const v=JSON.parse(raw);if(v&&typeof v==='object'&&!Array.isArray(v))return v}}catch{/* Preserve the saved document. */}
  return document.edits
}

export async function trashReportDocument(id:string){
  const documents=readReportDocuments(),saved=documents.find(d=>d.id===id)
  if(!saved)return documents
  const document={...saved,review:cachedReportReview(saved),edits:cachedReportEdits(saved)}
  await archive({kind:'deleted-report',createdAt:new Date().toISOString(),document})
  const next=documents.filter(d=>d.id!==id),scope=accountScope()
  await reportStorageSet(`work-report-documents:v1:${scope}`,JSON.stringify(next))
  if(reportStorageGet(`work-report-documents:v1:${scope}:active`)===id)await reportStorageWrite([[`work-report-documents:v1:${scope}:active`,null]])
  return next
}
export async function deletedReportDocuments():Promise<ReportDocument[]>{
  return new Promise((resolve,reject)=>{const open=indexedDB.open('pace-work-report-recovery',1);open.onupgradeneeded=()=>open.result.createObjectStore('snapshots');open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,tx=db.transaction('snapshots','readonly'),request=tx.objectStore('snapshots').getAll();tx.oncomplete=()=>{db.close();const ids=new Set(readReportDocuments().map(d=>d.id)),scope=accountScope();resolve(request.result.filter(v=>v.kind==='deleted-report'&&v.document.storageBase.includes(`:${scope}:`)&&!ids.has(v.document.id)).map(v=>v.document))};tx.onerror=()=>{db.close();reject(tx.error)}}})
}
export async function archiveReportBeforeOverwrite(document:ReportDocument){
  await archive({kind:'before-overwrite',createdAt:new Date().toISOString(),document,edits:reportStorageGet(`${document.storageBase}:year:${document.year}`),review:reportStorageGet(`${document.storageBase}:year:${document.year}:excel`)})
}
