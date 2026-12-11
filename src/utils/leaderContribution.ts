import type { AccessUser } from './accessSheet'
import { sameTeam } from './memberTeam'
import type { TeamMember } from '../types'
import type { AppState, Contribution } from '../types'

export function registeredTeamLeader(members: TeamMember[], teamName: string, users: AccessUser[] = []): TeamMember | null {
  const registered = members.filter(m => !teamName || !m.team || sameTeam(m.team, teamName))
  const explicit = registered.filter(m => /팀장|^leader$/i.test(m.role.replace(/\s/g,'')))
  if (explicit.length === 1) return explicit[0]
  const roster = users.filter(u => u.role !== 'member' && !!teamName && sameTeam(u.team, teamName))
  const matched = registered.filter(m => roster.some(u => m.email ? m.email.trim().toLowerCase() === u.email.trim().toLowerCase() : m.name.trim() === u.name.trim()))
  return matched.length === 1 ? matched[0] : null
}

export function applyLeaderContribution(state: AppState, memberId: string, percent: number, taskIds?: string[]): AppState {
  if (!Number.isFinite(percent) || percent < 0 || percent > 100 || !state.members.some(m => m.id === memberId)) return state
  percent = Math.round(percent*100)/100
  const active = new Set(state.members.filter(m => m.active || m.includeContributionWhenInactive).map(m => m.id))
  let contributions = state.contributions
  const tasks = state.tasks.map(task => {
    if (taskIds && !taskIds.includes(task.id)) return task
    const rows = contributions.filter(c => c.taskId === task.id)
    let others = rows.filter(c => c.memberId !== memberId && active.has(c.memberId) && c.contributionPercent > 0)
    if (!others.length && (rows.find(c=>c.memberId===memberId)?.contributionPercent??0)>=100) {
      others=Object.entries(task.leaderContributionRatios??{}).filter(([id,n])=>id!==memberId&&active.has(id)&&n>0).map(([id,n])=>({taskId:task.id,memberId:id,contributionPercent:n,personalPerformanceGrade:null}))
    }
    if (!others.length) return task
    const total = others.reduce((n,c) => n+c.contributionPercent,0)
    const target = Math.round((100-percent)*100)
    const shares = others.map(c => ({id:c.memberId, raw:target*c.contributionPercent/total, cents:Math.floor(target*c.contributionPercent/total)}))
    let remaining = target-shares.reduce((n,c)=>n+c.cents,0)
    for (const share of [...shares].sort((a,b)=>(b.raw-b.cents)-(a.raw-a.cents))) { if (remaining-- <= 0) break; share.cents++ }
    const amounts = new Map(shares.map(s=>[s.id,s.cents/100]))
    amounts.set(memberId,percent)
    const next: Contribution[] = rows.map(c=>!active.has(c.memberId)&&c.memberId!==memberId?c:({...c,contributionPercent:amounts.get(c.memberId)??0,isAutoDistributed:false}))
    if (!next.some(c=>c.memberId===memberId)) next.push({taskId:task.id,memberId,contributionPercent:percent,personalPerformanceGrade:null,isAutoDistributed:false})
    contributions = [...contributions.filter(c=>c.taskId!==task.id),...next]
    return {...task,contributionLeaderId:percent>0?memberId:undefined,leaderContributionRatios:Object.fromEntries(others.map(c=>[c.memberId,c.contributionPercent]))}
  })
  return {...state,tasks,contributions}
}
