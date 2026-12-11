import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Pencil, X } from 'lucide-react'
import { contributionMembersForTask } from '../utils/calculations'
import { useAppState } from '../state/AppContext'
import { getCellText, COL_NAME, COL_ASSIGNEES, COL_EVAL_GROUP } from '../utils/workBoard'
import IconButton from './IconButton'
import { ic } from './ui/icon'

export default function TaskDetailDrawer({taskId,onClose}:{taskId:string;onClose:()=>void}) {
  const {state,dispatch}=useAppState()
  const task=state.tasks.find(t=>t.id===taskId)
  const [editing,setEditing]=useState(false)
  const [objective,setObjective]=useState('')
  const [achievement,setAchievement]=useState('')
  const [message,setMessage]=useState('')
  const close=useRef(onClose)
  function saveGoals(){
    dispatch({type:'UPDATE_TASK_GOALS',payload:{taskId,objective,achievement}})
    setEditing(false)
    setMessage('저장됨 · 과제관리 반영')
  }
  close.current=()=>{
    if(editing)dispatch({type:'UPDATE_TASK_GOALS',payload:{taskId,objective,achievement}})
    onClose()
  }

  const dialog=useRef<HTMLDivElement>(null)
  const titleId=useId()
  useEffect(()=>{
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null
    const overflow=document.body.style.overflow
    document.body.style.overflow='hidden'
    dialog.current?.focus({preventScroll:true})
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();close.current()}
      if(e.key==='Tab'){
        const nodes=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),a[href],summary,[tabindex="0"]')??[]).filter(node=>node.getClientRects().length>0)
        if(!nodes?.length){e.preventDefault();return}
        const first=nodes[0],last=nodes[nodes.length-1]
        if(e.shiftKey&&(document.activeElement===first||document.activeElement===dialog.current||!dialog.current?.contains(document.activeElement))){e.preventDefault();last.focus()}
        else if(!e.shiftKey&&(document.activeElement===last||document.activeElement===dialog.current||!dialog.current?.contains(document.activeElement))){e.preventDefault();first.focus()}
      }
    }
    document.addEventListener('keydown',key)
    return()=>{document.body.style.overflow=overflow;document.removeEventListener('keydown',key);previous?.focus({preventScroll:true})}
  },[onClose])
  if(!task)return null
  const linked=(task.workItemIds??[]).flatMap(id=>{const item=state.workBoard.items.find(i=>i.id===id);return item?[item]:[]})
  const people=state.contributions.filter(c=>c.taskId===task.id&&c.contributionPercent>0&&contributionMembersForTask(task,state.members).some(m=>m.id===c.memberId)).flatMap(c=>{const member=state.members.find(m=>m.id===c.memberId);return member?[{member,percent:c.contributionPercent}]:[]})
  const text=(label:string,value:string,wide=false)=>{
    const content=value.trim()||'미입력'
    const long=content.length>160||content.split('\n').length>3
    return <div key={label} className={`flex min-w-0 items-start gap-2 ${wide||long?'col-span-2':''}`}><dt className="w-12 shrink-0 pt-0.5 text-xs leading-5 text-label-2">{label}</dt><dd className="min-w-0 flex-1 break-words text-sm leading-5 text-label">{long?<details className="group"><summary className="cursor-pointer list-none rounded-control focus-visible:outline-accent"><span className="line-clamp-2 whitespace-pre-wrap group-open:hidden">{content}</span><span className="text-xs text-accent"><span className="group-open:hidden">펼치기</span><span className="hidden group-open:inline">접기</span></span></summary><p className="mt-1 whitespace-pre-wrap">{content}</p></details>:<span className="whitespace-pre-wrap">{content}</span>}</dd></div>
  }

  return createPortal(<div className="fixed inset-0 z-50 flex justify-end bg-black/25" onMouseDown={e=>{if(e.target===e.currentTarget)close.current()}}>
    <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="relative flex h-full w-full flex-col bg-white shadow-dialog outline-none sm:w-[420px] sm:rounded-l-[12px] md:w-[460px]">
      <header className="flex shrink-0 items-start gap-3 border-b border-separator px-5 py-4"><div className="min-w-0 flex-1"><h2 id={titleId} className="break-words text-base font-semibold">{task.name}</h2><p className="mt-1 text-xs text-label-2">{task.importance} · 성과 {task.performanceGrade??'미입력'}{linked.length>0?` · 세부 과제 ${linked.length}건`:''}</p></div><IconButton onClick={()=>close.current()} aria-label="과제 상세 닫기" className="shrink-0"><X {...ic}/></IconButton></header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3">
        <section className="rounded-card bg-accent-soft p-3" aria-label="평가 과제 목표·성과">
          <div className="mb-2 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">평가 과제</h3>{!editing&&<button type="button" aria-label="목표·성과 수정" onClick={()=>{setObjective(task.objective);setAchievement(task.achievement);setMessage('');setEditing(true)}} className="flex items-center gap-1 rounded-control px-2 py-1 text-xs text-accent hover:bg-black/[0.04]"><Pencil size={12}/>수정</button>}</div>
          {editing?<div className="space-y-3">
            <label className="block text-xs text-label-2">목표<textarea autoFocus rows={2} value={objective} onChange={e=>setObjective(e.target.value)} className="mt-1 block w-full resize-y rounded-control border border-separator bg-white px-2.5 py-2 text-sm leading-relaxed text-label outline-none focus:border-accent"/></label>
            <label className="block text-xs text-label-2">성과<textarea rows={2} value={achievement} onChange={e=>setAchievement(e.target.value)} className="mt-1 block w-full resize-y rounded-control border border-separator bg-white px-2.5 py-2 text-sm leading-relaxed text-label outline-none focus:border-accent"/></label>
            <p className="text-xs leading-relaxed text-label-2">저장하거나 창을 닫으면 과제관리에도 반영됩니다.</p>
            <div className="flex justify-end gap-2"><button type="button" onClick={()=>{setEditing(false);setMessage('')}} className="rounded-control border border-separator bg-white px-3 py-1.5 text-xs">취소</button><button type="button" onClick={saveGoals} className="rounded-control bg-accent px-3 py-1.5 text-xs font-medium text-white">저장</button></div>
          </div>:<dl className="space-y-1.5">{text('목표',task.objective)}{text('성과',task.achievement)}</dl>}
          {message&&<p role="status" className="mt-3 text-xs text-accent">{message}</p>}
        </section>
        {people.length>0&&<section><h3 className="mb-2 text-sm font-semibold">기여도</h3><div className="flex flex-wrap gap-1.5">{people.map(({member,percent})=><span key={member.id} className={`rounded-full px-2.5 py-1 text-xs ${member.active?'bg-accent-soft text-label':'bg-black/[0.06] text-label-2'}`}>{member.name} {percent}%{member.active?'':' · 비활성'}</span>)}</div></section>}
        <section className="space-y-2"><h3 className="text-sm font-semibold">연결된 세부 과제</h3>{linked.length===0&&<p className="rounded-card border border-separator p-4 text-sm text-label-2">연결된 과제관리 내역이 없습니다.</p>}
          {linked.map(item=>{
            const group=state.workBoard.groups.find(g=>g.id===item.groupId)
            const known=new Set([COL_NAME,COL_ASSIGNEES,COL_EVAL_GROUP,'objective','achievement','statusRaw'])
            const fields=state.workBoard.columns.filter(col=>!known.has(col.id)).map(col=>({label:col.label,value:getCellText(item,col.id,state.members),wide:col.type==='memo'||col.type==='link'})).filter(f=>f.value.trim())
            const assignees=getCellText(item,COL_ASSIGNEES,state.members)
            return <article key={item.id} aria-label={item.name} className="rounded-card border border-separator p-3"><p className="mb-1 truncate text-[11px] text-label-2" title={[group?.h,group?.l1,group?.name].filter(Boolean).join(' › ')}>{[group?.h,group?.l1,group?.name].filter(Boolean).join(' › ')}</p><h4 className="mb-2 break-words text-sm font-semibold">{item.name}</h4><dl className="grid grid-cols-2 gap-x-4 gap-y-1.5">{assignees&&text('담당자',assignees,true)}{fields.map(f=>text(f.label,f.value,f.wide||f.value.length>60||f.value.includes('\n')))}{item.fields.objective&&text('목표',item.fields.objective,true)}{item.fields.achievement&&text('성과',item.fields.achievement,true)}</dl></article>
          })}
          {(task.workItemIds?.length??0)>linked.length&&<p className="text-xs text-label-2">일부 연결 과제를 현재 과제관리에서 찾을 수 없습니다.</p>}
        </section>
      </div>
    </div>
  </div>,document.body)
}
