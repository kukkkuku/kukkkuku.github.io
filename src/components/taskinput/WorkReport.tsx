import { reportStorageGet, reportStorageWrite } from '../../utils/reportStorage'
import { cachedReportReview, cachedReportEdits, recoverableReportDrafts, restoreReportDraft, trashReportDocument, deletedReportDocuments, archiveReportBeforeOverwrite } from '../../utils/workReportRecovery'
import { syncReportTasks, sharedTaskErrorMessage, SHARED_TASK_SYNC_PAUSED, SHARED_TASK_EVENT } from '../../utils/sharedReportTasks'
import { reportLiveIssues } from '../../utils/workReportIssues'
import WorkReportCorrections from './WorkReportCorrections'
import { appendReportImport, reportImportReconciliation } from '../../utils/workReportAppend'
import { actualUpdates } from '../../utils/workReportActualSync'
import { reportTeamAssignees, reportPersonRank } from '../../utils/reportAssignments'
import { normalizeReportName } from '../../utils/reportDirectors'
import { findReportPerson, isReportDirector } from '../../utils/reportDirectors'
import { reportTaskCount, reportTaskIdentity } from '../../utils/reportTaskIdentity'
import FileChip from '../ui/FileChip'
import { readWorkReportData, type ReportDataImport, type ReportImportAudit } from '../../utils/workReportDataImport'
import WorkReportImportDialog from './WorkReportImportDialog'
import { getConnectedEmail } from '../../utils/googleDrive'
import { actualDocumentFromPlan, activeReportDocument, readReportDocuments, markReportDocument, saveReportDocument, reportDocumentId, reportDocumentFingerprint, saveReportDocumentTemplate, readReportDocumentTemplate, type ReportDocument } from '../../utils/workReportDocuments'
import { annualReportEdits, legacyReportYear, reportOutputLines, reportOutputName, type ReportFileKind } from '../../utils/workReportAnnual'
import { matchesReportView, filterReportExcel } from '../../utils/workReportFilters'
import Select from '../ui/Select'
import { canonicalReportTeam } from '../../utils/reportTeams'
import WorkReportExcelView from './WorkReportExcelView'
import { reportCellText, reportExcelLines, applyReportReview, reportReviewValues, reportReviewToTasks, emptyReportReview, type ReportReviewEdits, type ReportExcelLine, editReportListRow, type ReportListRow } from '../../utils/workReportReview'
import { readReportMembers, reportRowDefaults } from '../../utils/workReportDefaults'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, FileSpreadsheet, Pencil, RotateCcw, Upload, Plus, Save, FilePenLine, Trash2, Settings2 } from 'lucide-react'
import Button from '../Button'
import IconButton from '../IconButton'
import Modal from '../ui/Modal'
import { icSm } from '../ui/icon'
import { accountScope } from '../../utils/accountScope'
import { saveGeneratedExcel } from '../../utils/localSave'
import { buildWorkReportRows, reportEditsFor, normalizeReportTeam, reportSourceKey, type ReportEdits, type WorkReportRow } from '../../utils/workReport'
import { buildWorkReportExcelValues, readReportTemplate, type ReportTemplate } from '../../utils/workReportExcel'
import { readPptReportTemplate, pptCriteriaRows, pptCriteriaYear, type PptReportTemplate } from '../../utils/pptReportTemplate'
import { workReportToProgress } from '../../utils/workReportProgress'
import { downloadProgressExcel } from '../../utils/progressExport'
import { useAccessData } from '../../hooks/useAccessData'
import WorkReportForm, { REPORT_DATES } from './WorkReportForm'
import { splitReportPeople } from '../../utils/workReport'
import type { ReportPerson } from '../../utils/workReportExcel'
import type { Drafts, ProgressData } from '../../utils/progressBoard'

const inputClass = 'h-8 w-full rounded-control border border-separator bg-white px-2.5 text-sm'

