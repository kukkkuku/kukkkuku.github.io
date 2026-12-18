import { useState } from 'react'
import Modal from '../ui/Modal'
import Button from '../Button'
import type { ReportLiveIssue } from '../../utils/workReportIssues'
import type { ReportImportAudit } from '../../utils/workReportDataImport'
export default function WorkReportCorrections({issues,audit,onClose,onCell,onKeep,onKeepAllHours,onCalculateAll,onRemove,onYearBatch,onUnscheduled,onUndoBatch,canUndoBatch,year}:{canUndoBatch:boolean;onUnscheduled:(scope:string)=>void;onUndoBatch:()=>void;year:number;onYearBatch:(from:number,scope:string)=>void;issues:ReportLiveIssue[];audit?:ReportImportAudit;onClose:()=>void;onCell:(id:string,col:number,value:string)=>void;onKeep:(issue:ReportLiveIssue)=>void;onKeepAllHours:()=>void;onCalculateAll:()=>void;onRemove:(id:string)=>void}){
  const [query,setQuery]=useState(''),[kind,setKind]=useState(''),[page,setPage]=useState(0)
  const [scope,setScope]=useState('plan')
  const dates=issues.filter(i=>i.kind==='date'&&(scope==='all'||(scope==='plan'?i.col<31:i.col>=31)))
  const yearGroups=[...new Set(dates.filter(i=>i.suggestion).map(i=>Number(i.value.slice(0,4))))].filter(n=>n!==year&&n>=2000&&n<=2099)
  const filtered=issues.filter(i=>(!kind||i.kind===kind)&&(!query||`${i.task} ${i.person} ${i.field}`.includes(query)))
  const pages=Math.max(1,Math.ceil(filtered.length/40)),current=Math.min(page,pages-1),hours=issues.filter(i=>i.kind==='hours')
  if(!issues.length)return <Modal title="반영 후 확인·수정" size="md" onClose={onClose}>
    <div className="flex flex-wrap items-center gap-3">
      <p role="status" className="text-sm font-medium text-label">모두 수정되었습니다.</p>
      <Button size="sm" variant="primary" onClick={onClose}>수정 완료</Button>
    </div>
  </Modal>

  return <Modal title="반영 후 확인·수정" size="lg" onClose={onClose} footer={<Button size="sm" onClick={onClose}>수정 마치기</Button>}>
    <div className="grid items-start gap-3 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
      <section aria-label="일괄 수정" className="min-w-0 space-y-2 rounded-control bg-subtle p-2.5 text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <h4 className="font-semibold">일괄 수정</h4>
          <span role="status" className="text-xs text-label-2">남은 확인 {issues.length}건</span>
        </div>
        {hours.length>0&&<div className="space-y-1.5 border-t border-separator pt-2">
          <p className="text-xs font-medium">공수 불일치 {hours.length}건</p>
          <div className="flex flex-wrap gap-1">
            <Button size="sm" onClick={onKeepAllHours}>원본값 유지</Button>
            <Button size="sm" onClick={onCalculateAll}>자동 계산</Button>
          </div>
        </div>}
        {issues.some(i=>i.kind==='date')&&<div className="space-y-1.5 border-t border-separator pt-2">
          <select aria-label="일괄 수정 범위" value={scope} onChange={e=>setScope(e.target.value)} className="h-7 w-full rounded-control border border-separator px-2 text-xs">
            <option value="plan">계획 일정</option><option value="actual">실적 일정</option><option value="all">계획·실적 모두</option>
          </select>
          {yearGroups.map(from=><Button key={from} size="sm" className="w-full" onClick={()=>onYearBatch(from,scope)}>
            {from}년 → {year}년 ({dates.filter(i=>i.suggestion&&Number(i.value.slice(0,4))===from).length}건)
          </Button>)}
          <Button size="sm" className="w-full" disabled={!dates.length} onClick={()=>onUnscheduled(scope)}>{dates.length}건 모두 미정으로</Button>
        </div>}
        {canUndoBatch&&<Button size="sm" variant="ghost" onClick={onUndoBatch}>일괄 변경 되돌리기</Button>}
        {audit&&<details className="border-t border-separator pt-2 text-xs text-label-2">
          <summary className="cursor-pointer">업로드 기록 {audit.issues.length}건</summary>
          <p className="mt-1 break-words">{audit.name}</p>
        </details>}
      </section>
      <section aria-label="항목별 상세" className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <input aria-label="수정 항목 검색" placeholder="업무·담당자·항목 검색" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}} className="h-7 w-48 max-w-full rounded-control border border-separator px-2 text-sm"/>
          <select aria-label="수정 항목 유형" value={kind} onChange={e=>{setKind(e.target.value);setPage(0)}} className="h-7 rounded-control border border-separator px-2 text-xs">
            <option value="">전체</option><option value="hours">공수</option><option value="date">일정</option><option value="value">입력값</option><option value="duplicate">중복 행</option>
          </select>
        </div>
        <div className="max-h-[min(42dvh,400px)] space-y-1.5 overflow-auto overscroll-contain">
          {filtered.slice(current*40,(current+1)*40).map(i=><IssueRow key={i.key+i.signature} issue={i} onCell={onCell} onKeep={onKeep} onRemove={onRemove}/>)}
          {!filtered.length&&<p className="p-2 text-sm">검색 조건에 맞는 항목이 없습니다.</p>}
        </div>
        {pages>1&&<div className="flex items-center gap-2 text-xs">
          <Button size="sm" disabled={current===0} onClick={()=>setPage(current-1)}>이전</Button>{current+1} / {pages}<Button size="sm" disabled={current+1>=pages} onClick={()=>setPage(current+1)}>다음</Button>
        </div>}
      </section>
    </div>
  </Modal>

}
function IssueRow({issue:i,onCell,onKeep,onRemove}:{issue:ReportLiveIssue;onCell:(id:string,col:number,value:string)=>void;onKeep:(issue:ReportLiveIssue)=>void;onRemove:(id:string)=>void}){
  const [value,setValue]=useState(i.value),[error,setError]=useState('')
  function apply(){if(i.kind==='date'&&value&&!/^20\d{2}-\d{2}-\d{2}$/.test(value)&&! /^(일정 미정|미정|-)$/.test(value)){setError('YYYY-MM-DD 또는 일정 미정으로 입력해 주세요.');return}onCell(i.lineId,i.col,value);setError('')}
  return <article className="rounded-control border border-accent/25 bg-accent-soft p-2"><div className="flex flex-wrap items-start justify-between gap-1"><div><strong className="text-sm">{i.task}</strong><p className="text-xs text-label-2">{i.person} · 현재 표 {i.row}행 · {i.field}</p></div><span className="text-xs">현재 값: <b>{i.value||'빈 값'}</b></span></div><p className="my-1 text-xs">{i.message}</p><div className="flex flex-wrap gap-2">{i.kind==='hours'?<><Button size="sm" onClick={()=>onKeep(i)}>원본 {i.value} 유지</Button><Button size="sm" onClick={()=>onCell(i.lineId,i.col,i.suggestion!)}>계산값 {i.suggestion} 적용</Button></>:i.kind==='duplicate'?<><Button size="sm" onClick={()=>onKeep(i)}>별도 업무로 유지</Button><Button size="sm" onClick={()=>onRemove(i.lineId)}>이 중복 행 제외</Button></>:<>{i.options?<select aria-label={`${i.person} ${i.field} 수정`} value={value} onChange={e=>setValue(e.target.value)} className="h-8 rounded-control border border-separator px-2 text-sm"><option value="">선택</option>{i.options.map(v=><option key={v}>{v}</option>)}</select>:<input aria-label={`${i.person} ${i.field} 수정`} value={value} onChange={e=>setValue(e.target.value)} placeholder={i.kind==='date'?'YYYY-MM-DD':'수정값'} className="h-8 w-44 rounded-control border border-separator px-2 text-sm"/>}<Button size="sm" onClick={apply}>수정 적용</Button>{i.kind==='date'&&<Button size="sm" onClick={()=>onCell(i.lineId,i.col,'일정 미정')}>일정 미정으로</Button>}{i.suggestion&&<Button size="sm" onClick={()=>onCell(i.lineId,i.col,i.suggestion!)}>작성 연도로 수정</Button>}</>}{error&&<span role="alert" className="text-xs text-danger">{error}</span>}</div></article>
}
