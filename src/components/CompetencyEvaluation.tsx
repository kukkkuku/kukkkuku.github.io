import { appraisalCalendar } from '../utils/appraisalSeparation'
import { useAppState } from '../state/AppContext'
import { useTeamProfile } from '../state/TeamContext'
import { useWorkspaces } from '../state/WorkspaceContext'
import type { EvaluationGrade, HRAppraisalRecord } from '../types'
import { calcMemberResults } from '../utils/calculations'
import { peerInputsOf } from '../utils/peerScores'
import Select from './ui/Select'

// 면담의 인사평가 이력과 같은 저장소를 사용한다. 과제 점수에 역량을 이중 합산하지 않는다.
export default function CompetencyEvaluation() {
  const { state } = useAppState()
  const { profile, upsertAppraisal, deleteAppraisal, upsertSimulationAppraisal, deleteSimulationAppraisal } = useTeamProfile()
  const { currentWorkspace } = useWorkspaces()
  const year = currentWorkspace?.evaluationYear
  const half = currentWorkspace?.evaluationPeriodCode === 'H1' ? 'firstHalfGrade' : currentWorkspace?.evaluationPeriodCode === 'H2' ? 'secondHalfGrade' : null
  const results = calcMemberResults(state.members, state.tasks, state.contributions, state.criteria, peerInputsOf(state))
  if (!year) return null
  const future=year>appraisalCalendar().year
  function record(memberId: string): HRAppraisalRecord {
    return (future?(profile.simulationAppraisals ?? []):profile.hrAppraisals).find(r => r.memberId === memberId && r.year === year) ?? { id: crypto.randomUUID(), memberId, year: year!, firstHalfGrade: '', secondHalfGrade: '', competencyGrade: '' }
  }
  function setCompetency(memberId: string, grade: EvaluationGrade | '') {
    const next = { ...record(memberId), competencyGrade: grade }
    if (!next.firstHalfGrade && !next.secondHalfGrade && !next.competencyGrade && !Object.values(next.achievementOverrides ?? {}).some(Boolean)) future?deleteSimulationAppraisal(next.id):deleteAppraisal(next.id)
    else if(future)upsertSimulationAppraisal(next)
    else upsertAppraisal(next)
  }
  return <section className="mt-4 rounded-card border border-separator p-4" aria-label="역량평가">
    <h2 className="font-semibold">{year}년 역량평가 · {future?'시뮬레이션 가정':'면담·성장 연계'}</h2>
    <p className="mt-1 text-xs text-label-2">역량 등급은 선택 즉시 저장되며 면담·성장 시뮬레이션에 반영됩니다. 승진 기준의 등급 점수 ×2를 사용합니다. 업적은 해당 반기 시뮬레이션에 반영되며 시뮬레이션에서 수정할 수 있습니다.</p>
    {future&&<p className="mt-2 text-xs text-warning">미래 연도 입력은 가정값으로만 저장하며 실제 평가 이력에 넣지 않습니다.</p>}
    {!half && <p className="mt-2 text-xs text-label-2">업적 반영은 상·하반기 평가에서 지원합니다. 역량은 연도별로 공통 사용합니다.</p>}
    <table className="mt-3 w-full text-sm"><thead><tr className="border-b border-separator text-left text-label-2"><th className="py-2">팀원</th><th>현재 업적</th><th>역량 등급</th><th>역량 환산</th><th>시뮬레이션 업적</th></tr></thead><tbody>
      {results.map(row => {
        const r = record(row.member.id)
        return <tr key={row.member.id} className="border-b border-separator"><td className="py-2">{row.member.name}</td><td>{row.cumulativeScore.toFixed(1)}점 · {row.grade ?? '미산정'}</td><td><Select aria-label={`${row.member.name} 역량 등급`} value={r.competencyGrade} onChange={e => setCompetency(row.member.id, e.target.value as EvaluationGrade | '')}><option value="">미입력</option>{(['S','A','B','C','D'] as const).map(g => <option key={g}>{g}</option>)}</Select></td><td>{r.competencyGrade ? `${((profile.gradeScores[r.competencyGrade] ?? 0) * 2).toFixed(1)}점` : '-'}</td><td>{half ? (r[half] || '-') : '-'}</td></tr>
      })}
    </tbody></table>
  </section>
}
