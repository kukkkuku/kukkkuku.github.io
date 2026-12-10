import type { AppState, Contribution } from '../types'

export function applyLeaderContribution(state: AppState, memberId: string, percent: number): AppState {
  if (!Number.isFinite(percent) || percent < 0 || percent > 100 || !state.members.some(m => m.id === memberId && m.active)) return state
  percent = Math.round(percent*100)/100
  const active = new Set(state.members.filter(m => m.active).map(m => m.id))
  let contributions = state.contributions
  const tasks = state.tasks.map(task => {
    const rows = contributions.filter(c => c.taskId === task.id)
    const others = rows.filter(c => c.memberId !== memberId && active.has(c.memberId) && c.contributionPercent > 0)
    if (!others.length) return task
    const total = others.reduce((n,c) => n+c.contributionPercent,0)
    const target = Math.round((100-percent)*100)
    const shares = others.map(c => ({id:c.memberId, raw:target*c.contributionPercent/total, cents:Math.floor(target*c.contributionPercent/total)}))
    let remaining = target-shares.reduce((n,c)=>n+c.cents,0)
    for (const share of [...shares].sort((a,b)=>(b.raw-b.cents)-(a.raw-a.cents))) { if (remaining-- <= 0) break; share.cents++ }
    const amounts = new Map(shares.map(s=>[s.id,s.cents/100]))
    amounts.set(memberId,percent)
    const next: Contribution[] = rows.map(c=>({...c,contributionPercent:amounts.get(c.memberId)??0,isAutoDistributed:false}))
    if (!next.some(c=>c.memberId===memberId)) next.push({taskId:task.id,memberId,contributionPercent:percent,personalPerformanceGrade:null,isAutoDistributed:false})
    contributions = [...contributions.filter(c=>c.taskId!==task.id),...next]
    return {...task,contributionLeaderId:percent>0?memberId:undefined}
  })
  return {...state,tasks,contributions}
}
