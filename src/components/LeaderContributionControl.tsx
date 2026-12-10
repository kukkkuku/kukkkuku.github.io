import { useState } from 'react'
import { useAppState } from '../state/AppContext'
import { useWorkspaces } from '../state/WorkspaceContext'
import { useAccessData } from '../hooks/useAccessData'
import { registeredTeamLeader } from '../utils/leaderContribution'

export default function LeaderContributionControl() {
  const {state,dispatch}=useAppState()
  const members=state.members.filter(m=>m.active)
  const {currentWorkspace}=useWorkspaces()
  const {data:access}=useAccessData()
  const leader=registeredTeamLeader(state.members,currentWorkspace?.teamName??'',access?.users)
  const memberId=leader?.id??''
  const [percent,setPercent]=useState('5')
  const [message,setMessage]=useState('')
  const value=Number(percent)
  const count=state.tasks.filter(t=>state.contributions.some(c=>c.taskId===t.id&&c.memberId!==memberId&&c.contributionPercent>0&&members.some(m=>m.id===c.memberId))).length
  return <section className="rounded-card border border-separator bg-white p-3" aria-label="팀장 기여도 일괄 적용">
    <h3 className="mb-2 text-sm font-medium">모든 과제에 팀장 기여도 적용</h3>
    <div className="flex items-center gap-2">
      <span aria-label="등록된 팀장" className="min-w-0 flex-1 truncate text-sm font-medium">{leader ? `${leader.name} · 팀장${leader.active ? '' : ' (비활성)'}` : '등록된 팀장을 확인할 수 없습니다'}</span>
      <input aria-label="팀장 일괄 기여도" type="number" min={0} max={100} step={1} value={percent} onChange={e=>{setPercent(e.target.value);setMessage('')}} className="h-8 w-14 rounded-control border border-separator px-2 text-xs"/><span className="text-xs">%</span>
    </div>
    <p className="my-2 text-xs leading-relaxed text-label-2">비활성 팀장도 적용할 수 있습니다. 나머지 참여자의 비율을 유지하며 합계를 100%로 조정합니다. 참여자가 없는 과제는 제외하며, 적용 후 개별 수정할 수 있습니다.</p>
    <button type="button" disabled={!memberId||percent.trim()===''||!Number.isFinite(value)||value<0||value>100||count===0} onClick={()=>{dispatch({type:'APPLY_LEADER_CONTRIBUTION',payload:{memberId,percent:value}});setMessage(`${count}개 과제에 ${value}%를 적용했습니다.`)}} className="h-8 rounded-control bg-accent px-3 text-xs font-medium text-white disabled:opacity-40">{count}개 과제에 적용</button>
    {!leader&&<p role="status" className="mt-2 text-xs text-label-2">팀원관리의 팀장 정보와 권한시트의 팀을 확인해 주세요.</p>}
    {message&&<p role="status" className="mt-2 text-xs text-accent">{message}</p>}
  </section>
}
