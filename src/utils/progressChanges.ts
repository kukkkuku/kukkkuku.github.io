import type { ProgressData, ProgressRow } from './progressBoard'

export interface ProgressChange {
  checked?: boolean
  rowKeys?: string[]
  tabs?: string[]
  kind: '추가' | '수정' | '삭제'
  group: string
  task: string
  details: { label: string; before: string; after: string }[]
}

export function progressChanges(before: ProgressData, after: ProgressData): ProgressChange[] {
  const old = new Map(before.rows.map((r) => [r.key, r]))
  const next = new Map(after.rows.map((r) => [r.key, r]))
  const labels = new Map([...before.fields, ...after.fields].map((f) => [f.id, f.label]))
  const out: ProgressChange[] = []
  const record = (kind: ProgressChange['kind'], row: ProgressRow, details: ProgressChange['details'] = []) => out.push({ kind, rowKeys: kind === '삭제' ? [] : [row.key], tabs: [row.l1], group: `${row.l1} / ${row.l2}`, task: row.l3, details })
  // 그룹명은 빈 칸 아래 과제들에 상속된다. 같은 이름 변경을 과제 수만큼 중복 표시하지 않는다.
  const groupChanges = new Map<string, { before: string; after: string; tasks: string[]; rows: ProgressRow[] }>()
  for (const row of after.rows) {
    const prev = old.get(row.key)
    if (!prev) { record('추가', row); continue }
    const details: ProgressChange['details'] = []
    const compare = (label: string, a: string | null | undefined, b: string | null | undefined) => {
      if ((a ?? '') !== (b ?? '')) details.push({ label, before: a || '없음', after: b || '없음' })
    }
    compare('상위 분류', prev.h, row.h)
    if (prev.l1 !== row.l1) {
      const key = JSON.stringify([prev.h, row.h, prev.l1, row.l1])
      const change = groupChanges.get(key) ?? { before: prev.l1, after: row.l1, tasks: [], rows: [] }
      change.tasks.push(row.l3)
      change.rows.push(row)
      groupChanges.set(key, change)
    }
    compare('구분', prev.l2, row.l2)
    compare('표시', prev.l2Tag, row.l2Tag)
    for (const key of new Set([...Object.keys(prev.values), ...Object.keys(row.values)])) compare(labels.get(key) ?? key, prev.values[key], row.values[key])
    for (const key of new Set([...Object.keys(prev.weeks), ...Object.keys(row.weeks), ...Object.keys(prev.fills), ...Object.keys(row.fills)])) {
      const cell = (r: ProgressRow) => [r.weeks[key], r.fills[key] === 'actual' ? '실적' : r.fills[key] === 'plan' ? '계획' : r.fills[key]].filter(Boolean).join(' · ')
      const week = after.weekCols.find((w) => w.key === key) ?? before.weekCols.find((w) => w.key === key)
      compare(week ? `일정 · ${week.month}월 ${week.week}주` : `일정 ${key}`, cell(prev), cell(row))
    }
    for (const key of new Set([...Object.keys(prev.notes), ...Object.keys(row.notes)])) compare(`메모 · ${labels.get(key) ?? key}`, prev.notes[key], row.notes[key])
    for (const [label, a, b] of [['배경색', prev.bg, row.bg], ['글자 서식', prev.fmt ?? {}, row.fmt ?? {}]] as const) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)])
      if ([...keys].some((k) => a[k] !== b[k])) details.push({ label, before: '기존 서식', after: '새 서식' })
    }
    if (details.length) record('수정', row, details)
  }
  for (const row of before.rows) if (!next.has(row.key)) record('삭제', row)
  for (const change of groupChanges.values()) {
    out.push({ kind: '수정', rowKeys: (change.rows.filter((r) => r.labels?.l1).length ? change.rows.filter((r) => r.labels?.l1) : change.rows.slice(0, 1)).map((r) => r.key), tabs: [change.after], group: '그룹명 변경', task: `${change.before} → ${change.after}`, details: [
      { label: '그룹', before: change.before, after: change.after },
      { label: '연결된 과제', before: '', after: `${change.tasks.length}개 과제의 소속 그룹에 반영됩니다. 과제 내용 변경과는 별개입니다.\n${change.tasks.join('\n')}` },
    ] })
  }
  const columnsBefore = before.fields.map((f) => f.label).join(' · ')
  const columnsAfter = after.fields.map((f) => f.label).join(' · ')
  if (columnsBefore !== columnsAfter) out.push({ kind: '수정', group: '표 전체', task: '열 구성', details: [{ label: '열', before: columnsBefore, after: columnsAfter }] })
  return out
}
