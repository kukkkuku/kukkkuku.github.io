// 표의 현재 화면 위치부터 보이는 화면 아래까지 사용한다.
// 머리·도구 줄·사이드바가 바뀌거나 글꼴이 늦게 로드돼도 다시 계산한다.
import { useLayoutEffect, useState } from 'react'

export function availableTableHeight(top: number, viewportHeight: number, bottomGap: number, viewportTop = 0): number {
  return Math.max(0, Math.floor(viewportTop + viewportHeight - Math.max(viewportTop, top) - bottomGap))
}

export function useFitHeight(bottomGap: number) {
  const [el, setEl] = useState<HTMLElement | null>(null)
  const [h, setH] = useState<number | undefined>(undefined)
  useLayoutEffect(() => {
    if (!el) return
    let frame: number | null = null
    let disposed = false
    const update = () => {
      frame = null
      if (disposed) return
      const viewport = window.visualViewport
      const next = availableTableHeight(el.getBoundingClientRect().top, viewport?.height ?? window.innerHeight, bottomGap, viewport?.offsetTop ?? 0)
      setH((prev) => prev === next ? prev : next)
    }
    const schedule = () => {
      if (!disposed && frame === null) frame = window.requestAnimationFrame(update)
    }
    update()
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, { passive: true })
    window.visualViewport?.addEventListener('resize', schedule)
    window.visualViewport?.addEventListener('scroll', schedule)
    // 부모 높이가 그대로여도 앞선 형제 요소의 높이에 따라 표 위치가 바뀐다.
    const ro = new ResizeObserver(schedule)
    for (let node: HTMLElement | null = el; node; node = node.parentElement) {
      ro.observe(node)
      for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) ro.observe(sibling)
    }
    void document.fonts?.ready.then(schedule)
    return () => {
      disposed = true
      if (frame !== null) window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule)
      window.visualViewport?.removeEventListener('resize', schedule)
      window.visualViewport?.removeEventListener('scroll', schedule)
      ro.disconnect()
    }
  }, [el, bottomGap])
  return [setEl, h] as const
}
