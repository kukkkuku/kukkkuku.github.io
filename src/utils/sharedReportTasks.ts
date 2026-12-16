import { accountScope } from './accountScope'
import { reportTaskIdentity } from './reportTaskIdentity'
import { reportCellText, type ReportExcelLine } from './workReportReview'
import { reportSchedulePoint } from './reportSchedule'
import { blankProgress } from './progressLocal'
import { buildWorkReportRows } from './workReport'
import { effectiveCells, makeNewRow, type RowEdit, type Drafts, type ProgressData } from './progressBoard'
import { exportRows } from './progressExport'
import { isReportDirector } from './reportDirectors'

// Shared task identities and field revisions, independent of either screen's layout.
// Spreadsheet writes still use the existing guarded save pipeline.
export const SHARED_TASK_EVENT='pace:shared-report-tasks'
export const SHARED_TASK_SYNC_PAUSED=true
type Field='task'|'category'|'group'|'type'|'team'|'assignees'|'planStart'|'planMid'|'planEnd'|'actualStart'|'actualMid'|'actualEnd'
type Values=Partial<Record<Field,string>>
interface Value {value:string;writer:string;revision:number;edited:boolean}
interface Task {id:string;aliases:string[];planSpans?:{start:string;mid:string;end:string}[];fields:Partial<Record<Field,Value>>}
interface Origin {bindings:Record<string,string>;snapshots:Record<string,Values>}
interface Store {revision:number;tasks:Record<string,Task>;origins:Record<string,Origin>}
const columns:Partial<Record<Field,number>>={task:5,category:3,group:4,type:6,team:13,planStart:28,planMid:29,planEnd:30,actualStart:31,actualMid:32,actualEnd:33}
const actuals:Field[]=['actualStart','actualMid','actualEnd']
const plans:Field[]=['planStart','planMid','planEnd']
const key=(year:number)=>`shared-report-tasks:v1:${accountScope()}:${year}`
// Origin snapshots only detect edits within a mounted screen. Keeping those in
// memory avoids duplicating thousands of imported rows in browser storage.
const sessions=new Map<string,Record<string,Origin>>()
function database():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const request=indexedDB.open('pace-shared-report-tasks',1);request.onupgradeneeded=()=>request.result.createObjectStore('years');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error??Error('과제 연결 저장소를 열지 못했습니다.'));request.onblocked=()=>reject(Error('과제 연결 저장소가 다른 창에서 사용 중입니다.'))})}
async function stored<T>(mode:IDBTransactionMode,operation:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  const db=await database()
  return new Promise((resolve,reject)=>{const tx=db.transaction('years',mode);let result:T;const request=operation(tx.objectStore('years'));request.onsuccess=()=>{result=request.result};tx.oncomplete=()=>{db.close();resolve(result)};tx.onerror=()=>{db.close();reject(tx.error??request.error)};tx.onabort=()=>{db.close();reject(tx.error??Error('과제 연결 저장이 중단됐습니다.'))}})
}
let channel:BroadcastChannel|null=null
try{channel=new BroadcastChannel(SHARED_TASK_EVENT);channel.onmessage=()=>window.dispatchEvent(new Event(SHARED_TASK_EVENT))}catch{/* Same-window updates still work when cross-tab messaging is unavailable. */}
const queues=new Map<string,Promise<unknown>>()
async function update<T>(year:number,action:(s:Store)=>T):Promise<T>{
  const storageKey=key(year)
  const perform=async()=>{
    const saved=await stored<Store|undefined>('readonly',store=>store.get(storageKey))
    // Keep the old copy until migration commits successfully. Do not clear drafts.
    const legacy=!saved?localStorage.getItem(storageKey):null
    const initial:Store=saved??(legacy?JSON.parse(legacy):{revision:0,tasks:{},origins:{}})
    if(!initial||typeof initial.tasks!=='object'||Array.isArray(initial.tasks))throw Error('과제 연결 데이터 형식을 읽지 못했습니다.')
    const s:Store={...initial,origins:JSON.parse(JSON.stringify(sessions.get(storageKey)??{}))}
    const before=JSON.stringify({...initial,origins:{}}),result=action(s),persistent={...s,origins:{}}
    const changed=before!==JSON.stringify(persistent)
    if(!saved||changed)await stored('readwrite',store=>store.put(persistent,storageKey))
    sessions.set(storageKey,s.origins)
    if(legacy)localStorage.removeItem(storageKey)
    if(changed)setTimeout(()=>{window.dispatchEvent(new Event(SHARED_TASK_EVENT));channel?.postMessage(storageKey)},0)
    return result
  }
  const request=(queues.get(storageKey)??Promise.resolve()).catch(()=>undefined).then(async()=>{if(navigator.locks)return await navigator.locks.request(storageKey,perform);return await perform()})
  queues.set(storageKey,request)
  return request
}
export function sharedTaskErrorMessage(error:unknown):string{
  const e=error as {name?:string;message?:string}|null
  if(e?.name==='QuotaExceededError')return '과제 연결 저장 공간이 부족합니다. 작성 내용은 유지됩니다. 엑셀로 먼저 보관해 주세요.'
  if(e?.name==='SecurityError'||e?.name==='InvalidStateError')return '브라우저가 과제 연결 저장소 접근을 막았습니다. 작성 내용은 유지됩니다.'
  return `과제 연결을 처리하지 못했습니다. 작성 내용은 유지됩니다. (${e?.message||e?.name||'원인 확인 필요'})`
}
function origin(s:Store,id:string){return s.origins[id]??(s.origins[id]={bindings:{},snapshots:{}})}
function resolve(s:Store,o:Origin,binding:string,name:string):Task|null {
  const alias=reportTaskIdentity(name);if(!alias)return null
  let task=s.tasks[o.bindings[binding]]
  if(!task){const candidates=Object.values(s.tasks).filter(t=>t.aliases.includes(alias));if(candidates.length>1)return null;task=candidates[0]}
  if(!task){const id=crypto.randomUUID();task=s.tasks[id]={id,aliases:[alias],fields:{}}}
  o.bindings[binding]=task.id
  if(!task.aliases.includes(alias))task.aliases.push(alias)
  return task
}
function set(s:Store,t:Task,f:Field,value:string,writer:string,edited:boolean){if(t.fields[f]?.value===value)return;t.fields[f]={value,writer,revision:++s.revision,edited}}
const unchanged=(a:string|undefined,b:string|undefined)=>a===b
// Local changes win only for the fields actually edited in this origin. Other
// fields consume the common revision, avoiding whole-document overwrites.
function exchange(s:Store,t:Task,o:Origin,writer:string,raw:Values,allowed:Field[],receive:(f:Field,v:Value)=>boolean):Values{
  const previous=o.snapshots[t.id],next={...raw}
  for(const f of allowed){const value=raw[f];if(value===undefined)continue;const shared=t.fields[f]
    if(previous&&previous[f]!==undefined&&!unchanged(value,previous[f]))set(s,t,f,value,writer,true)
    else if(!previous&&value&&shared&&!shared.value&&!shared.edited)set(s,t,f,value,writer,false)
    else if(shared&&shared.writer!==writer&&receive(f,shared))next[f]=shared.value
    else if(!shared)set(s,t,f,value,writer,false)
  }
  o.snapshots[t.id]=next;return next
}
export function syncReportTasks(lines:ReportExcelLine[],year:number,writer:string,kind:'plan'|'actual'){
  return update(year,s=>{const o=origin(s,writer),weeks=blankProgress(year).weekCols
  const groups=new Map<string,{task:Task;lines:ReportExcelLine[]}>()
  for(const line of lines){if(line.supervisor)continue;const task=resolve(s,o,line.id,reportCellText(line.values[5],5));if(!task)continue;const g=groups.get(task.id)??{task,lines:[]};g.lines.push(line);groups.set(task.id,g)}
  const patches:Record<string,Record<number,string>>={}
  for(const {task,lines:members}of groups.values()){
    const first=members[0],raw:Values={}
    for(const f of ['task','category','group','type'] as Field[]){const c=columns[f]!,last=o.snapshots[task.id]?.[f];raw[f]=reportCellText((last!==undefined?members.find(l=>reportCellText(l.values[c],c)!==last):undefined)?.values[c]??first.values[c],c)}
    raw.team=[...new Set(members.map(l=>String(l.values[13]??'')).filter(Boolean))].join(', ')
    raw.assignees=[...new Set(members.filter(l=>!isReportDirector(String(l.values[14]??''),{Q:String(l.values[16]??'')})&&!/실장/.test(String(l.values[16]??''))).map(l=>String(l.values[14]??'')).filter(Boolean))].join(', ')
    for(const f of [...plans,...(kind==='actual'?actuals:[])]){
      const c=columns[f]!,values=members.map(l=>reportCellText(l.values[c],c)),points=values.map(v=>({v,p:reportSchedulePoint(v,year,weeks)}))
      if(points.some(x=>x.p.error))continue
      const dated=points.filter(x=>x.p.index!==null).sort((a,b)=>a.p.index!-b.p.index!||(a.p.day??0)-(b.p.day??0))
      raw[f]=dated.length?(f.endsWith('End')?dated[dated.length-1].v:dated[0].v):values.find(Boolean)??''
    }

    const allowed=Object.keys(raw) as Field[]
    const next=exchange(s,task,o,writer,raw,allowed,(f,v)=>f!=='team'&&f!=='assignees'&&(v.edited||actuals.includes(f)))
    if(plans.every(f=>raw[f]!==undefined&&raw[f]===next[f]))task.planSpans=members.map(l=>({start:reportCellText(l.values[28],28),mid:reportCellText(l.values[29],29),end:reportCellText(l.values[30],30)})).filter(span=>!Object.values(span).some(v=>reportSchedulePoint(v,year,weeks).error))
    for(const f of allowed)if(columns[f]!==undefined)for(const line of members){if(next[f]!==raw[f]||(['task','category','group','type'].includes(f)&&reportCellText(line.values[columns[f]!],columns[f]!)!==next[f]))patches[line.id]={...patches[line.id],[columns[f]!]:next[f]!}}
  }
  return patches
  })
}
const linkClient=crypto.randomUUID()
function progressWriter(data:ProgressData){return `progress:${data.spreadsheetId??data.source}:${data.tabTitle}:${linkClient}`}
export async function syncProgressTasks(data:ProgressData,drafts:Drafts):Promise<Drafts> {
  if(!data.year)return drafts
  const year=data.year
  return update(year,s=>{const writer=progressWriter(data),o=origin(s,writer)
  const l1s=[...new Set([...data.rows,...drafts.newRows].map(r=>r.l1))],rows=exportRows(data,drafts,l1s),reports=buildWorkReportRows(data,drafts,l1s)
  let next:Drafts={...drafts,edits:{...drafts.edits},newRows:drafts.newRows.map(n=>({...n,fields:{...n.fields},cells:{...n.cells}}))}
  const linked=new Set<string>()
  rows.forEach((row)=>{
    const r=reports.find(x=>x.key===row.key);if(!r)return
    if(reports.filter(x=>reportTaskIdentity(x.task)===reportTaskIdentity(r.task)).length>1)return
    const task=resolve(s,o,row.key,r.task);if(!task)return;linked.add(task.id)
    const raw:Values=Object.fromEntries([...actuals,'task','category','group','type','team','assignees'].map(f=>[f,r[f as keyof typeof r]]))
    // Preserve exact report dates when a weekly projection still represents the same week.
    for(const f of actuals){const previous=o.snapshots[task.id],precise=previous?previous[f]:task.fields[f]?.value;if(precise&&raw[f]&&/월.*주/.test(raw[f]!)&&reportSchedulePoint(raw[f]!,year,data.weekCols).index===reportSchedulePoint(precise,year,data.weekCols).index)raw[f]=precise}
    const values=exchange(s,task,o,writer,raw,Object.keys(raw) as Field[],()=>true)
    const fields:Record<string,string>={}
    for(const [f,id]of [['task','name'],['type','category'],['team','team'],['assignees','assignees']] as [Field,string][]){if(values[f]!==undefined)fields[id]=values[f]!}
    if(values.actualMid!==r.actualMid)fields.stageDev=values.actualMid??''
    if(values.actualEnd!==r.actualEnd)fields.doneDate=values.actualEnd??''
    const old=effectiveCells(row,row.isNew?undefined:drafts.edits[row.key]),cells={...old}
    const paint=(start:string,end:string,kind:'plan'|'actual')=>{
      for(const w of data.weekCols)if(cells[w.key]?.f===kind)cells[w.key]={m:'',f:null}
      const a=reportSchedulePoint(start,year,data.weekCols).index,b=reportSchedulePoint(end,year,data.weekCols).index
      for(const [n,w]of data.weekCols.entries()){if(kind==='plan'&&old[w.key]?.f==='actual'){cells[w.key]=old[w.key];continue}if(a!==null&&b!==null&&n>=a&&n<=b)cells[w.key]={f:kind,m:n===a?'S':n===b?(kind==='plan'?'F':'완'):''};else if(n===a)cells[w.key]={f:kind,m:'S'};else if(n===b)cells[w.key]={f:kind,m:kind==='plan'?'F':'완'}}
    }
    const planStart=task.fields.planStart,planEnd=task.fields.planEnd
    if(planStart||planEnd){
      paint(planStart?.value??'',planEnd?.value??'','plan')
      if(task.planSpans?.length){
        for(const w of data.weekCols)if(cells[w.key]?.f==='plan')cells[w.key]={m:'',f:null}
        for(const span of task.planSpans){const a=reportSchedulePoint(span.start,year,data.weekCols).index,b=reportSchedulePoint(span.end,year,data.weekCols).index,mid=reportSchedulePoint(span.mid,year,data.weekCols).index;for(const [n,w]of data.weekCols.entries()){if(cells[w.key]?.f==='actual')continue;if(a!==null&&b!==null&&n>=a&&n<=b||n===a||n===b||n===mid)cells[w.key]={f:'plan',m:n===a?'S':n===b?'F':''}}}
      }
    }
    if(actuals.some(f=>values[f]!==raw[f]))paint(values.actualStart??'',values.actualEnd??'','actual')
    // Remove unchanged cells/fields: linked values remain ordinary pending sheet edits.
    const patch:RowEdit={...(drafts.edits[row.key]??{}),fields:{...drafts.edits[row.key]?.fields},cells:{...drafts.edits[row.key]?.cells}}
    for(const [id,v]of Object.entries(fields))if((id==='name'?row.l3:row.values[id]??'')!==v)patch.fields![id]=v;else delete patch.fields![id]
    for(const w of data.weekCols){const c=cells[w.key]??{m:'',f:null},base={m:row.weeks[w.key]??'',f:row.fills[w.key]??null};if(c.m!==base.m||c.f!==base.f)patch.cells![w.key]=c;else delete patch.cells![w.key]}
    const levelChanged=(values.category??row.l1)!==row.l1||(values.group??row.l2)!==row.l2
    if(levelChanged&&!row.isNew){
      const n=makeNewRow({l1:values.category??row.l1,l2:values.group??row.l2,l2Tag:row.l2Tag,h:row.h})
      n.fields={...row.values,name:row.l3,...drafts.edits[row.key]?.fields,...fields};n.cells=cells;n.bg={...row.bg,...drafts.edits[row.key]?.bg};n.notes={...row.notes,...drafts.edits[row.key]?.notes};n.fmt={...row.fmt,...drafts.edits[row.key]?.fmt}
      next.newRows.push(n);next.deleted=[...new Set([...(next.deleted??[]),row.key])];delete next.edits[row.key];o.bindings[`new:${n.id}`]=task.id
    }else if(row.isNew){const n=next.newRows.find(n=>`new:${n.id}`===row.key);if(n){n.l1=values.category??n.l1;n.l2=values.group??n.l2;n.fields={...n.fields,...fields};n.cells=cells}}
    else if(Object.keys(patch.fields!).length||Object.keys(patch.cells!).length)next.edits[row.key]=patch
    else {delete patch.fields;delete patch.cells;if(Object.keys(patch).length)next.edits[row.key]=patch;else delete next.edits[row.key]}
  })
  // Newly planned tasks appear in the existing format without replacing the table.
  for(const task of Object.values(s.tasks))if(!linked.has(task.id)&&!reports.some(r=>task.aliases.includes(reportTaskIdentity(r.task)))&&!(drafts.deleted??[]).some(k=>o.bindings[k]===task.id)&&task.fields.task?.writer.startsWith('report:')){
    const n=makeNewRow({l1:task.fields.category?.value??'',l2:task.fields.group?.value??'',l2Tag:null,h:null})
    n.fields={name:task.fields.task.value,category:task.fields.type?.value??'',team:task.fields.team?.value??'',assignees:task.fields.assignees?.value??''}
    next.newRows.push(n);o.bindings[`new:${n.id}`]=task.id
  }
  if(JSON.stringify(next)===JSON.stringify(drafts))return drafts
  return next
  })
}
