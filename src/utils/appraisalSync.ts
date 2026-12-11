import { isFutureAppraisalField } from './appraisalSeparation'
import type { AppState, HRAppraisalRecord, WorkspaceMeta } from '../types'
import { calcMemberResults } from './calculations'
import { peerInputsOf } from './peerScores'

// 공식 이력의 다른 반기·연도·역량은 보존하고 현재 평가의 업적만 연결한다.
export function syncEvaluationAppraisals(records: HRAppraisalRecord[], state: AppState, workspace: WorkspaceMeta): HRAppraisalRecord[] {
  const key = workspace.evaluationPeriodCode === 'H1' ? 'firstHalfGrade' : workspace.evaluationPeriodCode === 'H2' ? 'secondHalfGrade' : null
  if (!key || workspace.evaluationCycle !== 'half' || isFutureAppraisalField(workspace.evaluationYear,key)) return records
  const results = calcMemberResults(state.members, state.tasks, state.contributions, state.criteria, peerInputsOf(state))
  const grades = new Map(results.map(r => [r.member.id, r.grade]))
  let changed = false
  const next = records.map(record => {
    if (record.year !== workspace.evaluationYear || record.achievementOverrides?.[key]) return record
    const grade = grades.get(record.memberId)
    const owned = record.achievementSources?.[key] === workspace.id
    if (!grade && !owned) return record
    const value = grade ?? ''
    if (record[key] === value && owned) return record
    changed = true
    return { ...record, [key]: value, achievementSources: { ...record.achievementSources, [key]: workspace.id } }
  })
  for (const row of results) {
    if (!row.grade || next.some(r => r.memberId === row.member.id && r.year === workspace.evaluationYear)) continue
    changed = true
    next.push({ id: crypto.randomUUID(), memberId: row.member.id, year: workspace.evaluationYear, firstHalfGrade: '', secondHalfGrade: '', competencyGrade: '', [key]: row.grade, achievementSources: { [key]: workspace.id } })
  }
  return changed ? next : records
}
