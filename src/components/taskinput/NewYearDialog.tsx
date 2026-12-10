import { useRef, useState } from 'react'
import { FilePlus2, Upload, X } from 'lucide-react'
import Button from '../Button'
import YearPicker from '../YearPicker'
import FileChip from '../ui/FileChip'
import { readOWProgressSource } from '../../utils/workReportImport'
import type { WorkReportRow } from '../../utils/workReport'

export type Carry = 'open' | 'all' | 'structure'
export interface NewYearOptions {
  year: number
  mode: 'blank' | 'inherit' | 'plan' | 'current' | 'excel' | 'existing'
  carry: Carry
  l1: string
  target: 'sheet' | 'file' | 'local'
  sourceRows?: WorkReportRow[]
}
export default function NewYearDialog({defaultYear,taken,sheetTaken,inheritFrom,onCreate,onClose,sheetName,canCreateFile,plans=[],currentRows}:{
  defaultYear:number; taken:string[]; sheetTaken:string[]; inheritFrom:string|null
  onCreate:(options:NewYearOptions)=>Promise<boolean>; onClose:()=>void
  sheetName?:string; canCreateFile?:boolean; plans?:{year:number;count:number}[]
  currentRows?:WorkReportRow[]; localProjects?:{year:number;count:number}[]
}) {
  const [year,setYear]=useState(defaultYear)
  const [mode,setMode]=useState<NewYearOptions['mode']>(currentRows?'current':plans.some(p=>p.year===defaultYear)?'plan':inheritFrom?'inherit':'excel')
  const [target,setTarget]=useState<NewYearOptions['target']>(sheetName?'sheet':canCreateFile?'file':'local')
  const [excel,setExcel]=useState<{name:string;rows:WorkReportRow[]}|null>(null)
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const input=useRef<HTMLInputElement>(null)
  const plan=plans.find(p=>p.year===year)
  const inheritYear=inheritFrom?.match(/20\d{2}/)?.[0]??String(defaultYear-1)
  const to=target
  const title=`${year} 추진현황`
  const same=(value:string)=>value.replace(/\s/g,'')===title.replace(/\s/g,'')
  const clash=to==='sheet'?sheetTaken.some(same):to==='local'?taken.some(same):false
  const missing=mode==='plan'?!plan?.count:mode==='excel'?!excel?.rows.length:mode==='current'?!currentRows?.length:mode==='inherit'?!inheritFrom:true
  const action=to==='sheet'?'시트에 탭 만들기':to==='file'?'새 구글시트 만들기':'이 브라우저에 만들기'
  async function load(file:File) {
    setBusy(true);setError('')
    try{const result=await readOWProgressSource(await file.arrayBuffer(),file.name);setExcel({name:file.name,rows:result.rows})}
    catch(e){setError(e instanceof Error?e.message:'파일을 읽지 못했습니다.')}
    finally{setBusy(false);if(input.current)input.current.value=''}
  }
  const opt=(on:boolean)=>`flex w-full items-start gap-2.5 rounded-[10px] border px-3 py-2.5 text-left ${on?'border-accent bg-accent-soft/60 ring-1 ring-accent':'border-hairline hover:bg-black/[0.03]'}`
  const radio=(on:boolean)=>`mt-[3px] h-3.5 w-3.5 shrink-0 rounded-full border ${on?'border-[4px] border-accent':'border-[#C7C7CC]'}`
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4" onMouseDown={()=>{if(!busy)onClose()}}><form role="dialog" aria-modal="true" aria-label="새 연도·추진현황 만들기" className="max-h-[94dvh] w-[min(560px,calc(100vw-2rem))] overflow-y-auto rounded-[14px] bg-white p-6 shadow-dialog" onMouseDown={e=>e.stopPropagation()} onSubmit={async e=>{
    e.preventDefault();if(busy||clash||missing)return;setBusy(true);setError('')
    try{const ok=await onCreate({year,mode,carry:'all',l1:'새 그룹',target:to,sourceRows:mode==='current'?currentRows:mode==='excel'?excel?.rows:undefined});if(ok)onClose();else setError('구글시트에 저장하지 못했습니다. 아래 안내 또는 연결 상태를 확인하고 다시 시도해 주세요. 기존 데이터는 유지됩니다.')}
    catch(e){setError(e instanceof Error?e.message:'추진현황을 만들지 못했습니다.')}
    finally{setBusy(false)}
  }}>
    <div className="flex items-start justify-between"><div><h2 className="flex items-center gap-2 text-[17px] font-bold text-label"><FilePlus2 size={19} className="text-accent"/>새 연도·추진현황 만들기</h2><p className="mt-1 text-xs leading-relaxed text-label-2">데이터와 저장 위치를 선택합니다. 가져온 데이터는 기존 추진현황 양식으로 만듭니다.</p></div><button type="button" disabled={busy} onClick={onClose} aria-label="닫기" className="rounded-full p-1.5 text-label-3 hover:bg-black/[0.06]"><X size={16}/></button></div>
    <div className="mt-5 flex items-center gap-3 text-sm"><span className="font-semibold">연도</span><YearPicker year={year} onChange={n=>{if(!busy){setYear(n);setError('')}}}/><span className="text-label-2">{title}</span></div>
    <p className="mb-2 mt-5 text-sm font-semibold">데이터</p>
    <div className="space-y-2" role="group" aria-label="가져올 데이터">
      <button type="button" disabled={busy} aria-pressed={mode==='plan'||mode==='current'} onClick={()=>{setMode(currentRows?'current':'plan');setError('')}} className={opt(mode==='plan'||mode==='current')}><span className={radio(mode==='plan'||mode==='current')}/><span><strong className="block text-sm">OW 업무실적·계획에서 가져오기</strong><span className="text-xs text-label-2">{currentRows?`현재 작성본 · ${currentRows.length}개 업무`:plan?.count?`${year}년 저장된 업무계획 · ${plan.count}개 업무`:`${year}년 업무계획을 작성하고 저장해 주세요.`}</span></span></button>
      <button type="button" disabled={busy} aria-pressed={mode==='excel'} onClick={()=>{setMode('excel');setError('')}} className={opt(mode==='excel')}><span className={radio(mode==='excel')}/><span><strong className="block text-sm">엑셀파일 업로드</strong><span className="text-xs text-label-2">OW 엑셀의 업무명·담당자·일정 데이터를 가져옵니다.</span></span></button>
      {mode==='excel'&&<div className="flex flex-wrap items-center gap-2 pl-6 text-xs"><Button size="sm" disabled={busy} onClick={()=>input.current?.click()}><Upload size={14}/>엑셀 파일 선택</Button>{excel&&<><FileChip name={excel.name} disabled={busy} onRemove={()=>setExcel(null)}/><span>{excel.rows.length}개 업무</span></>}</div>}
      <button type="button" disabled={busy||!inheritFrom} aria-pressed={mode==='inherit'} onClick={()=>{setMode('inherit');setError('')}} className={`${opt(mode==='inherit')} disabled:opacity-50`}><span className={radio(mode==='inherit')}/><span><strong className="block text-sm">{inheritYear}년도에서 가져오기</strong><span className="text-xs text-label-2">기존 과제와 담당자를 가져오고 계획·실적 일정은 비웁니다.</span></span></button>
    </div>
    <input ref={input} aria-label="OW 업무계획·실적 파일" type="file" accept=".xlsx" className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)void load(f)}}/>
    <p className="mb-2 mt-5 text-sm font-semibold">저장 위치</p><div className="space-y-2">
      {sheetName&&<button type="button" disabled={busy} onClick={()=>setTarget('sheet')} className={`${opt(to==='sheet')} disabled:opacity-50`}><span className={radio(to==='sheet')}/><span><strong className="block text-sm">연결된 시트에 탭 추가</strong><span>「{sheetName}」에 「{title}」 탭을 만듭니다.</span></span></button>}
      {canCreateFile&&<button type="button" disabled={busy} onClick={()=>setTarget('file')} className={`${opt(to==='file')} disabled:opacity-50`}><span className={radio(to==='file')}/><span><strong className="block text-sm">새 구글시트 파일 만들기</strong><span className="text-xs text-label-2">「{year} 실적관리」 파일을 만들고 연결합니다. 팀원 공유는 직접 해 주세요.</span></span></button>}
      <button type="button" disabled={busy} onClick={()=>setTarget('local')} className={opt(to==='local')}><span className={radio(to==='local')}/><span><strong className="block text-sm">이 브라우저에 저장</strong><span className="text-xs text-label-2">구글시트를 만들지 않습니다. 나중에 이 창에서 시트로 옮길 수 있습니다.</span></span></button>
    </div>
    {clash&&<p role="alert" className="mt-3 text-sm text-danger">{to==='sheet'?`연결된 시트에 「${title}」 탭이 이미 있습니다. 다른 연도 또는 새 구글시트 파일을 선택해 주세요.`:`${year}년 추진현황이 이미 있습니다. 다른 연도 또는 구글시트 저장 위치를 선택해 주세요.`}</p>}
    {error&&<p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
    <div className="mt-5 flex justify-end gap-2"><Button disabled={busy} onClick={onClose}>취소</Button><Button type="submit" variant="primary" disabled={busy||clash||missing}>{busy?'만드는 중…':action}</Button></div>
  </form></div>
}
