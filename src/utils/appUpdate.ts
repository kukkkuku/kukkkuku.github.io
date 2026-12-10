// 새 버전 확인 · 새로고침(알림 종과 같이 쓰는 값).
// 배포된 version.json의 id가 지금 앱(__APP_BUILD__)보다 새것이면 「새 버전」 알림이 종 맨 위에 뜬다.
// id는 커밋 시각(ISO)이라 글자 크기 비교 = 시간 비교(서버가 잠깐 옛 version.json을 줘도 이미 새 화면이면 알림이 다시 뜨지 않는다).
// 앱을 열 때 · 로그인할 때 · 창으로 돌아올 때 · 10분마다 확인한다. 저장 안 한 고친 내용은 이 브라우저에 남아 있어 새로고침해도 사라지지 않는다.
//
// 새로고침이 안 먹히던 까닭: GitHub Pages는 index.html을 브라우저 · CDN에 최대 10분 캐시해서, version.json은 새것이 와도 index.html은 옛것이 온다.
//  ① 캐시를 건너뛰고 index.html을 받아 안의 빌드 id(<meta name="app-build">)가 새 버전인지 확인하고
//  ② 맞으면 처음 쓰는 주소(?v=새버전&t=시각)로 연다. 아직 옛것이면 15초마다 다시 확인한다(「반영 중」).
//  ③ 그리고 index.html 안에도 같은 확인(옛 화면으로 열렸으면 스스로 새 주소로 다시 열기)이 있어, 단추를 안 눌러도 옛 화면이 고쳐진다.
import { useSyncExternalStore } from 'react'
import { LOGIN_EVENT } from './googleDrive'

export interface UpdateState {
  next: RemoteVersion | null
  latest: RemoteVersion | null
  checkedAt: number | null
  checkStatus: 'idle' | 'checking' | 'ok' | 'error'
  waiting: boolean // 새 index.html이 아직 안 내려와 15초마다 다시 확인 중
  checking: boolean // 누른 직후 새 화면 파일을 확인하는 몇 초
  refreshError: string | null
}
interface RemoteVersion { id: string; version?: string; notes: string[] }

// 새로고침으로 붙인 ?v= · ?t=는 주소에서 지운다(북마크 · 공유 주소가 지저분해지지 않게)
function dropVersionParam() {
  try {
    const u = new URL(window.location.href)
    if (!u.searchParams.has('v')) return
    u.searchParams.delete('v')
    u.searchParams.delete('t')
    window.history.replaceState(window.history.state, '', u.toString())
  } catch {
    // 무시
  }
}
// 방금 ?v=새버전으로 열었는데도 옛 화면이면(캐시가 아직 안 바뀜) 바로 「반영 중」으로 시작한다
const openedFor = (() => {
  try {
    return new URL(window.location.href).searchParams.get('v')
  } catch {
    return null
  }
})()

let state: UpdateState = { next: null, latest: null, checkedAt: null, checkStatus: 'idle', waiting: !!openedFor && openedFor > __APP_BUILD__, checking: false, refreshError: null }
const listeners = new Set<() => void>()
function set(patch: Partial<UpdateState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

// 응답이 오지 않아 버튼이 멈춘 것처럼 보이지 않게 8초에서 끊는다
function fetchFresh(url: string): Promise<Response> {
  const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(8000) : undefined
  return fetch(url, { cache: 'no-store', signal })
}
async function fetchRemote(): Promise<RemoteVersion | null> {
  try {
    const r = await fetchFresh(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`)
    if (!r.ok) return null
    const v = (await r.json()) as { id?: unknown; version?: unknown; notes?: unknown }
    return v && typeof v.id === 'string' ? { id: v.id, version: typeof v.version === 'string' ? v.version : undefined, notes: Array.isArray(v.notes) ? (v.notes as string[]) : [] } : null
  } catch {
    return null
  }
}
let activeCheck: Promise<void> | null = null
export function checkForUpdates(): Promise<void> {
  if (activeCheck) return activeCheck
  set({ checkStatus: 'checking' })
  activeCheck = (async () => {
    const v = await fetchRemote()
    if (!v) { set({ checkStatus: 'error' }); return }
    set({ latest: v, checkedAt: Date.now(), checkStatus: 'ok',
      ...(v.id > __APP_BUILD__ && (!state.next || state.next.id <= v.id) ? { next: v } : {}),
    })
  })().finally(() => { activeCheck = null })
  return activeCheck
}
async function htmlBuildId(): Promise<string | null> {
  try {
    const r = await fetchFresh(`${window.location.pathname}?t=${Date.now()}`)
    if (!r.ok) return null
    const m = (await r.text()).match(/<meta name="app-build" content="([^"]+)"/)
    return m ? m[1] : null
  } catch {
    return null
  }
}
function openLatest(id: string) {
  const u = new URL(window.location.href)
  u.searchParams.set('v', id)
  u.searchParams.set('t', String(Date.now()))
  window.location.replace(u.toString())
}

// 종의 「새로고침」 단추
export async function refreshToLatest(): Promise<void> {
  const next = state.next
  if (!next) return
  if (state.checking) return
  set({ checking: true, refreshError: null })
  const got = await htmlBuildId()
  if (got === null) {
    set({ checking: false, waiting: false, refreshError: '최신 화면을 불러오지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.' })
    return
  }
  if (got >= next.id) return openLatest(got)
  set({ checking: false, waiting: true })
}

let started = false
let waitTimer: number | undefined
// 앱 시작 때 한 번 부른다
export function startUpdateWatch(): void {
  if (started) return
  started = true
  dropVersionParam()
  if (import.meta.env.DEV) return
  let last = 0
  const check = async () => {
    if (Date.now() - last < 30 * 1000) return
    last = Date.now()
    await checkForUpdates()
  }
  void check()
  window.setInterval(() => void check(), 10 * 60 * 1000)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void check())
  window.addEventListener(LOGIN_EVENT, check)
  // 반영 중이면 15초마다 새 index.html을 다시 확인하고, 내려오면 저절로 새로고침(최대 10분)
  let tries = 0
  waitTimer = window.setInterval(async () => {
    if (!state.waiting || !state.next) return
    tries++
    const got = await htmlBuildId()
    if (got !== null && got >= state.next.id) return openLatest(got)
    if (tries >= 40) set({ waiting: false, refreshError: '최신 화면의 배포가 지연되고 있습니다. 잠시 후 업데이트를 다시 눌러 주세요.' })
  }, 15 * 1000)
  void waitTimer
}

export function useUpdateState(): UpdateState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )
}
