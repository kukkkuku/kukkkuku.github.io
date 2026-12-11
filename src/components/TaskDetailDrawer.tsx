import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useAppState } from '../state/AppContext'
import { getCellText, COL_NAME, COL_ASSIGNEES, COL_EVAL_GROUP } from '../utils/workBoard'
import IconButton from './IconButton'
import { ic } from './ui/icon'

export default function TaskDetailDrawer({taskId,onClose}:{taskId:string;onClose:()=>void}) {
  const {state}=useAppState()
  const task=state.tasks.find(t=>t.id===taskId)
  const dialog=useRef<HTMLDivElement>(null)
  const titleId=useId()
  useEffect(()=>{
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null
    const overflow=document.body.style.overflow
    document.body.style.overflow='hidden'
    dialog.current?.focus({preventScroll:true})
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();onClose()}
      if(e.key==='Tab'){
        const nodes=dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],[tabindex="0"]')
        if(!nodes?.length){e.preventDefault();return}
        const first=nodes[0],last=nodes[nodes.length-1]
        if(e.shiftKey&&(document.activeElement===first||document.activeElement===dialog.current)){e.preventDefault();last.focus()}
        else if(!e.shiftKey&&(document.activeElement===last||document.activeElement===dialog.current)){e.preventDefault();first.focus()}
      }
    }
    document.addEventListener('keydown',key)
    return()=>{document.body.style.overflow=overflow;document.removeEventListener('keydown',key);previous?.focus({preventScroll:true})}
  },[onClose])
  if(!task)return null
  const linked=(task.workItemIds??[]).flatMap(id=>{const item=state.workBoard.items.find(i=>i.id===id);return item?[item]:[]})
  const people=state.contributions.filter(c=>c.taskId===task.id&&c.contributionPercent>0&&state.members.some(m=>m.id===c.memberId&&(m.active||m.includeContributionWhenInactive||m.id===task.contributionLeaderId))).flatMap(c=>{const member=state.members.find(m=>m.id===c.memberId);return member?[{member,percent:c.contributionPercent}]:[]})
  const text=(label:string,value:string)=><div key={label} className="min-w-0"><dt className="mb-1 text-xs text-label-2">{label}</dt><dd className="whitespace-pre-wrap break-words text-sm leading-relaxed text-label">{value.trim()||'미입력'}</dd></div>
  return createPortal(<div className="fixed inset-0 z-50 flex justify-end bg-black/25" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
    <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="relative flex h-full w-full flex-col bg-white shadow-dialog outline-none sm:w-[420px] sm:rounded-l-[12px] md:w-[460px]">
      <header className="flex shrink-0 items-start gap-3 border-b border-separator px-5 py-4"><div className="min-w-0 flex-1"><h2 id={titleId} className="break-words text-base font-semibold">{task.name}</h2><p className="mt-1 text-xs text-label-2">{task.importance} · 성과 {task.performanceGrade??'미입력'}{linked.length>0?` · 세부 과제 ${linked.length}건`:''}</p></div><IconButton onClick={onClose} aria-label="과제 상세 닫기" className="shrink-0"><X {...ic}/></IconButton></header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
        <section className="rounded-card bg-accent-soft p-4"><h3 className="mb-3 text-sm font-semibold">평가 과제</h3><dl className="space-y-3">{text('목표',task.objective)}{text('성과',task.achievement)}</dl></section>
        {people.length>0&&<section><h3 className="mb-2 text-sm font-semibold">기여도</h3><div className="flex flex-wrap gap-1.5">{people.map(({member,percent})=><span key={member.id} className={`rounded-full px-2.5 py-1 text-xs ${member.active?'bg-accent-soft text-label':'bg-black/[0.06] text-label-2'}`}>{member.name} {percent}%{member.active?'':' · 비활성'}</span>)}</div></section>}
        <section className="space-y-3"><h3 className="text-sm font-semibold">연결된 세부 과제</h3>{linked.length===0&&<p className="rounded-card border border-separator p-4 text-sm text-label-2">연결된 과제관리 내역이 없습니다.</p>}
          {linked.map(item=>{
            const group=state.workBoard.groups.find(g=>g.id===item.groupId)
            const known=new Set([COL_NAME,COL_ASSIGNEES,COL_EVAL_GROUP,'objective','achievement','statusRaw'])
            const fields=state.workBoard.columns.filter(col=>!known.has(col.id)).map(col=>({label:col.label,value:getCellText(item,col.id,state.members)})).filter(f=>f.value.trim())
            const assignees=getCellText(item,COL_ASSIGNEES,state.members)
            return <article key={item.id} className="rounded-card border border-separator p-4"><p className="mb-1 break-words text-xs text-label-2">{[group?.h,group?.l1,group?.name].filter(Boolean).join(' › ')}</p><h4 className="mb-3 break-words text-sm font-semibold">{item.name}</h4><dl className="space-y-3">{assignees&&text('담당자',assignees)}{fields.map(f=>text(f.label,f.value))}{item.fields.objective&&text('목표',item.fields.objective)}{item.fields.achievement&&text('성과',item.fields.achievement)}</dl></article>
          })}
          {(task.workItemIds?.length??0)>linked.length&&<p className="text-xs text-label-2">일부 연결 과제를 현재 과제관리에서 찾을 수 없습니다.</p>}
        </section>
      </div>
    </div>
  </div>,document.body)
}
