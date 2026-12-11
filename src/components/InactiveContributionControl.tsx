import { useAppState } from '../state/AppContext'
import { useWorkspaces } from '../state/WorkspaceContext'
import { useAccessData } from '../hooks/useAccessData'
import { registeredTeamLeader } from '../utils/leaderContribution'

export default function InactiveContributionControl() {
  const {state,dispatch}=useAppState()
  const {currentWorkspace}=useWorkspaces()
  const {data:access}=useAccessData()
  const leader=registeredTeamLeader(state.members,currentWorkspace?.teamName??'',access?.users)
  const inactive=state.members.filter(m=>!m.active&&m.id!==leader?.id&&!state.tasks.some(t=>t.contributionLeaderId===m.id))
  if(!inactive.length)return null
  return <section className="rounded-card border border-separator bg-white p-3" aria-label="비활성 팀원 기여도 설정">
    <h3 className="text-sm font-medium">비활성 팀원 기여도</h3>
    <p className="my-2 text-xs leading-relaxed text-label-2">휴직 등으로 비활성인 팀원도 선택하면 회색 칸에서 기여도를 입력하고 합계에 포함합니다. 비활성 상태와 평가 순위 제외는 유지됩니다.</p>
    <div className="space-y-2">{inactive.map(member=><label key={member.id} className="flex cursor-pointer items-center gap-2 text-xs"><input type="checkbox" checked={member.includeContributionWhenInactive===true} onChange={e=>dispatch({type:'UPDATE_MEMBER',payload:{...member,includeContributionWhenInactive:e.target.checked}})} className="accent-accent"/><span className="flex-1">{member.name}</span><span className="text-label-2">기여도 포함</span></label>)}</div>
  </section>
}
