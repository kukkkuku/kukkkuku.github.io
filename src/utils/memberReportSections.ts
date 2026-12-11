import { appraisalCalendar, simulationAppraisalView } from './appraisalSeparation'
import type { AppState, Criteria, Contribution, Task, TeamMember, TeamProfile } from '../types'
import type { ReportSection } from './pdfReport'
import { calcMemberResults, calcPersonalGradeFactor, calcTaskScore, contributionMembersForTask, explainMemberScore, getEffectiveContributionPercent, IMPORTANCE_SCORE, PERFORMANCE_SCORE, blendByWeight, WORKLOAD_FACTOR } from './calculations'
import type { PeerInput } from './calculations'
import { summarizeRanks } from './rankReview'
import { activeRankReviews } from './activeRankReviews'
import { auxScoreSum, calcPromotionReadiness, calcProjectedPromotionScore, findPromotionCriteria, resolveReviewYear, reviewKindOf } from './promotion'
import { calcYearsSince } from './tenure'

export type ReportPeerDetails = Pick<AppState, 'peerReviews' | 'rankReviews' | 'taskPeerReviews'>
export interface ReportGrowthContext { profile: TeamProfile; evaluationYear: number }

export function resultSummarySection(members: TeamMember[], tasks: Task[], contributions: Contribution[], criteria: Criteria, peers: PeerInput[], memberId?: string): ReportSection {
  const all = calcMemberResults(members, tasks, contributions, criteria, peers)
  const rows = memberId ? all.filter(r => r.member.id === memberId) : all
  return {
    title: '평가 결과', columns: ['순위', '팀원', '종합점수', '등급'], highlightRows: rows.map((_,i) => i),
    rowDetails: rows.map(r => explainMemberScore(r.member, tasks, contributions, criteria, peers)),
    rows: rows.map(r => [r.cumulativeScore > 0 ? `${1 + all.filter(x => x.cumulativeScore > r.cumulativeScore).length}` : '-', [r.member.name, r.member.level, r.member.role].filter(Boolean).join(' · '), `${r.cumulativeScore.toFixed(1)}점`, r.grade ?? '미산정']),
    emptyLabel: '평가 결과가 없습니다.',
  }
}

export function groupedTaskSections(tasks: Task[], members: TeamMember[], contributions: Contribution[], criteria: Criteria, _scores: Map<string,number>, _details?: ReportPeerDetails, memberId?: string): ReportSection[] {
  const grouped = tasks.filter(t => !memberId || contributions.some(c => c.taskId === t.id && c.memberId === memberId && c.contributionPercent > 0)).flatMap((task, i) => {
    const score = calcTaskScore(task, criteria)
    const perf = task.performanceGrade ? blendByWeight(100, PERFORMANCE_SCORE[task.performanceGrade], criteria.performanceGradeWeight) : null
    const base = blendByWeight(100, IMPORTANCE_SCORE[task.importance], criteria.taskGradeWeight)
    const workload = blendByWeight(1, WORKLOAD_FACTOR[task.workload], criteria.workloadWeight)
    const eligible = new Set(contributionMembersForTask(task, members).map(m => m.id))
    const people = contributions.filter(c => c.taskId === task.id && c.contributionPercent > 0 && eligible.has(c.memberId) && (!memberId || c.memberId === memberId))
    const personal = criteria.personalGradeWeight > 0 && people.some(c => c.personalPerformanceGrade)
    const rows: ReportSection['rows'] = [['과제 평가', perf === null ? `과제등급 ${task.importance}` : `과제등급 ${task.importance} ${base.toFixed(1)}점 × 성과등급 ${task.performanceGrade} ${perf.toFixed(1)}%${workload !== 1 ? ` × 업무량 ${workload.toFixed(2)}` : ''} = ${score.toFixed(1)}점`]]
    if (task.objective.trim()) rows.push(['목표', task.objective])
    if (task.achievement.trim()) rows.push(['성과', task.achievement])
    const sections: ReportSection[] = [{ title: `${i + 1}. ${task.name}`, badge: perf === null ? undefined : `획득 ${score.toFixed(1)}점`, layout: 'description', columns: [], rows, keepHeadingWithRows: true }]
    if (people.length) sections.push({ title: '참여자 기여도', columns: ['팀원', '기여도', ...(personal ? ['개인수행등급'] : []), '배분점수'], rows: people.map(c => {
      const m = members.find(m => m.id === c.memberId)!
      const pct = getEffectiveContributionPercent(contributions, task.id, m.id, criteria.contributionWeight)
      return [m.active ? m.name : `${m.name} (비활성)`, {text: `${c.contributionPercent}%`, percent: c.contributionPercent, muted: !m.active || /팀장|^leader$/i.test(m.role.replace(/\s/g,''))}, ...(personal ? [c.personalPerformanceGrade ?? '미입력'] : []), `${(score * pct / 100 * calcPersonalGradeFactor(c,criteria)).toFixed(1)}점`]
    }) })
    return sections.map(s => ({ ...s, groupId: task.id }))
  })
  return grouped.length ? [{title:'과제별 성과',columns:[],rows:[],layout:'heading'}, ...grouped] : []
}

