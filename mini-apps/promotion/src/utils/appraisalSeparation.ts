import type { HRAppraisalRecord, TeamProfile } from '../types'

export const APPRAISAL_FIELDS = ['firstHalfGrade', 'secondHalfGrade', 'competencyGrade'] as const
export type AppraisalField = (typeof APPRAISAL_FIELDS)[number]
export function appraisalCalendar(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',year:'numeric',month:'numeric'}).formatToParts(now)
  return {year:Number(parts.find(p=>p.type==='year')!.value),month:Number(parts.find(p=>p.type==='month')!.value)}
}
export function isFutureAppraisalField(year: number, field: AppraisalField, now = new Date()): boolean {
  const current = appraisalCalendar(now)
  return year > current.year || (year === current.year && field === 'secondHalfGrade' && current.month < 7)
}

// Legacy mixed records are moved, never promoted back to actuals as the calendar advances.
export function separateAppraisalRecords(actual: HRAppraisalRecord[], assumptions: HRAppraisalRecord[] = [], now = new Date()) {
  const simulations = assumptions.map(r=>({...r}))
  let changed = false
  const history: HRAppraisalRecord[] = []
  for (const record of actual) {
    const futureFields = APPRAISAL_FIELDS.filter(key=>isFutureAppraisalField(record.year,key,now))
    if (!futureFields.length) { history.push(record); continue }
    const moved = futureFields.filter(key=>!!record[key])
    if (moved.length) {
      let target = simulations.find(r=>r.memberId===record.memberId && r.year===record.year)
      if (!target) { target={id:`simulation-${record.id}`,memberId:record.memberId,year:record.year,firstHalfGrade:'',secondHalfGrade:'',competencyGrade:''}; simulations.push(target) }
      for (const key of moved) if (!target[key]) target[key]=record[key]
    }
    if (moved.length || record.year > appraisalCalendar(now).year) changed=true
    const next={...record,achievementSources:{...record.achievementSources},achievementOverrides:{...record.achievementOverrides}}
    for (const key of futureFields) {
      next[key]=''
      if (key!=='competencyGrade') { delete next.achievementSources[key]; delete next.achievementOverrides[key] }
    }
    if (record.year <= appraisalCalendar(now).year) history.push(moved.length ? next : record)
  }
  return {hrAppraisals:changed ? history : actual, simulationAppraisals:changed ? simulations : assumptions, changed}
}

export function normalizeAppraisalProfile(profile: TeamProfile, now = new Date()): TeamProfile {
  const split=separateAppraisalRecords(profile.hrAppraisals,profile.simulationAppraisals ?? [],now)
  return split.changed ? {...profile,hrAppraisals:split.hrAppraisals,simulationAppraisals:split.simulationAppraisals,appraisalSeparationBackup:[...(profile.appraisalSeparationBackup ?? []),...profile.hrAppraisals.filter(r=>!(profile.appraisalSeparationBackup ?? []).some(old=>JSON.stringify(old)===JSON.stringify(r)))]} : profile
}

// Only the projection consumes this view. Actual ranking/trends/readiness use hrAppraisals.
export function simulationAppraisalView(profile: Pick<TeamProfile,'hrAppraisals'|'simulationAppraisals'>): HRAppraisalRecord[] {
  const merged=profile.hrAppraisals.map(r=>({...r}))
  for (const assumption of profile.simulationAppraisals ?? []) {
    let record=merged.find(r=>r.memberId===assumption.memberId && r.year===assumption.year)
    if (!record) { record={...assumption};merged.push(record);continue }
    for (const key of APPRAISAL_FIELDS) if (assumption[key]) record[key]=assumption[key]
  }
  return merged
}
