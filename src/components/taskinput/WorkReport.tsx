import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, FileSpreadsheet, Pencil, RotateCcw, Upload, X } from 'lucide-react'
import Button from '../Button'
import IconButton from '../IconButton'
import Modal from '../ui/Modal'
import Select from '../ui/Select'
import { icSm } from '../ui/icon'
import { accountScope } from '../../utils/accountScope'
import { saveBlobLocally } from '../../utils/localSave'
import { buildWorkReportRows, filterWorkReport, normalizeReportTeam, reportSourceKey, type ReportEdits, type WorkReportRow } from '../../utils/workReport'
import { buildWorkReportExcel, readReportTemplate, reportValues, type ReportTemplate } from '../../utils/workReportExcel'
import { readPptReportTemplate, pptCriteriaRows, pptCriteriaYear, type PptReportTemplate } from '../../utils/pptReportTemplate'
import { workReportToProgress } from '../../utils/workReportProgress'
import { downloadProgressExcel } from '../../utils/progressExport'
import type { Drafts, ProgressData } from '../../utils/progressBoard'

const inputClass = 'h-8 w-full rounded-control border border-separator bg-white px-2.5 text-sm'
const EDIT_FIELDS: [keyof WorkReportRow, string][] = [['category','업무분장'],['group','세부업무'],['task','업무명'],['type','과제/일반'],['team','담당팀'],['assignees','담당자'],['planStart','착수보고계획'],['planMid','중간보고계획'],['planEnd','완료보고계획'],['actualStart','착수보고실적'],['actualMid','중간보고실적'],['actualEnd','완료보고실적']]
function readEdits(key: string): ReportEdits {
  try { const v = JSON.parse(localStorage.getItem(key) ?? '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {} } catch { return {} }
}
export default function WorkReport({ data, drafts, l1s }: { data: ProgressData; drafts: Drafts; l1s: string[] }) {
  const [pptTemplate, setPptTemplate] = useState<PptReportTemplate | null>(null)
  const [reportYear, setReportYear] = useState(data.year ?? new Date().getFullYear())
  const storageKey = `work-report:v1:${accountScope()}:${reportSourceKey(data)}`
  const source = useMemo(() => pptTemplate ? pptCriteriaRows(pptTemplate) : buildWorkReportRows(data, drafts, l1s), [data, drafts, l1s, pptTemplate])
  const sourceCategories = [...new Set(source.map((r) => r.category))]
  const [pickedCategories, setPickedCategories] = useState<string[]>(sourceCategories)
  const [team, setTeam] = useState('')
  const [from, setFrom] = useState(1)
  const [to, setTo] = useState(12)
  const [includeUndated, setIncludeUndated] = useState(true)
  const [splitPeople, setSplitPeople] = useState(true)
  const [edits, setEdits] = useState<ReportEdits>(() => readEdits(storageKey))
  const [cacheError, setCacheError] = useState('')
  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify(edits)); setCacheError('') } catch { setCacheError('브라우저에 작성 내용을 저장하지 못했습니다. 화면을 닫기 전에 엑셀을 다운로드해 주세요.') } }, [edits, storageKey])
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState('')
  const [template, setTemplate] = useState<ReportTemplate | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const pptRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [editCopy, setEditCopy] = useState<WorkReportRow | null>(null)
  const rows = source.map((r) => ({ ...r, ...edits[r.key], key: r.key, months: r.months }))
  const categories = [...new Set([...sourceCategories, ...rows.map((r) => r.category)])]
  const teams = new Map(rows.filter((r) => r.team.trim()).map((r) => [normalizeReportTeam(r.team), r.team]))
  const filtered = filterWorkReport(rows, pickedCategories, team, from, to, includeUndated).filter((r) => !query.trim() || `${r.task} ${r.group} ${r.assignees}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const selected = filtered.filter((r) => !excluded.has(r.key))
  const selectedCount = reportValues(selected, splitPeople).length
  const noSchedule = selected.filter((r) => !r.months.length).length
  const allSelected = filtered.length > 0 && selected.length === filtered.length
  async function loadTemplate(file: File) {
    setBusy(true); setError(''); setMessage('')
    try {
      const next = await readReportTemplate(await file.arrayBuffer(), file.name); setTemplate(next); setMessage('양식을 불러왔습니다. 다운로드 시 데이터 영역을 선택한 업무로 교체합니다. 원본 파일은 유지됩니다.') }
    catch (e) { setError(e instanceof Error ? e.message : '양식을 읽지 못했습니다.') }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = '' }
  }
  async function loadCriteria(file: File) {
    setBusy(true); setError(''); setMessage('')
    try {
      const next=await readPptReportTemplate(await file.arrayBuffer(),file.name)
      const nextRows=pptCriteriaRows(next)
      setPptTemplate(next);setPickedCategories([...new Set(nextRows.map(r=>r.category))]);setTeam('');setQuery('');setExcluded(new Set());setIncludeUndated(true)
      const year=pptCriteriaYear(next);if(year)setReportYear(year)
      setMessage(`${nextRows.length}개 업무기준을 불러왔습니다. 담당자·공수·일정을 작성한 뒤 산출물 엑셀 양식으로 다운로드하세요.`)
    }catch(e){setError(e instanceof Error?e.message:'PPT를 읽지 못했습니다.')}
    finally{setBusy(false);if(pptRef.current)pptRef.current.value=''}
  }
  async function downloadProgress() {
    setBusy(true);setError('');setMessage('')
    try { const progress=workReportToProgress(selected,reportYear);await downloadProgressExcel(progress,{edits:{},newRows:[]},[...new Set(progress.rows.map(r=>r.l1))]);setMessage('같은 입력값으로 추진현황 엑셀을 만들었습니다. 추진현황에서 불러와 사용할 수 있습니다.') }
    catch(e){setError(e instanceof Error?e.message:'추진현황을 만들지 못했습니다.')}
    finally{setBusy(false)}
  }
  async function download() {
    setBusy(true); setError(''); setMessage('')
    try {
      const blob = await buildWorkReportExcel(selected, splitPeople, template)
      await saveBlobLocally(blob, (template?.name.replace(/\.xlsx$/i,'_작성본.xlsx') ?? `${reportYear}년_OW업무계획.xlsx`).replace(/[\\/:*?"<>|]/g,'_'))
      setMessage(`${selected.length}개 업무 · ${selectedCount}행을 산출물 엑셀 양식에 채웠습니다.`)
    } catch (e) { setError(e instanceof Error ? e.message : '엑셀을 만들지 못했습니다.') }
    finally { setBusy(false) }
  }
  function openEdit(row: WorkReportRow) { setEditingKey(row.key); setEditCopy({ ...row }) }
  function saveEdit() {
    if (!editCopy || !editingKey) return
    const original = source.find((r) => r.key === editingKey)
    if (!original) { setError('원본에서 삭제된 업무입니다. 목록을 다시 확인해 주세요.'); setEditingKey(null); return }
    const patch: Partial<WorkReportRow> = {}
    for (const [key] of EDIT_FIELDS) if (editCopy[key] !== original[key]) Object.assign(patch, { [key]: editCopy[key] })
    patch.ow = { ...editCopy.ow }
    setEdits((old) => ({ ...old, [editingKey]: patch }));
    setPickedCategories((old) => old.includes(editCopy.category) ? old : [...old, editCopy.category])
    if (team && normalizeReportTeam(editCopy.team) !== team) setTeam('')
    setEditingKey(null)
  }
  return <section className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-xl font-semibold text-label">업무실적·업무계획</h1><p className="mt-1 text-sm text-label-2">PPT 업무기준을 바탕으로 입력하고, 지정한 OW 엑셀 양식과 추진현황 데이터를 생성합니다.</p></div>
      <div className="flex gap-2"><Button disabled={busy || !selected.length} onClick={()=>void downloadProgress()}><Download {...icSm} />추진현황 엑셀</Button><Button variant="primary" disabled={busy || !selected.length || !template} onClick={() => void download()}><Download {...icSm} />{busy ? '처리 중…' : 'OW 엑셀 다운로드'}</Button></div>
    </div>
    <div className="rounded-card border border-separator p-4">
      <div className="mb-3 flex items-center justify-between gap-3"><span className="text-sm font-medium text-label">카테고리</span><div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setPickedCategories(categories)}>모두 선택</Button><Button size="sm" variant="ghost" onClick={() => setPickedCategories([])}>선택 해제</Button></div></div>
      <div className="flex flex-wrap gap-x-5 gap-y-2">{categories.map((c) => <label key={c} className="flex items-center gap-2 text-sm text-label"><input type="checkbox" checked={pickedCategories.includes(c)} onChange={(e) => setPickedCategories((old) => e.target.checked ? [...old, c] : old.filter((v) => v !== c))} />{c}</label>)}</div>
      <div className="mt-4 flex flex-wrap items-end gap-4 border-t border-separator pt-4">
        <label className="text-sm text-label-2">담당팀<Select value={team} onChange={(e) => setTeam(e.target.value)} className="mt-1 h-8 min-w-[150px] px-2.5" aria-label="담당팀"><option value="">모든 팀</option>{[...teams].map(([key,name])=><option key={key} value={key}>{name}</option>)}</Select></label>
        <div><span className="text-sm text-label-2">원본 일정에 포함된 기간</span><div className="mt-1 flex items-center gap-2"><Select value={from} onChange={(e) => { const n=Number(e.target.value); setFrom(n); if(n>to)setTo(n) }} aria-label="시작 월" className="h-8 px-2.5">{Array.from({length:12},(_,i)=><option key={i} value={i+1}>{i+1}월</option>)}</Select><span className="text-label-3">~</span><Select value={to} onChange={(e) => { const n=Number(e.target.value); setTo(n); if(n<from)setFrom(n) }} aria-label="종료 월" className="h-8 px-2.5">{Array.from({length:12},(_,i)=><option key={i} value={i+1}>{i+1}월</option>)}</Select></div></div>
        <label className="flex h-8 items-center gap-2 text-sm text-label"><input type="checkbox" checked={includeUndated} onChange={(e)=>setIncludeUndated(e.target.checked)} />일정 없는 업무 포함</label>
        <label className="flex h-8 items-center gap-2 text-sm text-label"><input type="checkbox" checked={splitPeople} onChange={(e)=>setSplitPeople(e.target.checked)} />담당자별 행으로 나누기</label>
      </div>
    </div>
    <div className="space-y-3 rounded-card border border-separator p-4 text-sm">
      <div className="flex flex-wrap items-center gap-3"><strong className="w-28">1. 업무기준 PPT</strong><span className="min-w-0 flex-1 truncate text-label-2">{pptTemplate?.name??'미선택 · 현재는 추진현황 업무 사용'}</span><Button disabled={busy} onClick={()=>pptRef.current?.click()}><Upload {...icSm}/>PPT 불러오기</Button><input ref={pptRef} type="file" accept=".pptx" className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)void loadCriteria(f)}}/>{pptTemplate&&<IconButton aria-label="PPT 기준 해제" onClick={()=>{setPptTemplate(null);setPickedCategories(l1s)}}><X {...icSm}/></IconButton>}</div>
      <div className="flex flex-wrap items-center gap-3"><strong className="w-28">2. 산출물 엑셀</strong><span className="min-w-0 flex-1 truncate text-label-2">{template?.name??'기존 OW 엑셀 양식을 선택하세요'}</span><Button disabled={busy} onClick={()=>fileRef.current?.click()}><FileSpreadsheet {...icSm}/>엑셀 양식 불러오기</Button><input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)void loadTemplate(f)}}/></div>
      <div className="flex items-center gap-3 border-t border-separator pt-3"><label htmlFor="report-year">작성 연도</label><input id="report-year" type="number" min={2000} max={2100} value={reportYear} onChange={e=>{const n=Number(e.target.value);if(n>=2000&&n<=2100)setReportYear(n)}} className={`${inputClass} max-w-[100px]`}/><span className="text-label-2">PPT의 LV1→D · LV2→E · LV3→F · 중점/일상→G 과제/일반 · 주관부서→N</span></div>
      <p className="text-label-2">OW 엑셀의 머리글·열 순서·너비·서식·참고 시트를 유지합니다. PPT에 없는 담당자·공수·일정은 직접 입력합니다. 작성 내용은 이 브라우저에 저장되며, 새로고침 후에는 같은 기준 PPT와 엑셀 양식을 다시 선택해 주세요.</p>
    </div>
    {(cacheError || error) && <p role="alert" className="rounded-control bg-danger-soft p-3 text-sm text-danger">{error || cacheError}</p>}
    {message && <p role="status" className="text-sm text-label-2">{message}</p>}
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-label"><strong>{selected.length}개 업무</strong> 선택 · 엑셀 {selectedCount}행{noSchedule>0 && <span className="ml-2 text-label-2">일정 미입력 {noSchedule}건</span>}</p><input aria-label="업무·담당자 검색" placeholder="업무·담당자 검색" value={query} onChange={(e)=>setQuery(e.target.value)} className={`${inputClass} max-w-[260px]`} /></div>
      <p className="mb-3 text-xs text-label-2">담당자·일정·공수는 업무 이름을 눌러 입력합니다. 주차 일정은 주차 그대로 표시합니다. 회색 일정은 계획, 분홍 S·기간은 착수 실적, 분홍 ‘완’은 완료 실적입니다. 원본에 없는 일정·공수는 비워 둡니다.</p>
      <div className="overflow-x-auto rounded-card border border-separator">
        <table className="w-full min-w-[1120px] text-left text-sm">
          <thead className="bg-black/[0.03] text-label-2"><tr><th className="w-10 p-3"><input type="checkbox" aria-label="보이는 업무 모두 선택" checked={allSelected} disabled={!filtered.length} onChange={(e)=>setExcluded((old)=>{const next=new Set(old);filtered.forEach((r)=>e.target.checked?next.delete(r.key):next.add(r.key));return next})} /></th>{['카테고리 / 업무명','담당팀 / 담당자','분류','계획 (착수 → 완료)','실적 (착수 → 완료)',''].map((h,i)=><th key={i} className="p-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>{filtered.map((r)=><tr key={r.key} className="border-t border-separator align-top hover:bg-black/[0.02]">
            <td className="p-3"><input type="checkbox" aria-label={`${r.task} 선택`} checked={!excluded.has(r.key)} onChange={(e)=>setExcluded((old)=>{const n=new Set(old);e.target.checked?n.delete(r.key):n.add(r.key);return n})} /></td>
            <td className="max-w-[420px] p-3"><p className="mb-1 text-xs text-label-2">{r.category} / {r.group}</p><button className="text-left font-medium text-label hover:underline" onClick={()=>openEdit(r)}>{r.task}</button>{r.sourceNote && <p className="mt-1 text-xs text-label-2">PPT 근거: {r.sourceNote}</p>}{Object.keys(edits[r.key]??{}).length>0 && <span className="ml-2 text-xs text-accent">작성 중</span>}</td>
            <td className="p-3"><p>{r.team||'팀 미입력'}</p><p className="mt-1 text-label-2">{r.assignees||'담당자 미입력'}</p></td><td className="p-3">{r.type||'—'}</td>
            <td className="whitespace-pre-line p-3 text-label-2">{r.planStart||'—'}<br />→ {r.planEnd||'—'}</td><td className="whitespace-pre-line p-3 text-label-2">{r.actualStart||'—'}<br />→ {r.actualEnd||'—'}</td>
            <td className="p-3"><IconButton title="업무 내용·계획·실적 작성" aria-label={`${r.task} 작성`} onClick={()=>openEdit(r)}><Pencil {...icSm} /></IconButton></td>
          </tr>)}</tbody>
        </table>
        {!filtered.length && <p className="py-12 text-center text-sm text-label-2">조건에 맞는 업무가 없습니다. 카테고리·담당팀·기간을 확인해 주세요.</p>}
      </div>
    </div>
    {editingKey && editCopy && <Modal title="업무 내용·계획·실적 작성" size="lg" onClose={()=>setEditingKey(null)} sub="보고서용 내용입니다. 추진현황 원본은 바뀌지 않습니다." footer={<><Button variant="ghost" onClick={()=>{const r=source.find(r=>r.key===editingKey);if(r)setEditCopy({...r})}}><RotateCcw {...icSm} />원본으로 되돌리기</Button><Button onClick={()=>setEditingKey(null)}>취소</Button><Button variant="primary" disabled={!editCopy.task.trim()} onClick={saveEdit}>작성 내용 저장</Button></>}>
      <div className="grid gap-4 md:grid-cols-2">{EDIT_FIELDS.map(([key,label])=><label key={key} className={`text-sm text-label-2 ${key==='task'||key==='actualMid'?'md:col-span-2':''}`}>{label}{key==='type'?<Select aria-label={label} value={editCopy.type} onChange={(e)=>setEditCopy({...editCopy,type:e.target.value})} className="mt-1 h-8 w-full px-2.5"><option value="">미입력</option><option value="과제">과제</option><option value="일반">일반</option></Select>:<textarea aria-label={label} value={String(editCopy[key]??'')} onChange={(e)=>setEditCopy({...editCopy,[key]:e.target.value})} rows={key==='actualMid'?3:1} className="mt-1 w-full resize-y rounded-control border border-separator bg-white px-2.5 py-2 text-sm text-label" />}</label>)}</div>
      <details className="mt-5 border-t border-separator pt-4"><summary className="cursor-pointer text-sm font-medium text-label">조직·인사·공수·성과지표 입력</summary><div className="mt-4 grid gap-4 md:grid-cols-3">{[['B','구분'],['C','본부/공통'],['I','난이도'],['J','중요도'],['K','신규/개선'],['L','본부'],['M','실'],['P','직급'],['Q','직책'],['R','수행/점검'],['S','경력'],['T','희망'],['U','지시'],['V','교육'],['W','단위업무시간'],['X','반복주기'],['Y','연간소요시간'],['Z','성과지표'],['AA','단위'],['AB','년목표']].map(([col,label])=><label key={col} className="text-sm text-label-2">{label}<input aria-label={label} className={`${inputClass} mt-1 text-label`} value={editCopy.ow?.[col]??''} onChange={e=>setEditCopy({...editCopy,ow:{...editCopy.ow,[col]:e.target.value}})}/></label>)}</div><p className="mt-3 text-xs text-label-2">연간소요시간을 비워 두면 단위업무시간 × 반복주기로 계산합니다. 담당자별로 서로 다른 값이 필요하면 엑셀에서 행별로 보완해 주세요.</p></details>
    </Modal>}
  </section>
}