export function reviewSections(details: ReportPeerDetails | undefined, members: TeamMember[], tasks: Task[], memberId?: string): ReportSection[] {
  if (!details) return []
  const name = (id: string) => members.find(m => m.id === id)?.name ?? '삭제된 팀원'
  const summary = summarizeRanks(details.rankReviews, 'simple', {members,tasks}).filter(r => r.avgRank !== null)
  const simple = activeRankReviews(details.rankReviews, members).filter(r => r.mode === 'simple')
  const sections: ReportSection[] = []
  for (const m of members.filter(m => !memberId || m.id === memberId)) {
    const received: {key:string;author:string;value:string;reason:string;task?:string}[] = []
    for (const r of simple.filter(r => r.targetMemberId === m.id && r.reviewerMemberId !== m.id)) received.push({key:r.reviewerMemberId,author:name(r.reviewerMemberId),value:`${r.rank}위 / ${r.groupSize}명`,reason:r.reason})
    for (const r of details.rankReviews.filter(r => r.mode === 'task' && r.targetMemberId === m.id && r.reviewerMemberId !== m.id)) received.push({key:r.reviewerMemberId,author:name(r.reviewerMemberId),value:`${r.rank}위 / ${r.groupSize}명`,reason:r.reason,task:tasks.find(t=>t.id===r.taskId)?.name ?? '지난 과제'})
    for (const r of details.taskPeerReviews.filter(r => r.targetMemberId === m.id && r.reviewerMemberId !== m.id)) received.push({key:r.reviewerMemberId,author:name(r.reviewerMemberId),value:r.method === 'rank' ? `${r.value}위 / ${r.groupSize}명` : `기여도 ${r.value}% · 참고용`,reason:r.reason,task:tasks.find(t=>t.id===r.taskId)?.name ?? '지난 과제'})
    for (const r of details.peerReviews.filter(r => r.targetMemberId === m.id && r.reviewerMemberId !== m.id && (r.reviewerMemberId || r.reviewerName !== m.name))) received.push({key:r.reviewerMemberId ?? r.reviewerName.trim(),author:r.reviewerName || (r.reviewerMemberId ? name(r.reviewerMemberId) : '작성자 미등록'),value:`등급 ${r.grade}`,reason:r.comment ?? '',task:r.taskId ? tasks.find(t=>t.id===r.taskId)?.name ?? '지난 과제' : undefined})
    if (!received.length) continue
    const rat = summary.find(r => r.member.id === m.id)
    const rank = rat ? 1 + summary.filter(r => r.avgRank! < rat.avgRank!).length : null
    const authors = new Map(received.map(r => [r.key,r.author]))
    sections.push({title:m.name, countLabel:rank === null ? undefined : `종합순위 ${rank}위`, headerDetail:`평가 ${authors.size}명 · ${[...authors.values()].join(', ')}${rat ? ` · 평균 ${rat.avgRank!.toFixed(1)}위` : ''}`, layout:'opinions', columns:[], rows:received.map(r=>[r.reason.trim() || r.value, r.author]), keepHeadingWithRows:true})
  }
  return sections.length ? [{title:'피어리뷰',columns:[],rows:[],layout:'heading'}, ...sections] : []
}

