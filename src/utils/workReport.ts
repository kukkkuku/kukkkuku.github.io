import { canonicalReportTeam } from './reportTeams'
// 업무 계획 실적 화면 모델. 공유 과제 연결을 통해 추진현황과 공통 항목을 교환한다.
import { effectiveCells, effectiveField, type Drafts, type ProgressData, type ProgressRow } from './progressBoard'
import { exportRows } from './progressExport'

export interface WorkReportRow {
  imported?:boolean
  reviewers?:{officeHead:boolean;director:boolean}
  officeManual?:boolean
  assigneesInitialized?:boolean
  assigneeOrderManual?:boolean
  peopleInfo?: Record<string,Record<string,string>>
  focus?: boolean
  sourceNote?: string
  ow?: Record<string, string>
  key: string
  sourceRow: number
  area: string
  category: string
  group: string
  task: string
  type: string
  team: string
  assignees: string
  status: string
  planStart: string
  planMid: string
  planEnd: string
  actualStart: string
  actualMid: string
  actualEnd: string
  months: number[]
}
export type ReportEdits = Record<string, Partial<WorkReportRow>>
export const normalizeReportTeam = (s: string) => canonicalReportTeam(s).replace(/\s/g, '').replace(/팀$/, '').toLocaleLowerCase()
const clean = (s: string) => s.replace(/\s+/g, ' ').trim()
export function reportSourceKey(data: ProgressData) {
  return JSON.stringify([data.spreadsheetId ?? data.source, data.tabTitle, data.year])
}
export function buildWorkReportRows(data: ProgressData, drafts: Drafts, l1s: string[]): WorkReportRow[] {
  return exportRows(data, drafts, l1s).filter((r) => effectiveField(r, r.isNew ? undefined : drafts.edits[r.key], 'name').trim()).map((r: ProgressRow) => {
    const edit = r.isNew ? undefined : drafts.edits[r.key]
    const field = (id: string) => effectiveField(r, edit, id).trim()
    const cells = effectiveCells(r, edit)
    const actual = data.weekCols.filter((w) => cells[w.key]?.f === 'actual')
    const plan = data.weekCols.filter((w) => cells[w.key]?.f === 'plan' || cells[w.key]?.m === 'F')
    const start = (list: typeof plan) => list.find((w) => cells[w.key].m === 'S') ?? list[0]
    const end = [...plan].reverse().find((w) => cells[w.key].m === 'F') ?? plan[plan.length - 1]
    const done = actual.find((w) => cells[w.key].m === '완')
    const label = (w: (typeof plan)[number] | undefined) => w ? `${data.year ? `${data.year}년 ` : ''}${w.month}월 ${w.week}주` : ''
    return {
      focus: (r.l2Tag ?? '').includes('중점'),
      key: r.key, sourceRow: r.row, area: clean(r.h ?? ''), category: r.l1,
      group: r.l2, task: field('name'), type: field('category'), team: field('team'),
      assignees: field('assignees'), status: field('status'),
      planStart: label(start(plan)), planMid: '', planEnd: label(end),
      actualStart: label(start(actual)), actualMid: field('stageDev'), actualEnd: field('doneDate') || label(done),
      months: [...new Set(data.weekCols.filter((w) => cells[w.key]?.f || cells[w.key]?.m).map((w) => w.month))],
    }
  })
}
export function filterWorkReport(rows: WorkReportRow[], categories: string[], team: string, from: number, to: number, includeUndated: boolean) {
  return rows.filter((r) => categories.includes(r.category)
    && (!team || normalizeReportTeam(r.team) === team)
    && (r.months.length ? r.months.some((m) => m >= from && m <= to) : includeUndated))
}
export const splitReportPeople = (s: string) => [...new Set(s.split(/[,，/\n·]+/).map((p) => p.trim()).filter(Boolean))]

// 별칭이 통일되어 팀 행 키가 바뀌어도 앞서 작성한 내용을 이어 쓴다.
export function reportEditsFor(row:WorkReportRow,edits:ReportEdits):Partial<WorkReportRow>{
  if(edits[row.key])return edits[row.key]
  const base=row.key.replace(/:team:.*$/,'')
  for(const [key,patch]of Object.entries(edits)){
    if(!key.startsWith(`${base}:team:`))continue
    try{if(normalizeReportTeam(decodeURIComponent(key.slice(key.indexOf(':team:')+6)))===normalizeReportTeam(row.team))return patch}catch{/* 예전 키가 잘못된 경우 건너뛴다. */}
  }
  return {}
}
