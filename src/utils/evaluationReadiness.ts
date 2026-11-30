import type { AppState } from '../types'
import { getContributionPercent, getTaskContributionSum, isContributionSumValid } from './calculations'

// 점수를 바꾸지 않고 검토·확정에 필요한 최소 입력만 검사한다.
// 목표/성과 서술과 점수 미반영 피어리뷰는 필수로 강제하지 않는다.
export function evaluationReadiness(state: Pick<AppState, 'tasks' | 'members' | 'contributions' | 'criteria'>): string[] {
  const { tasks, members, contributions, criteria } = state
  const active = members.filter((m) => m.active)
  const issues: string[] = []
  if (!active.length) issues.push('활성 평가 대상이 없습니다.')
  if (!tasks.length) issues.push('평가 과제가 없습니다.')
  const activeIds = new Set(active.map((m) => m.id))
  for (const task of tasks) {
    if (!task.performanceGrade) issues.push(`「${task.name}」 성과등급을 입력하세요.`)
    const rows = contributions.filter((c) => c.taskId === task.id && activeIds.has(c.memberId))
    if (rows.some((c) => !Number.isFinite(c.contributionPercent) || c.contributionPercent < 0 || c.contributionPercent > 100))
      issues.push(`「${task.name}」 기여도는 0~100% 범위여야 합니다.`)
    const sum = getTaskContributionSum(contributions, task.id, activeIds)
    if (!Number.isFinite(sum) || !isContributionSumValid(sum)) issues.push(`「${task.name}」 기여도 합계를 100%로 맞추세요.`)
    if (criteria.personalGradeWeight > 0) {
      for (const member of active) {
        if (getContributionPercent(contributions, task.id, member.id) <= 0) continue
        if (!rows.find((c) => c.memberId === member.id)?.personalPerformanceGrade)
          issues.push(`「${task.name}」 ${member.name}님의 개인수행등급을 입력하세요.`)
      }
    }
  }
  return issues
}
