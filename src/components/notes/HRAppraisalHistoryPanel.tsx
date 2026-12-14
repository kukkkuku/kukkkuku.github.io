import { appraisalCalendar, isFutureAppraisalField, simulationAppraisalView } from '../../utils/appraisalSeparation'
import { useState } from 'react'
import YearPicker from '../YearPicker'
import { v4 as uuidv4 } from 'uuid'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { EvaluationGrade, HRAppraisalRecord, TeamMember } from '../../types'
import { PERFORMANCE_GRADE_OPTIONS } from '../../types'
import { useAppState } from '../../state/AppContext'
import { useTeamProfile } from '../../state/TeamContext'
import { YEAR_WEIGHTS_BY_TENURE, findPromotionCriteria, resolveReviewYear, reviewKindOf, reviewWindow, trendArrow, yearScoreParts, yearGradeSum, gradeScore } from '../../utils/promotion'
import { calcYearsSince } from '../../utils/tenure'
import { icSm } from '../ui/icon'
import Select from '../ui/Select'

const GRADE_TEXT: Record<EvaluationGrade, string> = { S: 'text-accent', A: 'text-success', B: 'text-label', C: 'text-warning', D: 'text-danger' }

const GRADE_KEYS = [
  { key: 'firstHalfGrade', label: '업적(상)' },
  { key: 'secondHalfGrade', label: '업적(하)' },
  { key: 'competencyGrade', label: '역량' },
] as const
type GradeKey = (typeof GRADE_KEYS)[number]['key']

// 보조지표 -- 승진서열화점수에 그대로 합산되는 입력값(직책/상벌/체류/교육).
const AUX_KEYS = [
  { key: 'position', label: '직책' },
  { key: 'reward', label: '상벌' },
  { key: 'tenure', label: '체류' },
  { key: 'education', label: '교육' },
] as const
type AuxKey = (typeof AUX_KEYS)[number]['key']

