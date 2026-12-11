// 화면 전체 폭의 회색 탭 배경. 탭 버튼은 내용 크기를 유지하고, 넘치면 가로로 스크롤한다.
import type { ReactNode } from 'react'

export interface PillTabItem<K extends string> {
  key: K
  label: ReactNode
  badge?: ReactNode // 이름 옆 개수 등
  title?: string
}

interface Props<K extends string> {
  items: PillTabItem<K>[]
  value: K
  onChange: (key: K) => void
  className?: string
}

export default function PillTabs<K extends string>({ items, value, onChange, className = '' }: Props<K>) {
  const onIdx = items.findIndex((it) => it.key === value)
  return (
    <div
      role="tablist"
      className={`flex h-[38px] min-w-0 items-center gap-0.5 overflow-x-auto rounded-t-[10px] px-2 [background:var(--tabbar-bg,rgb(0_0_0/0.04))] w-full ${className}`}
    >
      {items.map((it, i) => {
        const on = i === onIdx
        return (
          <button
            key={it.key}
            type="button"
            role="tab"
            aria-selected={on}
            title={it.title ?? (typeof it.label === 'string' ? it.label : undefined)}
            onClick={() => onChange(it.key)}
            className={`relative flex h-[26px] cursor-pointer select-none items-center gap-1.5 rounded-[10px] px-[11px] text-[length:calc(13px*var(--ui-fs,1))] transition-colors ${
              on
                ? 'l1-tab-on flex-none font-semibold text-label'
                : `min-w-[44px] max-w-[240px] shrink-0 font-medium text-label-2 hover:bg-black/[0.06] hover:text-label ${i + 1 === onIdx ? '' : 'l1-tab-sep'}`
            }`}
          >
            <span className="min-w-0 truncate">{it.label}</span>
            {it.badge !== undefined && it.badge !== null && it.badge !== false && (
              <span className="shrink-0 text-[length:calc(12px*var(--ui-fs,1))] font-medium tabular-nums text-label-3">{it.badge}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}
