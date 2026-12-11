import { normalizeAppraisalProfile, separateAppraisalRecords } from '../utils/appraisalSeparation'
import { useOptionalAppState } from './AppContext'
import { useWorkspaces } from './WorkspaceContext'
import { syncEvaluationAppraisals } from '../utils/appraisalSync'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { v4 as uuidv4 } from 'uuid'
import type { EvaluationGrade, HRAppraisalRecord, PersonalNote, PersonalNoteColor, PromotionCriteriaRow, TeamProfile } from '../types'
import { DEFAULT_GRADE_SCORES, DEFAULT_PROMOTION_CRITERIA } from '../utils/promotion'
import { teamProfileKey } from '../utils/storageKeys'

function defaultProfile(): TeamProfile {
  return {
    hrAppraisals: [],
    simulationAppraisals: [],
    promotionCriteria: DEFAULT_PROMOTION_CRITERIA,
    gradeScores: { ...DEFAULT_GRADE_SCORES },
    personalNotes: [],
  }
}

function loadProfile(teamName: string): TeamProfile {
  try {
    const raw = localStorage.getItem(teamProfileKey(teamName))
    if (raw) {
      const parsed = JSON.parse(raw)
      return normalizeAppraisalProfile({
        ...parsed,
        hrAppraisals: Array.isArray(parsed.hrAppraisals) ? parsed.hrAppraisals : [],
        promotionCriteria:
          Array.isArray(parsed.promotionCriteria) && parsed.promotionCriteria.length > 0
            ? parsed.promotionCriteria
            : DEFAULT_PROMOTION_CRITERIA,
        gradeScores:
          parsed.gradeScores && typeof parsed.gradeScores === 'object'
            ? { ...DEFAULT_GRADE_SCORES, ...parsed.gradeScores }
            : { ...DEFAULT_GRADE_SCORES },
        personalNotes: Array.isArray(parsed.personalNotes) ? parsed.personalNotes : [],
        simulationAppraisals: Array.isArray(parsed.simulationAppraisals) ? parsed.simulationAppraisals : [],
      })
    }
  } catch {
    // fall through to default
  }
  return defaultProfile()
}

interface TeamContextValue {
  profile: TeamProfile
  upsertAppraisal: (record: HRAppraisalRecord) => void
  deleteAppraisal: (id: string) => void
  upsertSimulationAppraisal: (record: HRAppraisalRecord) => void
  deleteSimulationAppraisal: (id: string) => void
  setPromotionCriteria: (rows: PromotionCriteriaRow[]) => void
  setGradeScores: (scores: Record<EvaluationGrade, number>) => void
  addPersonalNote: (memberId: string, content: string) => void
  deletePersonalNote: (id: string) => void
  setPersonalNoteColor: (id: string, color: PersonalNoteColor) => void
}

const TeamContext = createContext<TeamContextValue | undefined>(undefined)

