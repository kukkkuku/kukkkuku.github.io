import { useEffect, useRef, useState } from 'react'
import { checkForUpdates, refreshToLatest, useUpdateState } from '../utils/appUpdate'

export default function AppVersion({ compact = false, align = 'right' }: { compact?: boolean; align?: 'left' | 'right' }) {
  const update = useUpdateState()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const newer = !!update.next
  const verified = update.checkStatus === 'ok' && update.latest?.id === __APP_BUILD__
  const applying = update.checking || update.waiting
  const label = update.refreshError ? '업데이트 실패' : applying ? '업데이트 적용 중' : newer ? '업데이트 필요' : update.checkStatus === 'checking' ? '확인 중' : verified ? '최신' : update.checkStatus === 'error' ? '확인 실패' : update.latest ? '배포 확인 중' : '확인 전'
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', key) }
  }, [open])
  return <div ref={ref} className={`relative flex shrink-0 items-center gap-1 ${compact ? 'max-w-[108px] flex-wrap text-[10px]' : 'text-xs'}`}>
    <button type="button" aria-expanded={open} aria-label={`현재 버전 v${__APP_VERSION__} · ${label}`} className={`rounded-control ${compact ? 'px-1' : 'px-2'} py-1.5 hover:bg-black/[0.04] ${newer ? 'text-accent' : 'text-label-2'}`} onClick={() => { setOpen(!open); if (!open) void checkForUpdates() }}>
      v{__APP_VERSION__}<span className={`${compact ? 'sr-only' : 'ml-1.5'} ${verified ? 'text-emerald-700' : ''}`}>· {label}</span>
    </button>
    {newer && <button type="button" className="rounded-control bg-accent px-2.5 py-1.5 font-medium text-white disabled:opacity-60" disabled={update.checking} onClick={() => void refreshToLatest()} aria-label={update.refreshError ? '업데이트 다시 시도' : '최신 버전으로 업데이트'} title={update.next?.version ? `v${update.next.version} 적용` : '최신 버전 적용'}>
      {update.refreshError ? '다시 시도' : applying ? '적용 중…' : '업데이트'}
    </button>}
    {update.refreshError && <span role="status" className="max-w-[200px] text-danger">{update.refreshError}</span>}
    {open && <div className={`mac-pop absolute ${align === 'left' ? 'left-0' : 'right-0'} top-9 z-50 w-[280px] space-y-3 p-3 text-xs text-label}`} role="dialog" aria-label="앱 버전 정보">
      <div className="flex justify-between"><span className="text-label-2">현재 열린 버전</span><strong>v{__APP_VERSION__}</strong></div>
      <div className="flex justify-between"><span className="text-label-2">최신 배포 버전</span><strong>{update.latest?.version ? `v${update.latest.version}` : '확인되지 않음'}</strong></div>
      <p className="text-label-2">{update.checkStatus === 'error' ? '최신 버전을 확인하지 못했습니다. 연결 상태를 확인하고 다시 확인해 주세요.' : verified ? '최신 버전이 적용되어 있습니다. 새로고침하지 않아도 됩니다.' : newer ? '이 화면은 이전 버전입니다. 아래 버튼으로 최신 버전을 열어 주세요.' : '배포 상태를 확인하고 있습니다.'}</p>
      {applying && <p role="status" className="text-accent">최신 화면을 준비하고 있습니다. 준비되면 자동으로 열립니다.</p>}
      {update.checkedAt && <p className="text-label-3">마지막 확인 {new Date(update.checkedAt).toLocaleTimeString('ko-KR')}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-control border border-separator px-2 py-1.5 disabled:opacity-50" disabled={update.checkStatus === 'checking'} onClick={() => void checkForUpdates()}>버전 확인</button>
        {newer && <button type="button" className="rounded-control bg-accent px-2 py-1.5 text-white disabled:opacity-50" disabled={update.checking} onClick={() => void refreshToLatest()}>{update.waiting ? '다시 열기' : '최신 버전 열기'}</button>}
      </div>
    </div>}
  </div>
}
