import { loadProgress, loadShelf, saveProgressData, saveDrafts, saveShelf, writeActiveTab, type ShelfItem } from './progressBoard'
import { readAccessCache, taskTabOf, taskTabsOf } from './accessSheet'
import { setAppYear } from './appYear'

export const progressProjectKey = (item: ShelfItem) => `${item.data.local ? 'local' : 'sheet'}:${item.data.tabTitle}`

// 홈에서도 현재 표뿐 아니라 보관 중인 로컬/시트 연도를 함께 선택한다.
export function homeProgressProjects() {
  const current = loadProgress()
  const projects = new Map<string, ShelfItem>()
  if (current.data) {
    const item = { data: current.data, drafts: current.drafts }
    projects.set(progressProjectKey(item), item)
  }
  for (const item of Object.values(loadShelf())) {
    if (!item?.data || !Array.isArray(item.data.rows) || !Array.isArray(item.data.fields) || !item.drafts) continue
    const key = progressProjectKey(item)
    if (!projects.has(key)) projects.set(key, item)
  }
  const access = readAccessCache()
  const visibleTabs = taskTabsOf(access) ?? [taskTabOf(access) ?? `${new Date().getFullYear()} 추진현황`]
  return [...projects].filter(([, item]) => item.data.local || visibleTabs.includes(item.data.tabTitle)).sort(([, a], [, b]) => (b.data.year ?? 0) - (a.data.year ?? 0))
}

export function openHomeProgress(key: string) {
  const next = homeProgressProjects().find(([id]) => id === key)?.[1]
  if (!next) return false
  const current = loadProgress(), rest = { ...loadShelf() }
  const currentItem = current.data ? { data: current.data, drafts: current.drafts } : null
  if (currentItem && progressProjectKey(currentItem) !== key) rest[progressProjectKey(currentItem)] = currentItem
  delete rest[key]
  saveShelf(rest)
  saveProgressData(next.data)
  saveDrafts(next.drafts)
  if (!next.data.local && next.data.spreadsheetId) writeActiveTab(next.data.tabTitle)
  if (next.data.year) setAppYear(next.data.year)
  return true
}