// 실제 이력은 현재 연도까지, 가정은 별도 저장소에서 편집하고 예상 계산에만 사용한다.
export default function HRAppraisalHistoryPanel({ member }: { member: TeamMember }) {
  const { dispatch } = useAppState()
  const { profile, upsertAppraisal, deleteAppraisal, upsertSimulationAppraisal, deleteSimulationAppraisal } = useTeamProfile()
  const [view,setView]=useState<'actual'|'simulation'>('simulation')
  const currentYear=appraisalCalendar().year
  const assumptions=(profile.simulationAppraisals ?? []).filter(r=>r.memberId===member.id)
  const projection=simulationAppraisalView(profile).filter(r=>r.memberId===member.id)
  const records = profile.hrAppraisals.filter((r) => r.memberId === member.id).sort((a, b) => a.year - b.year)

  const criteria = findPromotionCriteria(member.level, profile.promotionCriteria)
  const levelTenureYears = calcYearsSince(member.currentLevelSince)
  const reviewYear = resolveReviewYear(member.promotionReviewDate, criteria, levelTenureYears)
  const kind = reviewKindOf(member.promotionReviewDate)
  const window = reviewWindow(reviewYear, kind)
  const recentYears = view==='simulation' ? window.map((w) => w.year) : Array.from({length:5},(_,i)=>currentYear-i)
  const halfOnlyYear = window.find((w) => w.halfOnly)?.year ?? null
  const recentYearSet = new Set(recentYears)
  const extraYears = Array.from(new Set((view==='simulation' ? [...records,...assumptions] : records).map((r) => r.year).filter((y) => !recentYearSet.has(y)))).sort((a, b) => b - a)

  const [showAll, setShowAll] = useState(false)
  const auxSum = (member.auxScores?.position ?? 0) + (member.auxScores?.reward ?? 0) + (member.auxScores?.tenure ?? 0) + (member.auxScores?.education ?? 0)

  // 등급 칸을 고르면 바로 저장한다(입력→저장 버튼 없이). 세 칸이 모두 비면 그 해 기록을 지운다.
  function setGrade(year: number, key: GradeKey, value: EvaluationGrade | '') {
    if(view==='simulation') {
      const r=assumptions.find(rec=>rec.year===year)
      const next:HRAppraisalRecord={...(r ?? {id:uuidv4(),memberId:member.id,year,firstHalfGrade:'',secondHalfGrade:'',competencyGrade:''}),[key]:value}
      if(!next.firstHalfGrade&&!next.secondHalfGrade&&!next.competencyGrade) {if(r)deleteSimulationAppraisal(r.id)}
      else upsertSimulationAppraisal(next)
      return
    }
    if(isFutureAppraisalField(year,key))return
    const r=records.find(rec=>rec.year===year)
    const next:HRAppraisalRecord={...(r ?? {id:uuidv4(),memberId:member.id,year,firstHalfGrade:'',secondHalfGrade:'',competencyGrade:''}),[key]:value,...(key!=='competencyGrade'?{achievementOverrides:{...r?.achievementOverrides,[key]:true}}:{})}
    if(!next.firstHalfGrade&&!next.secondHalfGrade&&!next.competencyGrade&&!Object.values(next.achievementOverrides ?? {}).some(Boolean)) {if(r)deleteAppraisal(r.id)}
    else upsertAppraisal(next)
  }

  // 가중합: 최근 연도부터 체류연한별 가중치(150%·125%…)를 곱한다. 기록 없는 해는 입력된 해의
  // 평균(평년 실적)으로 채운 예상값 -- 상단 "최종 시뮬레이션 점수"와 같은 계산(calcAnchoredWeightedScore).
  const weights = criteria ? (YEAR_WEIGHTS_BY_TENURE[criteria.tenureYears] ?? YEAR_WEIGHTS_BY_TENURE[5]) : []
  let achTotal = 0
  let compTotal = 0
  const rowInfo = new Map<number, {weight:number;weighted:number;predicted:boolean;assumed:boolean}>()
  if(view==='simulation') window.forEach(({year,halfOnly},i)=>{
    const w=weights[i] ?? 0
    const parts=yearScoreParts(projection,profile.gradeScores,year,halfOnly,records)
    achTotal+=w*parts.ach;compTotal+=w*parts.comp
    const assumption=assumptions.find(r=>r.year===year)
    rowInfo.set(year,{weight:w,weighted:w*(parts.ach+parts.comp),predicted:parts.predicted&&w>0&&records.length>0,assumed:!!assumption&&(!!assumption.firstHalfGrade||!!assumption.secondHalfGrade||!!assumption.competencyGrade)})
  })
  else records.filter(r=>recentYears.includes(r.year)||showAll).forEach(r=>{
    achTotal+=gradeScore(r.firstHalfGrade,profile.gradeScores)+gradeScore(r.secondHalfGrade,profile.gradeScores)
    compTotal+=gradeScore(r.competencyGrade,profile.gradeScores)*2
    if(r.firstHalfGrade||r.secondHalfGrade||r.competencyGrade)rowInfo.set(r.year,{weight:1,weighted:yearGradeSum(r,profile.gradeScores),predicted:false,assumed:false})
  })
  const grandTotal=Math.round((achTotal+compTotal+(view==='simulation'?auxSum:0))*10)/10
  const displayYears = [...recentYears, ...(showAll ? extraYears : [])]

  const achievementTrend = trendArrow(records.slice(-3).flatMap((r) => [r.firstHalfGrade, r.secondHalfGrade]))
  const competencyTrend = trendArrow(records.slice(-3).map((r) => r.competencyGrade))

  // 승급심사 연도 -- 상단 "승진심사"와 같은 member.promotionReviewDate(월은 유지).
  function changeReviewYear(year: number) {
    if (!Number.isFinite(year)) return
    const month = member.promotionReviewDate?.slice(5, 7) || '04'
    dispatch({ type: 'UPDATE_MEMBER', payload: { ...member, promotionReviewDate: `${year}-${month}` } })
  }

  function setAux(key: AuxKey, value: string) {
    const n = value === '' ? 0 : Number(value)
    if (!Number.isFinite(n)) return
    dispatch({ type: 'UPDATE_MEMBER', payload: { ...member, auxScores: { ...member.auxScores, [key]: n } } })
  }

  return (
    <div>
      <div role="tablist" aria-label="평가 이력 구분" className="mb-3 flex gap-1 rounded-control bg-subtle p-1">
        <button type="button" role="tab" aria-selected={view==='simulation'} onClick={()=>setView('simulation')} className={`rounded-control px-3 py-1.5 text-xs ${view==='simulation'?'bg-white font-semibold shadow-control':'text-label-2'}`}>시뮬레이션 가정</button>
        <button type="button" role="tab" aria-selected={view==='actual'} onClick={()=>setView('actual')} className={`rounded-control px-3 py-1.5 text-xs ${view==='actual'?'bg-white font-semibold shadow-control':'text-label-2'}`}>실제 평가 이력</button>
      </div>
      {view==='actual'?<p className="text-xs text-label-2">{currentYear}년까지의 실제 평가입니다. 미래 가정값은 별도로 보관합니다.</p>:<>
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[length:calc(14px*var(--ui-fs,1))] text-label-2">
        {/* 연도는 앱 공통 연도 피커 */}
        <YearPicker year={reviewYear} onChange={changeReviewYear} />
        {kind === 'special' ? '9월 특별심사' : '4월 정기심사'} 기준,{' '}
        {kind === 'special'
          ? `${recentYears[recentYears.length - 1]}~${recentYears[1]}년과 ${recentYears[0]}년 상반기를 반영합니다.`
          : `${recentYears[recentYears.length - 1]}~${recentYears[0]}년 5개년을 반영합니다.`}
      </div>

      <p className="mt-2 text-xs text-warning">가정값은 예상 점수에만 반영됩니다. 실제 이력·고과 추이·현재 점수는 바뀌지 않습니다. ‘-’는 실제값 또는 평균 추정을 사용합니다.</p>
      </>}
      <div className="mt-3 overflow-x-auto rounded-card border border-separator">
        <table className="w-full min-w-[320px] table-fixed text-[length:calc(14px*var(--ui-fs,1))]">
          <colgroup>
            <col style={{ width: 52 }} />
            <col />
            <col />
            <col />
            <col style={{ width: 58 }} />
          </colgroup>
          <thead className="bg-subtle text-xs font-semibold text-label-2">
            <tr>
              <th className="px-2 py-2 text-left">연도</th>
              <th className="px-1 py-2 text-center">업적(상)</th>
              <th className="px-1 py-2 text-center">업적(하)</th>
              <th className="px-1 py-2 text-center">역량 ×2</th>
              <th className="px-2 py-2 text-right">{view==='simulation'?'가중합':'평가 합계'}</th>
            </tr>
          </thead>
          <tbody>
            {displayYears.map((year) => {
              const r = (view==='simulation'?projection:records).find((rec) => rec.year === year)
              const info = rowInfo.get(year)
              return (
                <tr key={year} data-evaluation-source={view==='actual'?'actual':info?.assumed?'assumption':'projection'} className={`border-t border-separator ${view==='simulation'&&info?.assumed?'bg-warning/5':''}`}>
                  <td className="px-2 py-1.5">
                    <span className="font-semibold text-label">{year}</span>
                    {view==='simulation' && info && info.weight > 0 && (
                      <span className="block text-[length:calc(12px*var(--ui-fs,1))] text-label-3">
                        ×{Math.round(info.weight * 100)}%{info.assumed?' · 가정':isFutureAppraisalField(year,'firstHalfGrade')?' · 미래':''}{year === halfOnlyYear ? ' · 상반기만' : ''}
                      </span>
                    )}
                  </td>
                  {GRADE_KEYS.map(({ key, label }) => (
                    <td key={key} className="px-1 py-1.5 text-center">
                      <Select
                        aria-label={`${year} ${label}`}
                        disabled={view==='actual'&&isFutureAppraisalField(year,key)}
                        value={r?.[key] ?? ''}
                        onChange={(e) => setGrade(year, key, e.target.value as EvaluationGrade | '')}
                        title={view==='simulation' && year === halfOnlyYear && key !== 'firstHalfGrade' ? '9월 특별심사에서는 이 해의 상반기 업적만 반영합니다' : undefined}
                        className={`h-8 w-full max-w-[64px] rounded-control border border-hairline !pl-2 !pr-5 text-center text-[length:calc(14px*var(--ui-fs,1))] font-medium ${
                          view==='simulation' && year === halfOnlyYear && key !== 'firstHalfGrade' ? 'opacity-40' : ''
                        } ${r?.[key] ? GRADE_TEXT[r[key] as EvaluationGrade] : 'text-label-3'}`}
                      >
                        <option value="">-</option>
                        {PERFORMANCE_GRADE_OPTIONS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </Select>
                    </td>
                  ))}
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {!info || info.weight === 0 ? (
                      <span className="text-label-3">-</span>
                    ) : info.predicted ? (
                      <span className="text-label-3" title="기록이 없어 입력된 해의 평균으로 예측한 값">
                        {info.weighted.toFixed(1)}
                        <span className="block text-[length:calc(12px*var(--ui-fs,1))]">예상</span>
                      </span>
                    ) : (
                      <span className={`font-semibold ${info.assumed?'text-warning':'text-label'}`}>{info.weighted.toFixed(1)}{info.assumed&&<span className="block text-xs font-normal">가정</span>}</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-separator bg-warning/10">
              <td className="px-2 py-2.5 font-semibold text-label">{view==='actual'?'실제 합계':'예상 합계'}</td>
              <td colSpan={3} className="px-1 py-2.5 text-right text-xs text-label-2">
                성과 {achTotal.toFixed(1)} + 역량 {compTotal.toFixed(1)}{view==='simulation'&&` + 보조 ${auxSum.toFixed(1)}`}
              </td>
              <td className="px-2 py-2.5 text-right font-semibold tabular-nums text-warning">{grandTotal.toFixed(1)}점</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {view==='simulation'&&<>
      {/* 보조지표: 제목 · 합계 한 줄, 그 아래 칸 네 개(판이 넓으면 1×4, 좁으면 2×2) */}
      <div className="aux-box mt-3 rounded-card border border-separator bg-subtle px-3 py-2.5">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[length:calc(14px*var(--ui-fs,1))] font-semibold text-label">보조지표</p>
          <span className="text-[length:calc(14px*var(--ui-fs,1))] text-label-2">
            합계 <b className="tabular-nums text-label">{auxSum}</b>점
          </span>
        </div>
        <div className="aux-grid">
          {AUX_KEYS.map(({ key, label }) => (
            <label key={key} className="flex min-w-0 items-center justify-between gap-2 rounded-control bg-white px-2.5 py-1.5 text-[length:calc(14px*var(--ui-fs,1))] text-label-2 ring-1 ring-separator">
              <span className="shrink-0">{label}</span>
              <input
                type="number"
                value={member.auxScores?.[key] ?? ''}
                onChange={(e) => setAux(key, e.target.value)}
                placeholder="0"
                className="h-7 w-16 min-w-0 rounded-control border border-hairline px-2 text-right text-[length:calc(14px*var(--ui-fs,1))] tabular-nums text-label"
              />
            </label>
          ))}
        </div>
      </div>

      </>}

      {extraYears.length > 0 && (
        <button onClick={() => setShowAll((v) => !v)} className="mt-2 flex items-center gap-1 text-[length:calc(14px*var(--ui-fs,1))] font-medium text-label-2 hover:text-accent">
          {showAll ? <ChevronUp {...icSm} /> : <ChevronDown {...icSm} />}
          {showAll ? '추가 연도 접기' : `추가 연도 ${extraYears.length}개 더보기`}
        </button>
      )}

      {records.length > 0 && (
        <div className="mt-2 rounded-card bg-subtle px-3 py-2 text-[length:calc(14px*var(--ui-fs,1))] text-label">
          <span className="text-label-2">실제 업적</span> {achievementTrend} &nbsp;&nbsp;
          <span className="text-label-2">실제 역량</span> {competencyTrend}
        </div>
      )}
    </div>
  )
}
