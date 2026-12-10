import { useState } from 'react'
import { useAppState } from '../state/AppContext'

export default function LeaderContributionControl() {
  const {state,dispatch}=useAppState()
  const members=state.members.filter(m=>m.active)
  const [picked,setPicked]=useState('')
  const memberId=picked||members.find(m=>/팀장/.test(m.role))?.id||''
  const [percent,setPercent]=useState('5')
  const [message,setMessage]=useState('')
  const value=Number(percent)
  const count=state.tasks.filter(t=>state.contributions.some(c=>c.taskId===t.id&&c.memberId!==memberId&&c.contributionPercent>0&&members.some(m=>m.id===c.memberId))).length
  return <section className="rounded-card border border-separator bg-white p-3" aria-label="팀장 기여도 일괄 적용">
    <h3 className="mb-2 text-sm font-medium">모든 과제에 팀장 기여도 적용</h3>
    <div className="flex items-center gap-2">
      <select aria-label="기여도를 적용할 팀장" value={memberId} onChange={e=>{setPicked(e.target.value);setMessage('')}} className="h-8 min-w-0 flex-1 rounded-control border border-separator px-2 text-xs"><option value="">팀장 선택</option>{members.map(m=><option key={m.id} value={m.id}>{m.name}{m.role?` · ${m.role}`:''}</option>)}</select>
      <input aria-label="팀장 일괄 기여도" type="number" min={0} max={100} step={1} value={percent} onChange={e=>{setPercent(e.target.value);setMessage('')}} className="h-8 w-14 rounded-control border border-separator px-2 text-xs"/><span className="text-xs">%</span>
    </div>
    <p className="my-2 text-xs leading-relaxed text-label-2">나머지 참여자의 비율을 유지하며 합계를 100%로 조정합니다. 참여자가 없는 과제는 제외하며, 적용 후 개별 수정할 수 있습니다.</p>
    <button type="button" disabled={!memberId||percent.trim()===''||!Number.isFinite(value)||value<0||value>100||count===0} onClick={()=>{dispatch({type:'APPLY_LEADER_CONTRIBUTION',payload:{memberId,percent:value}});setMessage(`${count}개 과제에 ${value}%를 적용했습니다.`)}} className="h-8 rounded-control bg-accent px-3 text-xs font-medium text-white disabled:opacity-40">{count}개 과제에 적용</button>
    {message&&<p role="status" className="mt-2 text-xs text-accent">{message}</p>}
  </section>
}
