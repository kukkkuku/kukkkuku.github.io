export type EvaluationYearTabs = Record<string, number[]>

export function readEvaluationYearTabs(raw: string | null): EvaluationYearTabs {
  try {
    const value = JSON.parse(raw ?? '{}')
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    return Object.fromEntries(Object.entries(value).filter(([, years]) => Array.isArray(years)).map(([team, years]) => [
      team, [...new Set((years as unknown[]).filter((year): year is number => Number.isInteger(year) && Number(year) >= 2000 && Number(year) < 2100))],
    ]))
  } catch {
    return {}
  }
}

export function addEvaluationYearTabs(tabs: EvaluationYearTabs, team: string, years: number[]): EvaluationYearTabs {
  if (!team) return tabs
  const next = [...new Set([...(tabs[team] ?? []), ...years])].sort((a, b) => b - a)
  if (JSON.stringify(next) === JSON.stringify(tabs[team])) return tabs
  return { ...tabs, [team]: next }
}

// 평가 데이터가 있는 연도와 마지막 탭은 삭제하지 않는다.
export function removeEvaluationYearTab(tabs: EvaluationYearTabs, team: string, year: number, visibleYears: number[], yearsWithData: number[]): EvaluationYearTabs {
  if (!team || visibleYears.length <= 1 || yearsWithData.includes(year) || !visibleYears.includes(year)) return tabs
  return { ...tabs, [team]: visibleYears.filter((y) => y !== year) }
}