export function growthSections(context: ReportGrowthContext | undefined, members: TeamMember[], tasks: Task[], contributions: Contribution[], criteria: Criteria, peers: PeerInput[], memberId?: string): ReportSection[] {
  if (!context) return []
  const {profile,evaluationYear} = context
  const results = calcMemberResults(members,tasks,contributions,criteria,peers)
  const sections: ReportSection[] = []
  for (const m of members.filter(m => m.active && (!memberId || m.id === memberId))) {
    const records = profile.hrAppraisals.filter(r => r.memberId === m.id).sort((a,b)=>a.year-b.year)
    const pc = findPromotionCriteria(m.level,profile.promotionCriteria)
    const assumptions=(profile.simulationAppraisals ?? []).filter(r=>r.memberId===m.id)
    if (!pc || ![...records,...assumptions].some(r=>r.firstHalfGrade || r.secondHalfGrade || r.competencyGrade)) continue
    const tenure = calcYearsSince(m.currentLevelSince)
    const reviewYear = Number(m.promotionReviewDate?.split('-')[0]) || resolveReviewYear(null,pc,tenure)
    const ready = calcPromotionReadiness(m.level,records,profile.promotionCriteria,profile.gradeScores,auxScoreSum(m.auxScores),tenure)!
    const projection=simulationAppraisalView(profile).filter(r=>r.memberId===m.id)
    const projected = calcProjectedPromotionScore(projection,profile.gradeScores,pc,reviewYear,auxScoreSum(m.auxScores),reviewKindOf(m.promotionReviewDate),records)
    const row = results.find(r=>r.member.id===m.id)
    const competency = records.find(r=>r.year===evaluationYear)?.competencyGrade
    const rows: ReportSection['rows'] = []
    if (row || competency) rows.push([evaluationYear>appraisalCalendar().year?'평가 가정':'현재 평가',[row ? `업적 ${row.cumulativeScore.toFixed(1)}점 · ${row.grade ?? '미산정'}` : '',competency ? `역량 ${competency}` : ''].filter(Boolean).join(' / ')])
    const hi = rows.length
    rows.push(['승진점수',`현재 ${ready.weightedScore.toFixed(1)} → 예상 ${projected.projectedTotal.toFixed(1)} / 기준 ${pc.requiredScore.toFixed(1)}점`])
    rows.push(['점수 기준',projected.projectedGap < 0 ? `${Math.abs(projected.projectedGap).toFixed(1)}점 부족 예상` : '기준 점수 충족 예상'])
    if(assumptions.length) rows.push(['가정 입력',assumptions.map(r=>`${r.year}년 업적(상) ${r.firstHalfGrade||'-'} · 업적(하) ${r.secondHalfGrade||'-'} · 역량 ${r.competencyGrade||'-'}`).join('\n')])
    rows.push(['추정 근거','면담·성장 화면과 같은 인사평가 이력·승진 기준 사용. 가정값은 예상 점수에만 적용하며, 연도 기록이 없는 해는 실제 이력의 평균으로 추정합니다.'])
    sections.push({title:m.name,headerDetail:`${m.level} → ${pc.toLevel} · ${m.promotionReviewDate ? '심사 예정 '+m.promotionReviewDate : '예상 심사 '+reviewYear+'년'}`,layout:'description',columns:[],rows,highlightRows:[hi],keepHeadingWithRows:true})
  }
  return sections.length ? [{title:'팀원별 성과·성장 시뮬레이션',columns:[],rows:[],layout:'heading'},...sections] : []
}