function readEdits(key: string): ReportEdits {
  try { const v = JSON.parse(reportStorageGet(key) ?? '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {} } catch { return {} }
}
function readReview(key:string):ReportReviewEdits{
  try{const value=JSON.parse(reportStorageGet(key)??'null');return value&&value.patches&&Array.isArray(value.removed)&&Array.isArray(value.added)?value:emptyReportReview()}catch{return emptyReportReview()}
}
export default function WorkReport({ data, drafts, l1s, onCreateProgress, onReadProgress }: { onReadProgress?:()=>Promise<ProgressData>;onCreateProgress?:(year:number,rows:WorkReportRow[])=>void;data: ProgressData; drafts: Drafts; l1s: string[] }) {
  const [initialDocument]=useState(activeReportDocument)
  const [documents,setDocuments]=useState(readReportDocuments)
  const [documentId,setDocumentId]=useState(initialDocument?.id??'')
  const [sourcePlanId,setSourcePlanId]=useState(initialDocument?.sourcePlanId)
  const [sourcePlanUpdatedAt,setSourcePlanUpdatedAt]=useState(initialDocument?.sourcePlanUpdatedAt)
  const [recentPlanId,setRecentPlanId]=useState(initialDocument?.kind==='plan'?initialDocument.id:initialDocument?.sourcePlanId)
  const [savedFingerprint,setSavedFingerprint]=useState(()=>initialDocument?reportDocumentFingerprint(initialDocument):'')
  const [sourceSnapshot,setSourceSnapshot]=useState<WorkReportRow[]|null>(initialDocument?.sourceRows??[])
  const [pptTemplate, setPptTemplate] = useState<PptReportTemplate | null>(initialDocument?.ppt??null)
  const [reportYear, setReportYear] = useState(initialDocument?.year??data.year ?? new Date().getFullYear())
  const [storageBase,setStorageBase] = useState(initialDocument?.storageBase??`work-report:v1:${accountScope()}:${reportSourceKey(data)}`)
  const [creating,setCreating]=useState(false)
  const [rebuildFile,setRebuildFile]=useState<File|null>(null)
  const [rebuildError,setRebuildError]=useState('')
  const [replaceId,setReplaceId]=useState('')
  const [planId,setPlanId]=useState('')
  const [rebuildMode,setRebuildMode]=useState<'replace'|'new'>('new')
  const [showUpdates,setShowUpdates]=useState(false)
  const [progressSnapshot,setProgressSnapshot]=useState<ProgressData|null>(null)
  const [updateKeys,setUpdateKeys]=useState<Set<string>>(new Set())
  const [importPreview,setImportPreview]=useState<ReportDataImport|null>(null)
  const [importTemplate,setImportTemplate]=useState<ReportTemplate|null>(null)
  const [templateOnlyApproved,setTemplateOnlyApproved]=useState(false)
  const [importAudit,setImportAudit]=useState<ReportImportAudit|undefined>(initialDocument?.importAudit)
  const [showImportIssues,setShowImportIssues]=useState(false)
  const [deleteDocumentId,setDeleteDocumentId]=useState('')
  const [trashedDocuments,setTrashedDocuments]=useState<ReportDocument[]|null>(null)
  const [showRecovery,setShowRecovery]=useState(false)
  const recoveryCandidates=showRecovery?recoverableReportDrafts():[]
  const importRef=useRef<HTMLInputElement>(null)
  const [newYear,setNewYear]=useState(reportYear)
  const [newKind,setNewKind]=useState<ReportFileKind>('plan')
  const legacyYear=legacyReportYear(readEdits(storageBase),data.year??new Date().getFullYear(),readReview(`${storageBase}:excel`))
  const storageKey=`${storageBase}:year:${reportYear}`
  const [fileKind,setFileKind]=useState<ReportFileKind>(initialDocument?.kind??'plan')
  const source = useMemo(() => {
    const rows=sourceSnapshot??(pptTemplate?pptCriteriaRows(pptTemplate):buildWorkReportRows(data,drafts,l1s))
    return rows.map(row=>{const copy={...row};for(const [key]of REPORT_DATES){const match=copy[key].match(/^(20\d{2})/);if(match&&Number(match[1])!==reportYear)copy[key]=''}return copy})
  }, [data,drafts,l1s,pptTemplate,reportYear,sourceSnapshot])
  const [edits, setEdits] = useState<ReportEdits>(() => initialDocument?cachedReportEdits(initialDocument):annualReportEdits(storageBase,reportYear,legacyYear))
  const [cacheError, setCacheError] = useState('')
  const [planStage,setPlanStage]=useState<'task'|'plan'>(initialDocument?.importAudit&&!initialDocument?.ppt?'plan':'task')
  const [view,setView]=useState<'list'|'excel'>(initialDocument?.kind==='actual'||(initialDocument?.importAudit&&!initialDocument?.ppt)?'excel':'list')
  const stage=fileKind==='actual'?'actual':planStage
  const reviewKey=`${storageKey}:excel`
  const [review,setReview]=useState<ReportReviewEdits>(()=>initialDocument?cachedReportReview(initialDocument):readReview(reportStorageGet(`${storageKey}:excel`)!==null?`${storageKey}:excel`:reportYear===legacyYear?`${storageBase}:excel`:`${storageKey}:excel`))
  function changeReportYear(year:number){
    if(year===reportYear)return
    const saved=documents.find(d=>d.year===year&&d.kind===fileKind);if(saved){void openDocument(saved);return}
    setDocumentId('');setSavedFingerprint('')
    setEdits(annualReportEdits(storageBase,year,legacyYear))
    const key=`${storageBase}:year:${year}:excel`
    setReview(readReview(reportStorageGet(key)!==null?key:year===legacyYear?`${storageBase}:excel`:key))
    setExcluded(new Set());resetFilters();setMessage('');setReportYear(year)
  }
  useEffect(()=>{let active=true;void reportStorageWrite([[reviewKey,JSON.stringify(review)],[storageKey,JSON.stringify(edits)]]).then(()=>{if(active)setCacheError('')},()=>{if(active)setCacheError('임시 저장하지 못했습니다. 화면을 유지하고 엑셀을 다운로드해 주세요.')});return()=>{active=false}},[review,reviewKey,edits,storageKey])
  const [excluded, setExcluded] = useState<Set<string>>(()=>new Set(initialDocument?.excluded??[]))
  const [query, setQuery] = useState('')
  const [activeTab,setActiveTab]=useState('')
  const [teamFilter,setTeamFilter]=useState('')
  const [lv1,setLv1]=useState('')
  const [lv2,setLv2]=useState('')
  const [lv3,setLv3]=useState('')
  const filters={team:teamFilter,lv1:activeTab||lv1,lv2,lv3,query}
  function resetFilters(){setActiveTab('');setTeamFilter('');setLv1('');setLv2('');setLv3('');setQuery('')}

  const [template, setTemplate] = useState<ReportTemplate | null>(null)
  const defaultTemplate=useRef<ReportTemplate|null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const pptRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let active=true
    fetch(`${import.meta.env.BASE_URL}templates/ow-work-report.xlsx`)
      .then(r=>{if(!r.ok)throw new Error('기본 OW 양식을 불러오지 못했습니다.');return r.arrayBuffer()})
      .then(bytes=>readReportTemplate(bytes,'OW업무계획.xlsx'))
      .then(async next=>{defaultTemplate.current=next;const restored=initialDocument?.templateName?await readReportDocumentTemplate(initialDocument.id):null;if(initialDocument?.templateName&&!restored)throw new Error('저장된 엑셀 양식을 찾지 못했습니다. 양식을 다시 선택해 주세요.');if(active)setTemplate(restored??next)})
      .catch(e=>{if(active)setError(e instanceof Error?e.message:'기본 OW 양식을 불러오지 못했습니다.')})
    return ()=>{active=false}
  }, [])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const { data: access } = useAccessData()
  const [formError, setFormError] = useState('')
  const [editCopy, setEditCopy] = useState<WorkReportRow | null>(null)
  const personMap = new Map<string, ReportPerson>()
  for(const p of template?.people??[])personMap.set(`${normalizeReportTeam(p.team)}|${p.name}`,p)
  for(const p of readReportMembers()){
    const team=canonicalReportTeam(p.team||'디자인연구소'),key=`${normalizeReportTeam(team)}|${p.name}`
    personMap.set(key,{...p,team,info:{...personMap.get(key)?.info,...p.info}})
  }
  const supplementalPeople=new Map(personMap)
  if(access?.users.length)personMap.clear()
  for(const p of access?.users??[])if(p.name&&(p.team||isReportDirector(p.name,{Q:p.memo??''}))){
    const team=canonicalReportTeam(p.team||'디자인연구소'),key=`${normalizeReportTeam(team)}|${p.name}`
    const title=isReportDirector(p.name,findReportPerson([...supplementalPeople.values()],p.name,team)?.info)?'연구소장':p.memo?.match(/연구소장|실장|팀장/)?.[0]??(p.role==='leader'?'팀장':'팀원')
    const grade=p.grade?.trim()||p.memo?.match(/G[1-9]|사원|주임|대리|과장|차장|부장|상무|전무/)?.[0]
    const mapped=grade?({G4:'대리',G5:'과장',G6:'차장',G7:'부장'} as Record<string,string>)[grade]??grade:''
    personMap.set(key,{name:p.name,team,info:{...(isReportDirector(p.name,{Q:title})?findReportPerson([...supplementalPeople.values()],p.name,team)?.info:supplementalPeople.get(key)?.info),Q:title,...(mapped?{P:mapped}:{})}})
  }
  if(!access?.users.length)for(const row of source)for(const name of splitReportPeople(row.assignees)){const key=`${normalizeReportTeam(row.team)}|${name}`;if(row.team&&!personMap.has(key))personMap.set(key,{name,team:row.team,info:{}})}
  const people=[...personMap.values()]
  const rows = source.map((r) => reportRowDefaults({ ...r, ...reportEditsFor(r,edits), key: r.key, months: r.months }, people, !!template?.fields?.includes('Z'),reportYear))
  const baseExcel=reportExcelLines(rows,findReportPerson(people,'김의석','디자인연구소'),people.find(person=>normalizeReportName(person.name)==='김용진'))
  const fullExcelLines=applyReportReview(baseExcel,review).map(line=>{if(line.imported||line.values[28]||review.patches[line.id]?.[28]!==undefined)return line;const values=[...line.values];values[28]=`${reportYear}-01-02`;return {...line,values}})
  const linkInstance=useRef(crypto.randomUUID())
  const [linkTick,setLinkTick]=useState(0)
  const [linkError,setLinkError]=useState('')
  useEffect(()=>{const refresh=()=>setLinkTick(n=>n+1);window.addEventListener(SHARED_TASK_EVENT,refresh);window.addEventListener('storage',refresh);return()=>{window.removeEventListener(SHARED_TASK_EVENT,refresh);window.removeEventListener('storage',refresh)}},[])
  const linkFingerprint=JSON.stringify(fullExcelLines)
  useEffect(()=>{if(SHARED_TASK_SYNC_PAUSED)return;let active=true;void syncReportTasks(fullExcelLines,reportYear,`report:${documentId||storageBase}:${fileKind}:${linkInstance.current}`,fileKind).then(patches=>{if(!active)return;setLinkError('');if(Object.keys(patches).length)setReview(old=>({...old,patches:Object.fromEntries([...new Set([...Object.keys(old.patches),...Object.keys(patches)])].map(id=>[id,{...old.patches[id],...patches[id]}]))}))},e=>{if(active)setLinkError(sharedTaskErrorMessage(e))});return()=>{active=false}},[linkFingerprint,reportYear,documentId,fileKind,storageBase,linkTick])
  const planCriteria=documents.find(document=>document.year===reportYear&&document.kind==='plan'&&document.ppt)?.ppt
  const criteriaTemplate=(fileKind==='actual'?planCriteria:null)??pptTemplate??planCriteria??documents.find(document=>document.year===reportYear&&document.ppt)?.ppt
  const taskSources=useMemo(()=>criteriaTemplate?[...rows,...pptCriteriaRows(criteriaTemplate)]:rows,[rows,criteriaTemplate])
  const listRows=reportReviewToTasks(fullExcelLines,taskSources,review.common,true)
  const isSelected=(row:ReportListRow)=>!excluded.has(row.sourceKey)&&!row.excelIds.some(id=>excluded.has(`list:${id}`))
  const filtered=listRows.filter(row=>matchesReportView(row,filters))
  const listGroups=new Map<string,ReportListRow[]>()
  for(const row of filtered){const key=JSON.stringify([row.category.normalize('NFC').replace(/\s+/g,''),row.group.normalize('NFC').replace(/\s+/g,'')]);listGroups.set(key,[...(listGroups.get(key)??[]),row])}
  const listDisplayRows=[...listGroups.values()].flat()
  const groupStarts=new Map([...listGroups.values()].map(group=>[group[0].key,group]))
  const selected=filtered.filter(isSelected)
  const selectedTasks=listRows.filter(isSelected)
  const selectedIds=new Set(selectedTasks.flatMap(row=>row.excelIds))
  const selectedGroups=new Set(fullExcelLines.filter(row=>selectedIds.has(row.id)).map(row=>row.sourceKey.replace(/:team:.*$/,'')))
  const excludedImportedTasks=new Set(listRows.filter(row=>row.imported&&!isSelected(row)).map(row=>reportTaskIdentity(row.task)))
  const allExcelLines=fullExcelLines.filter(row=>{
    if(selectedIds.has(row.id))return true
    // Imported reviewer rows belong in Excel even when absent from the task view.
    if(row.imported)return !excluded.has(row.sourceKey)&&!excluded.has(`list:${row.id}`)&&!excludedImportedTasks.has(reportTaskIdentity(String(row.values[5]??'')))
    return row.supervisor&&selectedGroups.has(row.sourceKey.replace(/:team:.*$/,''))
  }).map((row,index)=>({...row,values:row.values.map((value,col)=>col===0?index+1:value)}))
  const excelLines=filterReportExcel(allExcelLines,filters)
  const filterRows=listRows
  const teamOptions=new Map(filterRows.filter(r=>r.team).map(r=>[normalizeReportTeam(r.team),canonicalReportTeam(r.team)]))

  const lv2Options=[...new Set(filterRows.filter(r=>(!teamFilter||normalizeReportTeam(r.team)===teamFilter)&&(!(activeTab||lv1)||r.category===(activeTab||lv1))).map(r=>r.group).filter(Boolean))]
  const lv3Options=[...new Set(filterRows.filter(r=>(!teamFilter||normalizeReportTeam(r.team)===teamFilter)&&(!(activeTab||lv1)||r.category===(activeTab||lv1))&&(!lv2||r.group===lv2)).map(r=>r.task).filter(Boolean))]
  const outputLines=reportOutputLines(allExcelLines,fileKind)
  const visibleOutputLines=reportOutputLines(excelLines,fileKind)
  const tabs=[...new Set(filterRows.map(r=>r.category).filter(Boolean))]
  const selectedCount=outputLines.length
  const unimportedTemplate=!!template&&template.name!=='OW업무계획.xlsx'&&!importAudit&&!templateOnlyApproved&&(template.dataRowCount??0)>selectedCount
  function editExcelCell(id:string,col:number,value:string){
    const extra:Record<number,string>=col===25?(value==='만족도'?{26:'점',27:'100'}:value==='달성률'?{26:'%',27:'100'}:{}):col===16?{17:/팀장|실장|연구소장/.test(value)?'점검':'수행'}:{}
    setReview(old=>({...old,patches:{...old.patches,[id]:{...old.patches[id],...extra,[col]:value}}}))
  }
  function addExcelLine(after?:ReportExcelLine){
    const withOrder=(old:ReportReviewEdits,newRows:ReportExcelLine[])=>{const order=fullExcelLines.map(row=>row.id);const at=after?order.indexOf(after.id):order.length;order.splice(at<0?order.length:at+(after&&!after.supervisor?1:0),0,...newRows.map(row=>row.id));return {...old,added:[...old.added,...newRows],order}}

    const id=`manual:${crypto.randomUUID()}`
    const basis=after?.supervisor?excelLines.find(r=>!r.supervisor&&r.sourceKey===after.sourceKey):after
    const values=basis?[...basis.values]:Array(34).fill(null)
    values[0]=null;values[14]='';values[15]='';values[16]='팀원';values[17]='수행';values[22]=null;values[23]=null;values[24]=null
    values[28]=values[28]||`${reportYear}-01-02`;values[11]='디자인연구소';values[18]='○';values[20]='○'
    const line:ReportExcelLine&{afterId?:string}={id,sourceKey:after?.sourceKey??id,values,afterId:after?.id}
    if(!after){
      values[5]='새 업무';values[3]=activeTab||lv1||(tabs.length===1?tabs[0]:'')
      const same=listRows.find(row=>row.category===values[3])
      const mine=access?.users.find(user=>user.email.toLowerCase()===(getConnectedEmail()??'').toLowerCase())?.team
      values[1]=same?.area??'';values[4]=same?.group??'';values[7]=same?.group??'';values[6]='일반';values[12]=same?.ow?.M??'';values[13]=canonicalReportTeam(mine||same?.team||'');values[25]='적기완료'
      const supervisor:ReportExcelLine&{afterId?:string}={id:`${id}:supervisor`,sourceKey:id,values:[...values],supervisor:true,afterId:id}
      supervisor.values[11]='디자인연구소';supervisor.values[12]='';supervisor.values[13]='디자인연구소';supervisor.values[14]='김의석';supervisor.values[15]=findReportPerson(people,'김의석','디자인연구소')?.info.P??'';supervisor.values[16]='연구소장';supervisor.values[17]='점검'
      setReview(old=>withOrder(old,[line,supervisor]));if(view==='list'){const added=reportReviewToTasks([line],[],{},true)[0];if(added)openEdit(reportRowDefaults(added,people,!!template?.fields?.includes('Z'),reportYear))}
    }else setReview(old=>withOrder(old,[line]))
  }

  function removeLines(ids:string[]){setReview(old=>({...old,removed:[...new Set([...old.removed,...ids])],removedBatches:[...(old.removedBatches??[]),ids]}))}
  function undoRemoval(){setReview(old=>{const batch=old.removedBatches?.[old.removedBatches.length-1]??old.removed.slice(-1);return {...old,removed:old.removed.filter(id=>!batch.includes(id)),removedBatches:old.removedBatches?.slice(0,-1)}})}
  const importReconciliation=importPreview?reportImportReconciliation(fullExcelLines,importPreview.lines):null
  const allSelected = filtered.length > 0 && selected.length === filtered.length
  async function loadData(file:File){
    setBusy(true);setError('')
    try{
      const bytes=await file.arrayBuffer(),next=await readWorkReportData(bytes,file.name)
      let output:ReportTemplate|null=null
      try{output=await readReportTemplate(bytes,file.name)}catch{/* 다른 열 배치는 기본 OW 출력 양식 사용 */}
      setImportTemplate(output);setImportPreview(next)
    }
    catch(e){setError(e instanceof Error?e.message:'엑셀 데이터를 읽지 못했습니다.')}
    finally{setBusy(false);if(importRef.current)importRef.current.value=''}
  }
  const [scheduleUndo,setScheduleUndo]=useState<{lineId:string;col:number;before:string;after:string}[]>([])
  function applyScheduleBatch(changes:{lineId:string;col:number;value:string}[]){
    const entries=changes.map(change=>({...change,before:reportCellText(fullExcelLines.find(line=>line.id===change.lineId)?.values[change.col]??null,change.col),after:change.value}))
    setScheduleUndo(entries)
    setReview(old=>{const patches={...old.patches};for(const change of entries)patches[change.lineId]={...patches[change.lineId],[change.col]:change.after};return {...old,patches}})
  }
  function undoScheduleBatch(){setReview(old=>{const patches={...old.patches};for(const change of scheduleUndo)if(patches[change.lineId]?.[change.col]===change.after)patches[change.lineId]={...patches[change.lineId],[change.col]:change.before};return {...old,patches}});setScheduleUndo([])}
  const liveIssues=reportLiveIssues(fullExcelLines,reportYear).filter(i=>review.keptIssues?.[i.key]!==i.signature)
  function keepHours(){setReview(old=>({...old,keptIssues:{...old.keptIssues,...Object.fromEntries(liveIssues.filter(i=>i.kind==='hours').map(i=>[i.key,i.signature]))}}))}
  function calculateHours(){setReview(old=>{const patches={...old.patches};for(const i of liveIssues.filter(i=>i.kind==='hours'))patches[i.lineId]={...patches[i.lineId],[i.col]:i.suggestion!};return {...old,patches}})}
  function applyImport(year:number,kind:ReportFileKind,replaceRows:boolean){
    if(!importPreview)return
    if(listRows.length&&(year!==reportYear||kind!==fileKind)){setError('현재 작성본과 같은 연도·구분으로 업로드해 주세요. 다른 연도는 먼저 다시 만들기로 작성본을 선택해 주세요.');return}
    const {lines,...audit}=importPreview
    const merged=replaceRows
      ?appendReportImport([], {...emptyReportReview(),removed:[...new Set([...review.removed,...baseExcel.map(row=>row.id)])]},lines)
      :appendReportImport(fullExcelLines,review,lines)
    if(replaceRows){setExcluded(new Set());setScheduleUndo([]);if(importTemplate)setTemplate(importTemplate)}
    if(!listRows.length){setTemplate(importTemplate??defaultTemplate.current);setReportYear(year);setFileKind(kind);setSourceSnapshot([]);setPptTemplate(null);setEdits({});setExcluded(new Set());setStorageBase(documentId?`work-report-document:v1:${accountScope()}:${documentId}`:`work-report-import:v1:${accountScope()}:${crypto.randomUUID()}`);setDocumentId(documentId||`${reportDocumentId(year,kind)}:${crypto.randomUUID()}`);setSavedFingerprint('')}
    setReview(merged.review);setImportAudit(audit);setTemplateOnlyApproved(true);resetFilters();setView('excel');setPlanStage('plan');setImportPreview(null);setError('');setMessage(replaceRows?`기존 ${fullExcelLines.length}행을 엑셀 ${merged.after}행으로 교체했습니다. 확인 후 저장해 주세요.`:`엑셀 ${merged.added}행을 반영했습니다. 전체 ${merged.before} → ${merged.after}행입니다. 같은 과제에서 원본 명단에 없는 ${merged.pptExcluded}행을 제외하고 ${merged.pptUpdated}행을 원본 값으로 교체했습니다. 원본에 없는 PPT 자동 생성·이전 업로드 과제는 제외했습니다. 직접 추가한 과제는 유지합니다. 기존·업로드 중복 ${merged.duplicates}행은 추가하지 않았습니다. 확인 후 저장해 주세요.`)
  }
  async function loadTemplate(file: File) {
    setBusy(true); setError(''); setMessage('')
    try {
      const bytes=await file.arrayBuffer(),next=await readReportTemplate(bytes,file.name)
      if(next.dataRowCount&&fileKind==='plan'){setImportTemplate(next);setImportPreview(await readWorkReportData(bytes,file.name))}
      else{setTemplate(next);setTemplateOnlyApproved(true);setMessage('빈 출력 양식을 불러왔습니다. 현재 업무 데이터는 유지됩니다.')}
    }
    catch (e) { setError(e instanceof Error ? e.message : '양식을 읽지 못했습니다.') }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = '' }
  }
  async function loadCriteria(file: File) {
    setBusy(true); setError(''); setMessage('')
    try {
      const next=await readPptReportTemplate(await file.arrayBuffer(),file.name)
      const nextRows=pptCriteriaRows(next)
      setPlanStage('task');setView('list');setPptTemplate(next);setSourceSnapshot(null);setReview(emptyReportReview());setEdits({});setImportAudit(undefined);resetFilters();setExcluded(new Set())
      const year=pptCriteriaYear(next);if(year&&year!==reportYear){setReportYear(year);setDocumentId(`${reportDocumentId(year,'plan')}:${crypto.randomUUID()}`);setSavedFingerprint('')}
      setMessage(`${nextRows.length}개 업무기준을 불러왔습니다.`)
    }catch(e){setError(e instanceof Error?e.message:'PPT를 읽지 못했습니다.')}
    finally{setBusy(false);if(pptRef.current)pptRef.current.value=''}
  }
  async function downloadProgress() {
    setBusy(true);setError('');setMessage('')
    try { const progress=workReportToProgress(reportReviewToTasks(outputLines,taskSources,{},false,true),reportYear);await downloadProgressExcel(progress,{edits:{},newRows:[]},[...new Set(progress.rows.map(r=>r.l1))]);setMessage('같은 입력값으로 추진현황 엑셀을 만들었습니다. 추진현황에서 불러와 사용할 수 있습니다.') }
    catch(e){setError(e instanceof Error?e.message:'추진현황을 만들지 못했습니다.')}
    finally{setBusy(false)}
  }
  async function download() {
    if(unimportedTemplate){setError('출력 양식의 업무 데이터가 아직 불러와지지 않았습니다. 아래 안내에서 전체 데이터를 불러와 주세요.');return}
    setBusy(true); setError(''); setMessage('')
    try {
      const saved = await saveGeneratedExcel(()=>buildWorkReportExcelValues(template,reportReviewValues(outputLines),template?.name==='OW업무계획.xlsx'?{year:reportYear,kind:fileKind}:undefined,outputLines.map(line=>line.supervisor?'F2F3F5':line.imported?'FFF0E5':null)), reportOutputName(reportYear,fileKind))
      if(saved)setMessage(`${reportTaskCount(selectedTasks)}개 업무 · ${selectedCount}행을 산출물 엑셀 양식에 채웠습니다.`)
    } catch (e) { setError(e instanceof Error ? e.message : '엑셀을 만들지 못했습니다.') }
    finally { setBusy(false) }
  }
  function documentValues(nextEdits=edits,nextReview=review,nextExcluded=excluded):ReportDocument{
    return {id:documentId||reportDocumentId(reportYear,fileKind),year:reportYear,kind:fileKind,storageBase:`work-report-document:v1:${accountScope()}:${documentId||reportDocumentId(reportYear,fileKind)}`,updatedAt:new Date().toISOString(),ppt:pptTemplate,sourceRows:rows,edits:nextEdits,review:nextReview,excluded:[...nextExcluded],importAudit,sourcePlanId:fileKind==='actual'?sourcePlanId:undefined,sourcePlanUpdatedAt:fileKind==='actual'?sourcePlanUpdatedAt:undefined,templateName:template&&template.name!=='OW업무계획.xlsx'?template.name:null}
  }
  const documentSaved=!!documentId&&savedFingerprint===reportDocumentFingerprint(documentValues())
  async function saveDocument(nextEdits=edits,nextReview=review,nextExcluded=excluded){
    setBusy(true);setError('')
    try{const document=documentValues(nextEdits,nextReview,nextExcluded);await saveReportDocumentTemplate(document.id,template);setDocuments(await saveReportDocument(document));setStorageBase(document.storageBase);setDocumentId(document.id);setSavedFingerprint(reportDocumentFingerprint(document));setMessage(`${reportYear}년 업무${fileKind==='plan'?'계획':'실적'}을 저장했습니다.`);return true}
    catch{setError('작성본 저장에 실패했습니다. 현재 편집 내용은 유지됩니다. 화면을 닫기 전에 엑셀을 다운로드해 주세요.');return false}
    finally{setBusy(false)}
  }
  async function openDocument(document:ReportDocument,useCached=true,preparedTemplate?:ReportTemplate|null){
    setBusy(true);setError('')
    try{
      const restored=preparedTemplate!==undefined?preparedTemplate:document.templateName?await readReportDocumentTemplate(document.id):defaultTemplate.current
      if(document.templateName&&!restored)throw new Error('저장된 엑셀 양식을 찾지 못했습니다. 양식을 다시 선택해 주세요.')
      setImportAudit(document.importAudit)
      setSourcePlanId(document.sourcePlanId)
      setSourcePlanUpdatedAt(document.sourcePlanUpdatedAt)
      if(document.kind==='plan')setRecentPlanId(document.id)
      setStorageBase(document.storageBase);setReportYear(document.year);setFileKind(document.kind);setPptTemplate(document.ppt);setSourceSnapshot(document.sourceRows);setEdits(useCached?cachedReportEdits(document):document.edits);setReview(useCached?cachedReportReview(document):document.review);setExcluded(new Set(document.excluded));setDocumentId(document.id);setSavedFingerprint(useCached?reportDocumentFingerprint(document):'');setTemplate(restored);resetFilters();if(useCached)await markReportDocument(document.id);setMessage(`${document.year}년 업무${document.kind==='plan'?'계획':'실적'}을 불러왔습니다.`)
    }catch(e){setError(e instanceof Error?e.message:'작성본을 불러오지 못했습니다.')}
    finally{setBusy(false)}
  }
  async function startActual(plan:ReportDocument){
    setBusy(true);setError('')
    try{
      const actual=actualDocumentFromPlan(plan)
      if(readReportDocuments().some(d=>d.id===actual.id)){
        actual.id=`${actual.id}:${crypto.randomUUID()}`
        actual.storageBase=`work-report-document:v1:${accountScope()}:${actual.id}`
      }
      await saveReportDocumentTemplate(actual.id,template)
      setDocuments(await saveReportDocument(actual));await openDocument(actual)
      setMessage(`${reportYear}년 계획을 복사해 실적 작성본을 만들었습니다. 계획 원본은 유지됩니다.`)
    }catch{setError('실적 작성본을 만들지 못했습니다. 저장 공간을 확인해 주세요.')}finally{setBusy(false)}
  }
  async function changeFileKind(kind:ReportFileKind){
    if(kind===fileKind)return
    if(listRows.length&&!documentSaved&&!await saveDocument())return
    const savedDocuments=readReportDocuments()
    if(kind==='actual'&&listRows.length){
      const planId=documentId||reportDocumentId(reportYear,'plan')
      const plan=savedDocuments.find(d=>d.id===planId&&d.kind==='plan')
      if(plan){
        const matchingActual=savedDocuments.find(d=>d.year===reportYear&&d.kind==='actual'&&d.sourcePlanId===plan.id&&d.sourcePlanUpdatedAt===plan.updatedAt)
        if(matchingActual){await openDocument(matchingActual);return}
        await startActual(plan);return
      }
    }
    const saved=savedDocuments.find(d=>d.year===reportYear&&d.kind===kind&&(kind!=='plan'||d.id===recentPlanId))
      ??savedDocuments.find(d=>d.year===reportYear&&d.kind===kind)
    if(saved){await openDocument(saved);return}
    setFileKind(kind);setSourceSnapshot([]);setPptTemplate(null);setEdits({});setReview(emptyReportReview());setExcluded(new Set());setDocumentId('');setSavedFingerprint('');setImportAudit(undefined);setSourcePlanId(undefined);setSourcePlanUpdatedAt(undefined);resetFilters();setMessage(kind==='plan'?'PPT 불러오기 또는 엑셀 업로드로 업무계획을 시작해 주세요.':'저장된 업무계획을 불러와 주세요.')
  }
  async function createDocument(){
    const existing=documents.find(d=>d.year===newYear&&d.kind===newKind&&d.id===replaceId)
    if(rebuildMode==='replace'&&!existing)return
    if(newKind==='plan'&&!rebuildFile)return
    const draftId=`${reportDocumentId(newYear,newKind)}:${crypto.randomUUID()}`
    const targetId=rebuildMode==='replace'&&existing?existing.id:draftId
    const draftStorageBase=`work-report-document:v1:${accountScope()}:${draftId}`
    setBusy(true);setRebuildError('')
    try{
      let document:ReportDocument={id:targetId,year:newYear,kind:newKind,storageBase:draftStorageBase,updatedAt:new Date().toISOString(),ppt:null,sourceRows:[],edits:{},review:emptyReportReview(),excluded:[],templateName:null}
      let basis=defaultTemplate.current
      let excel=false
      if(newKind==='actual'){
        const plan=documents.find(d=>d.year===newYear&&d.kind==='plan'&&d.id===planId)??documents.find(d=>d.year===newYear&&d.kind==='plan')
        if(!plan)throw new Error('해당 연도의 업무계획을 먼저 저장해 주세요.')
        document={...actualDocumentFromPlan(plan),id:targetId,storageBase:draftStorageBase}
        if(plan.templateName)basis=await readReportDocumentTemplate(plan.id)
        excel=true
      }else if(rebuildFile){
        const bytes=await rebuildFile.arrayBuffer()
        if(/\.pptx$/i.test(rebuildFile.name)){
          const ppt=await readPptReportTemplate(bytes,rebuildFile.name)
          const sourceRows=pptCriteriaRows(ppt)
          if(!sourceRows.length)throw new Error('PPT에서 가져올 업무를 찾지 못했습니다.')
          document={...document,ppt,sourceRows}
        }else if(/\.xlsx$/i.test(rebuildFile.name)){
          const {lines,...audit}=await readWorkReportData(bytes,rebuildFile.name)
          basis=await readReportTemplate(bytes,rebuildFile.name)
          document={...document,review:appendReportImport([],document.review,lines).review,importAudit:audit,templateName:basis.name}
          excel=true
        }else throw new Error('PPTX 또는 XLSX 파일을 선택해 주세요.')
      }
      if(!basis)throw new Error('엑셀 출력 양식을 읽지 못했습니다.')
      if(rebuildMode==='replace'&&existing)await archiveReportBeforeOverwrite(existing)
      await openDocument(document,false,basis)
      setScheduleUndo([]);setTemplateOnlyApproved(true)
      setPlanStage(excel?'plan':'task');setView(excel?'excel':'list')
      setCreating(false);setRebuildFile(null)
      setMessage(newKind==='plan'?'파일을 반영했습니다. 확인 후 저장해 주세요.':'계획을 불러왔습니다. 실적을 입력하거나 추진현황 업데이트를 확인해 주세요.')
    }catch(e){setRebuildError(e instanceof Error?e.message:'작성본을 만들지 못했습니다.')}
    finally{setBusy(false)}
  }
  const progressUpdates=useMemo(()=>fileKind==='actual'?actualUpdates(listRows,progressSnapshot??data,progressSnapshot?{edits:{},newRows:[]}:drafts,reportYear):{updates:[],issues:[]},[fileKind,listRows,data,drafts,reportYear,progressSnapshot])
  async function checkProgressUpdates(){
    setBusy(true);setError('')
    try{
      const latest=onReadProgress?await onReadProgress():data
      setProgressSnapshot(onReadProgress?latest:null)
      const next=actualUpdates(listRows,latest,onReadProgress?{edits:{},newRows:[]}:drafts,reportYear)
      setUpdateKeys(new Set(next.updates.map(u=>u.key)));setShowUpdates(true)
    }catch(e){setError(e instanceof Error?e.message:'추진현황을 불러오지 못했습니다. 작성 내용은 유지됩니다.')}
    finally{setBusy(false)}
  }
  async function applyProgressUpdates(){
    let next=review
    for(const update of progressUpdates.updates.filter(u=>updateKeys.has(u.key))){
      if(update.before){const original=listRows.find(r=>r.key===update.key);if(original)next=editReportListRow(applyReportReview(baseExcel,next),next,original,update.after)}
      else next={...next,added:[...next.added,...reportExcelLines([update.after])]}
    }
    setReview(next);if(!await saveDocument(edits,next))return;setShowUpdates(false);setMessage(`${updateKeys.size}개 업무의 추진현황 변경 내용을 실적 작성본에 반영했습니다. 계획 원본은 유지됩니다.`)
  }
  function openEdit(row: WorkReportRow) { if(!row.team){const mine=access?.users.find(user=>user.email.toLowerCase()===(getConnectedEmail()??'').toLowerCase())?.team;if(mine)row={...row,team:canonicalReportTeam(mine)}}row=reportRowDefaults(row,people,!!template?.fields?.includes('Z'),reportYear);if(!row.assigneesInitialized&&!row.assignees.trim()&&row.team){const members=reportTeamAssignees(row.team,people);row={...row,assigneesInitialized:true,assignees:members.map(p=>p.name).join(', '),peopleInfo:{...row.peopleInfo,...Object.fromEntries(members.map(p=>[p.name,p.info]))}}}if(!row.assigneeOrderManual)row={...row,assignees:splitReportPeople(row.assignees).sort((a,b)=>reportPersonRank({name:a,team:row.team,info:{...findReportPerson(people,a,row.team)?.info,...row.peopleInfo?.[a]}})-reportPersonRank({name:b,team:row.team,info:{...findReportPerson(people,b,row.team)?.info,...row.peopleInfo?.[b]}})||a.localeCompare(b,'ko')).join(', ')};setFormError(''); setEditingKey(row.key); setEditCopy({ ...row, peopleInfo: { ...Object.fromEntries(['김용진','김의석'].flatMap(name=>{const person=people.find(p=>normalizeReportName(p.name)===name);return person?[[name,person.info]]:[]})), ...Object.fromEntries(people.filter(p=>normalizeReportTeam(p.team)===normalizeReportTeam(row.team)&&splitReportPeople(row.assignees).includes(p.name)).map(p=>[p.name,p.info])), ...row.peopleInfo } }) }
  function saveEdit() {
    if (!editCopy || !editingKey) return
    for(const [key,label] of REPORT_DATES){const value=editCopy[key];if(value&&!/^\d{4}-\d{2}-\d{2}$/.test(value)&&! /^(?:20\d{2}년\s*)?\d{1,2}월\s*\d주$/.test(value)&&! /^(일정 미정|미정|-)$/.test(value)){setFormError(`${label}은 날짜를 선택해 주세요.`);return}}
    const original=listRows.find(row=>row.key===editingKey)
    if(!original){setFormError('엑셀에서 삭제된 업무입니다. 목록을 다시 확인해 주세요.');return}
    const nextReview=editReportListRow(fullExcelLines,review,original,editCopy)
    const nextExcluded=new Set(excluded)
    if(!isSelected(original)){
      const newIds=new Set(nextReview.added.filter(line=>!review.added.some(old=>old.id===line.id)).map(line=>line.id))
      for(const id of nextReview.order??[])if(original.excelIds.includes(id)||newIds.has(id))nextExcluded.add(`list:${id}`)
    }
    setExcluded(nextExcluded);setReview(nextReview);void saveDocument(edits,nextReview,nextExcluded)
    setEditingKey(null)
  }
  async function changeStage(next:'task'|'plan'|'actual'){
    await changeFileKind(next==='actual'?'actual':'plan')
    if(next!=='actual')setPlanStage(next)
    setView(next==='task'?'list':'excel')
  }
  const outputActions=<>{stage==='task'&&<>{onCreateProgress&&<Button size="sm" disabled={busy||!outputLines.length} onClick={()=>onCreateProgress?.(reportYear,reportReviewToTasks(outputLines,taskSources,{},false,true))}><FileSpreadsheet {...icSm}/>추진현황 만들기</Button>}<Button size="sm" disabled={busy||!outputLines.length} onClick={()=>void downloadProgress()}><Download {...icSm}/>추진현황 엑셀</Button></>}{stage!=='task'&&view==='excel'&&<Button size="sm" variant="primary" disabled={busy||!outputLines.length||!template||unimportedTemplate} onClick={()=>void download()}><Download {...icSm}/>{busy?'처리 중…':`${reportYear}년 ${fileKind==='plan'?'계획':'실적'} 다운로드 (${selectedCount}행)`}</Button>}</>

  const editActions=<>{review.removed.length>0&&<Button size="sm" onClick={undoRemoval}><RotateCcw size={14}/>삭제 취소</Button>}<span className="whitespace-nowrap text-xs text-label-2">{filtered.length!==listRows.length&&`${reportTaskCount(filtered)}개 표시 · `}{reportTaskCount(selectedTasks)}개 업무 · 팀별 {selectedTasks.length}행 · 엑셀 {selectedCount}행</span></>
  return <section className="space-y-2">
    {importPreview&&<WorkReportImportDialog appendMode={fullExcelLines.length>0} replaceTarget={!listRows.length&&documentId?`${reportYear}년 ${fileKind==='plan'?'업무계획':'업무실적'}`:undefined} fixedYear={listRows.length?reportYear:undefined} reconciliation={importReconciliation??undefined} fixedKind="plan" preview={importPreview} outputTemplateName={importTemplate?.name??'기본 OW 양식'} fallbackYear={reportYear} documents={documents} onClose={()=>setImportPreview(null)} onApply={applyImport} onTemplateOnly={importTemplate?()=>{setTemplate(importTemplate);setTemplateOnlyApproved(true);setImportPreview(null);setMessage(`출력 양식만 변경했습니다. 업로드한 업무 데이터는 포함하지 않으며 현재 작성본 ${selectedCount}행을 출력합니다.`)}:undefined}/>}
    {deleteDocumentId&&<Modal title="작성본 삭제" size="md" onClose={()=>setDeleteDocumentId('')} footer={<><Button onClick={()=>setDeleteDocumentId('')}>취소</Button><Button onClick={()=>{setBusy(true);void trashReportDocument(deleteDocumentId).then(async next=>{setDocuments(next);if(documentId===deleteDocumentId){const other=next.find(d=>d.kind===fileKind);if(other)await openDocument(other);else{setStorageBase(`work-report-scratch:v1:${accountScope()}:${crypto.randomUUID()}`);setDocumentId('');setSavedFingerprint('');setSourceSnapshot([]);setPptTemplate(null);setEdits({});setReview(emptyReportReview())}}setDeleteDocumentId('');setMessage('작성본을 삭제했습니다. 삭제한 작성본에서 복구할 수 있습니다.')},e=>setError(e instanceof Error?e.message:'삭제하지 못했습니다.')).finally(()=>setBusy(false))}}>삭제</Button></>}><p className="text-sm">선택한 저장본을 삭제합니다. 삭제한 작성본에서 다시 복구할 수 있습니다. 원본 엑셀과 구글시트는 유지됩니다.</p></Modal>}
    {trashedDocuments&&<Modal title="삭제한 작성본" size="md" onClose={()=>setTrashedDocuments(null)}><div className="space-y-2">{trashedDocuments.map(d=><div key={d.id} className="flex justify-between gap-2 text-sm"><span>{d.year}년 {d.kind==='plan'?'업무계획':'업무실적'} · {new Date(d.updatedAt).toLocaleString('ko-KR')}</span><Button onClick={async()=>{setDocuments(await saveReportDocument(d));setTrashedDocuments(old=>old?.filter(v=>v.id!==d.id)??[]);setMessage('작성본을 복구했습니다.')}}>복구</Button></div>)}{!trashedDocuments.length&&<p>삭제한 작성본이 없습니다.</p>}</div></Modal>}
    {showRecovery&&<Modal title="임시 편집본 복구" size="md" busy={busy} onClose={()=>setShowRecovery(false)}><p className="mb-3 text-sm">기존 작성본을 보존하고 별도 복구본으로 불러옵니다. 복구 전 원본을 추가 보관하며, 같은 내용의 중복 임시 복사본만 정리합니다.</p><div className="space-y-2">{recoveryCandidates.map(c=><div key={c.key} className="flex items-center justify-between gap-3 rounded-control border border-separator p-3"><div className="text-sm"><b>{c.year}년 업무{c.kind==='actual'?'실적':'계획'}</b><p className="text-xs text-label-2">추가 {c.rows}행 · 수정 {c.changes}행 · 동일 보관본 {c.copies.length}개</p></div><Button disabled={busy} onClick={()=>{setBusy(true);void restoreReportDraft(c.key).then(async document=>{setDocuments(readReportDocuments());await openDocument(document);setShowRecovery(false);setMessage(`임시 편집본 ${c.rows}행을 별도 복구본으로 불러왔습니다. 확인 후 저장해 주세요.`)},e=>setError(e instanceof Error?e.message:'복구하지 못했습니다. 원본 백업은 유지됩니다.')).finally(()=>setBusy(false))}}>복구해서 열기</Button></div>)}{!recoveryCandidates.length&&<p className="text-sm">추가 행이 있는 임시 편집본이 없습니다.</p>}</div></Modal>}
    {showImportIssues&&<WorkReportCorrections issues={liveIssues} year={reportYear} canUndoBatch={scheduleUndo.length>0} onUndoBatch={undoScheduleBatch} onUnscheduled={scope=>applyScheduleBatch(liveIssues.filter(i=>i.kind==='date'&&(scope==='all'||(scope==='plan'?i.col<31:i.col>=31))).map(i=>({lineId:i.lineId,col:i.col,value:'일정 미정'})))} onYearBatch={(from,scope)=>{const changes=liveIssues.filter(i=>i.kind==='date'&&i.suggestion&&Number(i.value.slice(0,4))===from&&(scope==='all'||(scope==='plan'?i.col<31:i.col>=31)));applyScheduleBatch(changes.map(i=>({lineId:i.lineId,col:i.col,value:i.suggestion!})));setMessage(`${from}년 일정을 ${reportYear}년으로 ${changes.length}건 수정했습니다. 확인 후 저장해 주세요.`)}} audit={importAudit} onClose={()=>setShowImportIssues(false)} onCell={editExcelCell} onKeep={i=>setReview(old=>({...old,keptIssues:{...old.keptIssues,[i.key]:i.signature}}))} onKeepAllHours={keepHours} onCalculateAll={calculateHours} onRemove={id=>removeLines([id])}/> }
    <h1 className="sr-only">업무 계획 실적</h1>
    <nav aria-label="업무 작성 단계" className="flex w-fit max-w-full flex-wrap items-center gap-y-1 py-1">{([['task','과제계획','PPT'],['plan','업무계획','엑셀'],['actual','업무실적','실적 입력']] as const).map(([step,title,sub],index)=><div key={step} className="flex min-w-0 items-center"><button type="button" disabled={busy} aria-current={stage===step?'step':undefined} aria-label={`${index+1}단계 ${title}`} onClick={()=>void changeStage(step)} className={`flex min-w-0 items-center gap-2 rounded-control px-2 py-1 text-left ${stage===step?'font-semibold text-accent':'text-label-2 hover:bg-black/[0.04]'}`}><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-sm ${stage===step?'border-accent bg-accent text-white':'border-separator bg-white'}`}>{index+1}</span><span className="text-sm">{title}<span className="ml-2 text-xs font-normal text-label-3">{sub}</span></span></button>{index<2&&<span aria-hidden="true" className="mx-3 w-10 shrink-0 border-t border-separator"/>}</div>)}</nav>
    <div data-testid="report-document-toolbar" className="flex flex-wrap items-center gap-2">
      <Select onOptionDelete={id=>setDeleteDocumentId(id)} aria-label="저장된 작성본" value={documentId} disabled={busy||!template} onChange={e=>{const saved=documents.find(d=>d.id===e.target.value);if(saved)void openDocument(saved)}} className="h-8 w-52 px-2.5 text-sm"><option value="">저장된 작성본 선택</option>{documents.filter(d=>d.kind===fileKind).map(d=><option key={d.id} value={d.id}>{d.year}년 업무{d.kind==='plan'?'계획':'실적'} · {new Date(d.updatedAt).toLocaleString('ko-KR')}</option>)}</Select>
      <span role="status" aria-label="작성본 저장 상태" title="이 브라우저에 보관됩니다" className={documentSaved?'text-xs text-label-2':'text-xs text-accent'}>{documentSaved?'저장됨':'저장 필요'}</span>
      <span className="mx-1 h-5 border-l border-separator"/>
      <Button size="sm" disabled={busy||!template} onClick={()=>{setNewYear(reportYear);setNewKind(fileKind);setReplaceId(documentId);setPlanId('');setRebuildMode('new');setRebuildFile(null);setRebuildError('');setCreating(true)}}><Plus {...icSm}/>다시 만들기</Button><Button size="sm" disabled={busy||!template} onClick={()=>void saveDocument()}><Save {...icSm}/>저장</Button><Button size="sm" disabled={busy} onClick={()=>setShowRecovery(true)}>임시 편집본 복구</Button><Button size="sm" onClick={()=>void deletedReportDocuments().then(setTrashedDocuments)}>삭제한 작성본</Button><span className="mx-1 h-5 border-l border-separator"/>
      {stage==='task'&&<Button size="sm" disabled={busy} onClick={()=>pptRef.current?.click()}><Upload {...icSm}/>PPT 불러오기</Button>}{stage==='plan'&&<Button size="sm" disabled={busy} onClick={()=>importRef.current?.click()}><Upload {...icSm}/>엑셀 업로드</Button>}
      {fileKind==='actual'&&<Button size="sm" disabled={busy} onClick={()=>{setNewYear(reportYear);setNewKind('actual');setReplaceId(documentId);setPlanId(sourcePlanId??recentPlanId??'');setRebuildMode('new');setRebuildError('');setCreating(true)}}><FilePenLine {...icSm}/>업무계획 불러오기</Button>}
      <input ref={importRef} type="file" accept=".xlsx" className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)void loadData(f)}}/>
{fileKind==='actual'&&<Button size="sm" disabled={busy||!listRows.length} onClick={()=>void checkProgressUpdates()}><RotateCcw {...icSm}/>추진현황 업데이트{progressUpdates.updates.length>0?` (${progressUpdates.updates.length})`:''}</Button>}
      <div data-testid="report-source-bar" className="ml-auto flex min-w-0 items-center gap-2 text-xs text-label-2">
        {importAudit&&<Button size="sm" title={`${importAudit.name} · ${importAudit.imported}행 검사`} onClick={()=>setShowImportIssues(true)}>확인·수정 {liveIssues.length}건</Button>}
        {fileKind==='plan'&&pptTemplate?<FileChip name={pptTemplate.name} disabled={busy} removeLabel="PPT 기준 해제" onRemove={()=>{setPptTemplate(null);setSourceSnapshot(null);resetFilters()}}/>:null}
        <details className="relative"><summary aria-label="연도·출력 양식" className="flex h-8 cursor-pointer list-none items-center gap-1 rounded-control border border-separator px-2 [&::-webkit-details-marker]:hidden"><Settings2 size={14}/>연도·출력 양식</summary><div className="absolute right-0 top-full z-30 mt-2 w-72 space-y-3 rounded-card border border-separator bg-white p-3 shadow-pop"><label className="flex items-center gap-2 text-xs">연도<input aria-label="작성 연도" type="number" min={2000} max={2100} value={reportYear} onChange={e=>{const n=Number(e.target.value);if(n>=2000&&n<=2100)changeReportYear(n)}} className="h-8 min-w-0 flex-1 rounded-control border border-separator px-2"/></label><div className="border-t border-separator pt-2"><p className="mb-2 truncate text-xs">{template?.name==='OW업무계획.xlsx'?'기본 OW 엑셀 양식':template?.name??'양식 불러오는 중…'}</p><Button size="sm" disabled={busy} onClick={()=>fileRef.current?.click()}><FileSpreadsheet {...icSm}/>출력 양식 변경</Button></div></div></details>
      </div>
      <input ref={pptRef} type="file" accept=".pptx" className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)void loadCriteria(f)}}/><input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)void loadTemplate(f)}}/>
    </div>
    {(cacheError||error||linkError)&&<p role="alert" className="rounded-control bg-danger-soft p-2 text-sm text-danger">{error||cacheError||linkError}</p>}
    {unimportedTemplate&&<div role="alert" className="rounded-control border border-warning/30 bg-warning-soft p-3 text-sm"><p>업로드한 엑셀에는 {template?.dataRowCount}행이 있지만 현재 작성본은 {selectedCount}행입니다. 엑셀의 양식만 적용되어 업무 데이터가 아직 불러와지지 않았습니다.</p><div className="mt-2 flex flex-wrap gap-2"><Button size="sm" disabled={busy} onClick={()=>{if(template)void loadData(new File([template.bytes],template.name,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))}}>엑셀 전체 데이터 불러오기</Button><Button size="sm" variant="ghost" onClick={()=>setTemplateOnlyApproved(true)}>현재 작성본 {selectedCount}행으로 계속</Button></div></div>}
    {importAudit&&liveIssues.length>0&&<div role="alert" className="flex flex-wrap items-center gap-3 rounded-control border border-accent/30 bg-accent-soft p-3 text-sm"><div className="flex-1"><strong>화면에서 확인·수정할 항목 {liveIssues.length}건</strong><p className="mt-1 text-xs text-label-2">{[['hours','공수'],['date','일정'],['value','입력값'],['duplicate','중복 행']].map(([kind,label])=>`${label} ${liveIssues.filter(i=>i.kind===kind).length}건`).join(' · ')} — 자동으로 통일한 팀명과 빈 선택 항목은 제외했습니다.</p></div><Button size="sm" onClick={()=>setShowImportIssues(true)}>확인·수정하기</Button></div>}
    {message&&!/년 업무(?:계획|실적)을 저장했습니다/.test(message)&&<p role="status" className="text-xs text-label-2">{message}</p>}


    <div className="min-w-0">
      <div className="flex h-[38px] w-full min-w-0 items-center gap-2 rounded-t-[10px] px-2 [background:var(--tabbar-bg,rgb(0_0_0/0.04))]">
        <div role="tablist" aria-label="L1 업무분장 탭" className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">{['',...tabs].map(name=><button key={name} type="button" role="tab" title="Lv3 업무명이 같으면 담당자 수와 관계없이 1건" aria-selected={activeTab===name} onClick={()=>{setActiveTab(name);setLv1('');setLv2('');setLv3('')}} className={`flex h-[26px] shrink-0 items-center gap-1.5 rounded-[10px] px-[11px] text-[13px] ${activeTab===name?'bg-white font-semibold text-label shadow-sm ring-1 ring-black/[0.06]':'font-medium text-label-2 hover:bg-black/[0.06]'}`}><span>{name||'전체'}</span><span className="text-xs font-medium text-label-3">{reportTaskCount(name?listRows.filter(r=>r.category===name):listRows)}</span></button>)}</div>
      </div>
      <div className="space-y-2 py-2.5">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="업무 보기 필터"><input aria-label="업무·담당자 검색" placeholder="업무·담당자 검색" value={query} onChange={e=>setQuery(e.target.value)} className={`${inputClass} max-w-40`} />
        <Select aria-label="팀 필터" value={teamFilter} onChange={e=>{setTeamFilter(e.target.value);setLv1('');setLv2('');setLv3('')}} className="h-8 w-40 px-2.5 text-sm"><option value="">팀 · 전체</option>{[...teamOptions].map(([key,name])=><option key={key} value={key}>{name}</option>)}</Select>

        <Select aria-label="LV2 필터" value={lv2} onChange={e=>{setLv2(e.target.value);setLv3('')}} className="h-8 w-48 px-2.5 text-sm"><option value="">LV2 · 전체</option>{lv2Options.map(value=><option key={value} value={value}>{value}</option>)}</Select>
        <Select aria-label="LV3 필터" value={lv3} onChange={e=>setLv3(e.target.value)} className="h-8 w-52 px-2.5 text-sm"><option value="">LV3 · 전체</option>{lv3Options.map(value=><option key={value} value={value}>{value}</option>)}</Select>
        {(activeTab||teamFilter||lv1||lv2||lv3||query)&&<Button size="sm" variant="ghost" onClick={resetFilters}>필터 초기화</Button>}
        {view==='list'&&<><Button size="sm" onClick={()=>addExcelLine()}><Plus size={14}/>업무 추가</Button>{editActions}<div className="ml-auto flex flex-wrap items-center gap-2">{outputActions}</div></>}
      </div>

      {view==='excel'?<WorkReportExcelView leading={editActions} actions={outputActions} lines={visibleOutputLines} planOnly={fileKind==='plan'} onCell={editExcelCell} onAdd={addExcelLine} onDelete={id=>removeLines([id])}/>:<div data-testid="report-list-table" className="rounded-control border border-separator">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 z-10 bg-subtle text-label-2"><tr><th className="w-10 p-3"><input type="checkbox" aria-label="보이는 업무 모두 선택" checked={allSelected} disabled={!filtered.length} onChange={(e)=>setExcluded((old)=>{const next=new Set(old);filtered.forEach(r=>{if(e.target.checked){next.delete(r.sourceKey);r.excelIds.forEach(id=>next.delete(`list:${id}`))}else next.add(r.key)});return next})} /></th>{['L2','L3','팀','담당자','분류','일정',''].map((h,i)=><th key={i} className="p-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>{listDisplayRows.map((r)=><tr key={r.key} className={`border-t border-separator align-top ${r.imported?'bg-accent-soft':'hover:bg-black/[0.02]'}`}>
            <td className="p-3"><input type="checkbox" aria-label={`${r.task} 선택`} checked={isSelected(r)} onChange={(e)=>setExcluded((old)=>{const n=new Set(old);if(e.target.checked){n.delete(r.sourceKey);r.excelIds.forEach(id=>n.delete(`list:${id}`))}else n.add(r.key);return n})} /></td>
            {groupStarts.has(r.key)&&<td rowSpan={groupStarts.get(r.key)!.length} className="w-52 min-w-40 border-x border-separator bg-subtle/50 p-3 align-top"><p className="font-semibold text-label">{r.group||'분류 미입력'}</p>{groupStarts.get(r.key)!.some(row=>row.focus)&&<p className="mt-1 text-xs text-accent">중점</p>}<p className="mt-1 text-xs text-label-3">{reportTaskCount(groupStarts.get(r.key)!)}개 업무</p></td>}<td className="max-w-[420px] p-3"><button className="text-left font-medium text-label hover:underline" onClick={()=>openEdit(r)}>{r.task||'업무명 미입력'}</button>{r.imported&&<span className="ml-2 text-xs font-medium text-accent">엑셀 추가</span>}{r.excelIds.some(id=>!!review.patches[id]) && <span className="ml-2 text-xs text-accent">저장됨</span>}</td>
            <td className="p-3">{r.team||'팀 미입력'}</td><td className="max-w-60 p-3 text-label-2">{r.assignees||'담당자 미입력'}</td><td className="p-3">{r.type||'—'}</td>
            <td className="whitespace-nowrap p-3 text-xs text-label-2"><p>{fileKind==='actual'&&'계획 '}{r.planStart||'—'} → {r.planEnd||'—'}</p>{fileKind==='actual'&&<p className="mt-1">실적 {r.actualStart||'—'} → {r.actualEnd||'—'}</p>}</td>
            <td className="p-3"><IconButton title="업무 내용·계획·실적 작성" aria-label={`${r.task} 작성`} onClick={()=>openEdit(r)}><Pencil {...icSm} /></IconButton><IconButton title="업무 삭제" aria-label={`${r.task} 삭제`} onClick={()=>removeLines(r.excelIds)}><Trash2 {...icSm}/></IconButton></td>
          </tr>)}</tbody>
        </table>
        {!filtered.length && <p className="py-12 text-center text-sm text-label-2">{listRows.length?'필터에 맞는 업무가 없습니다.':fileKind==='plan'?'PPT 불러오기 또는 엑셀 업로드로 시작해 주세요.':'업무계획을 불러와 실적 작성을 시작해 주세요.'}</p>}
      </div>}
      </div>
    </div>
    {showUpdates&&<Modal title="추진현황 → 업무실적 업데이트" size="lg" onClose={()=>setShowUpdates(false)} footer={<><Button onClick={()=>setShowUpdates(false)}>취소</Button><Button variant="primary" disabled={busy||!updateKeys.size} onClick={()=>void applyProgressUpdates()}>선택 {updateKeys.size}건 반영·저장</Button></>}><p className="mb-3 text-xs text-label-2">{(progressSnapshot??data).source} · {(progressSnapshot??data).year}년 · {progressSnapshot?'구글시트 최신 내용을 확인했습니다.':'현재 불러온 추진현황 기준입니다.'} 빈 실적 날짜는 기존 입력을 지우지 않습니다. 주차 정보는 주차 단위로 유지됩니다.</p>{progressUpdates.issues.map(issue=><p key={issue} role="alert" className="mb-2 text-sm text-danger">{issue}</p>)}{!progressUpdates.updates.length&&<p className="text-sm">반영할 변경 내용이 없습니다.</p>}<div className="max-h-[55vh] space-y-2 overflow-auto">{progressUpdates.updates.map(update=><label key={update.key} className="flex gap-3 rounded-control border border-separator p-3"><input type="checkbox" checked={updateKeys.has(update.key)} onChange={e=>setUpdateKeys(old=>{const next=new Set(old);if(e.target.checked)next.add(update.key);else next.delete(update.key);return next})}/><span><strong className="text-sm">{update.task}</strong>{update.changes.map(change=><span key={change} className="block text-xs text-label-2">{change}</span>)}</span></label>)}</div></Modal>}
    {creating&&<Modal title={`${newKind==='plan'?'업무계획':'업무실적'} 다시 만들기`} size="md" busy={busy} onClose={()=>setCreating(false)} footer={<><Button disabled={busy} onClick={()=>setCreating(false)}>취소</Button><Button variant="primary" disabled={busy||!Number.isInteger(newYear)||newYear<2000||newYear>2100||(newKind==='plan'&&!rebuildFile)||(newKind==='actual'&&!documents.some(d=>d.year===newYear&&d.kind==='plan'))||(rebuildMode==='replace'&&!documents.some(d=>d.year===newYear&&d.kind===newKind&&d.id===replaceId))} onClick={()=>void createDocument()}>{newKind==='plan'?'파일 가져오기':rebuildMode==='replace'?'덮어쓰기':'새로 만들기'}</Button></>}><label className="flex items-center gap-3 text-sm">연도<input aria-label="새 작성본 연도" disabled={busy} type="number" min={2000} max={2100} value={newYear} onChange={e=>setNewYear(Number(e.target.value))} className="h-8 w-28 rounded-control border border-separator px-2"/></label><div className="mt-4 space-y-2">{(['replace','new'] as const).map(mode=><label key={mode} className="flex gap-3 rounded-control border border-separator p-3 text-sm"><input type="radio" name="rebuild" disabled={busy} checked={rebuildMode===mode} onChange={()=>setRebuildMode(mode)}/><span>{mode==='replace'?'기존 데이터 덮어쓰기':'새 작성본 만들기'}<small className="mt-1 block text-label-2">{mode==='replace'?'해당 연도의 선택된 작성본을 교체합니다.':'기존 작성본을 유지하고 별도로 저장합니다.'}</small></span></label>)}</div>{newKind==='plan'?<label className="mt-4 block text-sm">PPT 또는 엑셀 업로드<input type="file" accept=".pptx,.xlsx" disabled={busy} className="mt-1 block w-full rounded-control border border-separator p-2 text-sm" onChange={e=>{setRebuildFile(e.target.files?.[0]??null);setRebuildError('')}} /></label>:<p className="mt-3 text-xs text-label-2">선택한 업무계획의 행을 가져옵니다. 업무명과 착수·중간·완료 실적을 입력할 수 있습니다.</p>}{rebuildError&&<p role="alert" className="mt-2 text-sm text-danger">{rebuildError}</p>}{newKind==='actual'&&<Select aria-label="불러올 업무계획" disabled={busy} value={planId} onChange={e=>setPlanId(e.target.value)} className="mt-3 h-8 w-full px-2 text-sm"><option value="">최근 저장한 업무계획</option>{documents.filter(d=>d.year===newYear&&d.kind==='plan').map(d=><option key={d.id} value={d.id}>{d.year}년 계획 · {new Date(d.updatedAt).toLocaleString('ko-KR')}</option>)}</Select>}{rebuildMode==='replace'&&<Select aria-label="덮어쓸 작성본" disabled={busy} value={replaceId} onChange={e=>setReplaceId(e.target.value)} className="mt-3 h-8 w-full px-2 text-sm"><option value="">작성본 선택</option>{documents.filter(d=>d.year===newYear&&d.kind===newKind).map(d=><option key={d.id} value={d.id}>{d.year}년 · {new Date(d.updatedAt).toLocaleString('ko-KR')}</option>)}</Select>}</Modal>}
    {editingKey && editCopy && <Modal title="업무 내용·계획·실적 작성" size="report-form" onClose={()=>setEditingKey(null)} sub={fileKind==='plan'?'업무계획을 작성합니다.':'실적 작성본을 수정합니다. 저장된 계획은 유지됩니다.'} footer={<><Button variant="ghost" onClick={()=>{const r=listRows.find(r=>r.key===editingKey);if(r)setEditCopy(reportRowDefaults({...r},people,!!template?.fields?.includes('Z'),reportYear))}}><RotateCcw {...icSm} />원본으로 되돌리기</Button><Button onClick={()=>setEditingKey(null)}>취소</Button><Button variant="primary" disabled={!editCopy.task.trim()} onClick={saveEdit}>작성 내용 저장</Button></>}>
      {formError && <p role="alert" className="mb-4 text-sm text-danger">{formError}</p>}
      <WorkReportForm fileKind={fileKind} row={editCopy} onChange={setEditCopy} people={people} template={template}/>
    </Modal>}
  </section>
}