// 팀(teamName) 단위 저장소 — 인사평가 이력과 승진 기준은 평가기간(워크스페이스)이
// 바뀌어도 유지되어야 하는 데이터라 워크스페이스 상태(AppState)와 분리해 보관한다.
export function TeamProvider({ teamName, children }: { teamName: string; children: ReactNode }) {
  const [profile, setProfile] = useState<TeamProfile>(() => loadProfile(teamName))
  // 지금 들고 있는 기록이 어느 팀 것인지 -- 팀 이름이 바뀐 직후 옛 팀 기록을 새 팀 이름에 써 버리지 않게
  const loadedFor = useRef(teamName)
  const app = useOptionalAppState()
  const { currentWorkspace } = useWorkspaces()
  useEffect(() => {
    if (!app || !currentWorkspace || currentWorkspace.id !== app.workspaceId || currentWorkspace.teamName !== teamName || loadedFor.current !== teamName) return
    setProfile(p => {
      const hrAppraisals = syncEvaluationAppraisals(p.hrAppraisals, app.state, currentWorkspace)
      return hrAppraisals === p.hrAppraisals ? p : { ...p, hrAppraisals }
    })
  }, [app?.state, app?.workspaceId, currentWorkspace, teamName, profile.hrAppraisals])

  useEffect(() => {
    if (loadedFor.current === teamName) return
    loadedFor.current = teamName
    setProfile(loadProfile(teamName))
  }, [teamName])

  // 기록이 바뀔 때만 저장하고, 저장 칸은 그 기록을 읽어 온 팀(팀 이름이 바뀐 그 순간에는 돌지 않는다)
  useEffect(() => {
    try {
      localStorage.setItem(teamProfileKey(loadedFor.current), JSON.stringify(profile))
    } catch {
      // Storage may be unavailable; keep running in-memory.
    }
  }, [profile])

  function upsertSimulationAppraisal(record: HRAppraisalRecord) {
    setProfile(p => {
      const all=p.simulationAppraisals ?? []
      const existing=all.find(r=>r.id===record.id || (r.memberId===record.memberId && r.year===record.year))
      return {...p,simulationAppraisals:existing ? all.map(r=>r===existing ? {...record,id:existing.id} : r) : [...all,record]}
    })
  }
  function deleteSimulationAppraisal(id: string) {
    setProfile(p=>({...p,simulationAppraisals:(p.simulationAppraisals ?? []).filter(r=>r.id!==id)}))
  }
  function upsertAppraisal(record: HRAppraisalRecord) {
    setProfile(p=>{
      const split=separateAppraisalRecords([record],p.simulationAppraisals ?? [])
      const actual=split.hrAppraisals[0]
      const exists=p.hrAppraisals.find(r=>r.id===record.id || (r.memberId===record.memberId && r.year===record.year))
      return {...p,hrAppraisals:actual ? (exists ? p.hrAppraisals.map(r=>r===exists ? {...actual,id:exists.id} : r) : [...p.hrAppraisals,actual]) : p.hrAppraisals.filter(r=>r!==exists),simulationAppraisals:split.simulationAppraisals}
    })
  }

  function deleteAppraisal(id: string) {
    setProfile((p) => ({ ...p, hrAppraisals: p.hrAppraisals.filter((r) => r.id !== id) }))
  }

  function setPromotionCriteria(rows: PromotionCriteriaRow[]) {
    setProfile((p) => ({ ...p, promotionCriteria: rows }))
  }

  function setGradeScores(scores: Record<EvaluationGrade, number>) {
    setProfile((p) => ({ ...p, gradeScores: scores }))
  }

  function addPersonalNote(memberId: string, content: string) {
    if (!content.trim()) return
    const note: PersonalNote = { id: uuidv4(), memberId, content: content.trim(), createdAt: new Date().toISOString().slice(0, 10), color: 'violet' }
    setProfile((p) => ({ ...p, personalNotes: [...p.personalNotes, note] }))
  }

  function deletePersonalNote(id: string) {
    setProfile((p) => ({ ...p, personalNotes: p.personalNotes.filter((n) => n.id !== id) }))
  }

  function setPersonalNoteColor(id: string, color: PersonalNoteColor) {
    setProfile((p) => ({ ...p, personalNotes: p.personalNotes.map((n) => (n.id === id ? { ...n, color } : n)) }))
  }

  return (
    <TeamContext.Provider
      value={{
        profile,
        upsertAppraisal,
        deleteAppraisal,
        upsertSimulationAppraisal,
        deleteSimulationAppraisal,
        setPromotionCriteria,
        setGradeScores,
        addPersonalNote,
        deletePersonalNote,
        setPersonalNoteColor,
      }}
    >
      {children}
    </TeamContext.Provider>
  )
}

export function useTeamProfile() {
  const ctx = useContext(TeamContext)
  if (!ctx) throw new Error('useTeamProfile must be used within TeamProvider')
  return ctx
}
