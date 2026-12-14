// 가운데 작은 창(팝업) 틀: 제목 · ✕ · 본문 · 아래 버튼 줄. Esc · 바깥 누르면 닫힘(busy면 안 닫힘)
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import IconButton from '../IconButton'
import { ic } from './icon'

let openModals = 0
let originalBodyOverflow = ''

const WIDTH = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-4xl', xl: 'max-w-7xl', report: 'max-w-[1600px]', 'report-form':'max-w-[1120px]' } as const

export default function Modal({
  title,
  sub,
  onClose,
  footer,
  children,
  size = 'sm',
  busy,
}: {
  title: ReactNode
  sub?: ReactNode
  onClose: () => void
  footer?: ReactNode
  children: ReactNode
  size?: keyof typeof WIDTH
  busy?: boolean
}) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if(openModals++===0){originalBodyOverflow=document.body.style.overflow;document.body.style.overflow='hidden'}
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null
    dialogRef.current?.focus({preventScroll:true})
    const overlay=overlayRef.current
    const wheel=(e:WheelEvent)=>{
      let node=e.target instanceof Element?e.target:null
      while(node&&node!==overlay){
        if(node instanceof HTMLElement){
          const style=getComputedStyle(node)
          if(/auto|scroll/.test(style.overflowY)&&((e.deltaY<0&&node.scrollTop>0)||(e.deltaY>0&&node.scrollTop+node.clientHeight<node.scrollHeight-1)))return
        }
        node=node.parentElement
      }
      e.preventDefault()
    }
    overlay?.addEventListener('wheel',wheel,{passive:false})
    return ()=>{overlay?.removeEventListener('wheel',wheel);if(--openModals===0)document.body.style.overflow=originalBodyOverflow;previous?.focus({preventScroll:true})}
  },[])
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [busy, onClose])
  return createPortal(
    <div ref={overlayRef} className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div ref={dialogRef} role="dialog" aria-modal="true" tabIndex={-1} className={`flex max-h-[94dvh] w-full ${WIDTH[size]} ${size==='report-form'?'h-[min(86dvh,920px)]':''} flex-col overflow-hidden rounded-[var(--r-dialog)] outline-none bg-white shadow-dialog`}>
        <div className={`flex shrink-0 items-start gap-3 pb-1 ${size==='report-form'?'px-4 pt-3':'px-5 pt-4'}`}>
          <div className="min-w-0 flex-1">
            <h3 className="text-[length:calc(16px*var(--ui-fs,1))] font-semibold text-label">{title}</h3>
            {sub && <p className="mt-0.5 text-[length:calc(13.5px*var(--ui-fs,1))] text-label-2">{sub}</p>}
          </div>
          <IconButton onClick={onClose} disabled={busy} aria-label="닫기" title="닫기">
            <X {...ic} />
          </IconButton>
        </div>
        <div data-modal-body className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${size==='report-form'?'px-4 py-2':'px-5 py-3'}`}>{children}</div>
        {footer && <div className={`flex shrink-0 items-center justify-end gap-2 border-t border-separator ${size==='report-form'?'px-4 py-2':'px-5 py-3'}`}>{footer}</div>}
      </div>
    </div>, document.body
  )
}
