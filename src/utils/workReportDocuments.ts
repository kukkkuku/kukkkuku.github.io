import { initializeReportStorage, reportStorageGet, reportStorageUpdate, reportStorageSet } from './reportStorage'
import { accountScope } from './accountScope'
import type { ReportImportAudit } from './workReportDataImport'
import type { ReportEdits, WorkReportRow } from './workReport'
import type { PptReportTemplate } from './pptReportTemplate'
import type { ReportReviewEdits } from './workReportReview'
import type { ReportFileKind } from './workReportAnnual'
import { readReportTemplate, type ReportTemplate } from './workReportExcel'

export interface ReportDocument {
  importAudit?:ReportImportAudit
  sourcePlanId?:string
  sourcePlanUpdatedAt?:string
  id:string; year:number; kind:ReportFileKind; storageBase:string; updatedAt:string
  ppt:PptReportTemplate|null; sourceRows:WorkReportRow[]; edits:ReportEdits; review:ReportReviewEdits; excluded:string[]; templateName:string|null
}
const listKey=()=>`work-report-documents:v1:${accountScope()}`
const activeKey=()=>`${listKey()}:active`
export const reportDocumentId=(year:number,kind:ReportFileKind)=>`${year}:${kind}`
export function readReportDocuments():ReportDocument[]{
  try{const value=JSON.parse(reportStorageGet(listKey())??'[]');return Array.isArray(value)?value.filter(d=>d&&Number.isInteger(d.year)&&['plan','actual'].includes(d.kind)&&Array.isArray(d.sourceRows)&&d.edits&&d.review&&Array.isArray(d.excluded)).sort((a,b)=>b.year-a.year||b.updatedAt.localeCompare(a.updatedAt)||a.kind.localeCompare(b.kind)):[]}catch{return []}
}
export function activeReportDocument():ReportDocument|null{
  try{return readReportDocuments().find(d=>d.id===reportStorageGet(activeKey()))??null}catch{return null}
}
export function markReportDocument(id:string){return reportStorageSet(activeKey(),id)}
export async function saveReportDocument(document:ReportDocument){
  await initializeReportStorage()
  const raw=await reportStorageUpdate(listKey(),current=>JSON.stringify([...(JSON.parse(current??'[]') as ReportDocument[]).filter(d=>d.id!==document.id),document]))
  const next=JSON.parse(raw) as ReportDocument[]
  await markReportDocument(document.id)
  return next.sort((a,b)=>b.year-a.year||b.updatedAt.localeCompare(a.updatedAt)||a.kind.localeCompare(b.kind))
}
export function reportDocumentFingerprint(document:Pick<ReportDocument,'year'|'kind'|'ppt'|'sourceRows'|'edits'|'review'|'excluded'|'templateName'>){
  return JSON.stringify([document.year,document.kind,document.ppt,document.sourceRows,document.edits,document.review,document.excluded,document.templateName])
}
function templateStore<T>(mode:IDBTransactionMode,operation:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('pace-work-report-templates',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('templates')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{const db=open.result,tx=db.transaction('templates',mode),request=operation(tx.objectStore('templates'));let result:T;request.onsuccess=()=>{result=request.result};tx.oncomplete=()=>{db.close();resolve(result)};tx.onerror=()=>{db.close();reject(tx.error)};tx.onabort=()=>{db.close();reject(tx.error)}}
  })
}
const templateKey=(id:string)=>`${accountScope()}:${id}`
export async function saveReportDocumentTemplate(id:string,template:ReportTemplate|null){
  if(template&&template.name!=='OW업무계획.xlsx')await templateStore('readwrite',store=>store.put({name:template.name,bytes:template.bytes},templateKey(id)))
}
export async function readReportDocumentTemplate(id:string):Promise<ReportTemplate|null>{
  const saved=await templateStore<{name:string;bytes:ArrayBuffer}|undefined>('readonly',store=>store.get(templateKey(id)))
  return saved?readReportTemplate(saved.bytes,saved.name):null
}

// 계획 원본과 참조를 공유하지 않는 별도 실적 작성본. 실적 날짜는 새로 입력한다.
export function actualDocumentFromPlan(plan:ReportDocument):ReportDocument{
  const actual:ReportDocument=JSON.parse(JSON.stringify(plan))
  actual.id=reportDocumentId(plan.year,'actual');actual.kind='actual';actual.updatedAt=new Date().toISOString()
  actual.sourcePlanId=plan.id
  actual.sourcePlanUpdatedAt=plan.updatedAt
  actual.storageBase=`work-report-document:v1:${accountScope()}:${actual.id}`
  for(const row of actual.sourceRows){row.actualStart='';row.actualMid='';row.actualEnd=''}
  for(const edit of Object.values(actual.edits)){edit.actualStart='';edit.actualMid='';edit.actualEnd=''}
  for(const patch of Object.values(actual.review.patches))for(const col of [31,32,33])patch[col]=''
  for(const line of actual.review.added)for(const col of [31,32,33])line.values[col]=null
  return actual
}
