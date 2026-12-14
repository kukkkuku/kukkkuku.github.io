// 날짜 입력(입사일·면담일 등). 버튼을 누르면 앱 공통 달력(grid/DatePopup)이 뜬다 --
// 표의 날짜 칸과 같은 달력이다(docs/DESIGN-SYSTEM.md). 값은 'YYYY-MM-DD'.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Calendar } from 'lucide-react'
import DatePopup from './grid/DatePopup'
import { icSm } from './ui/icon'

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export default function DatePicker({
  value,
  onChange,
  placeholder = '선택',
  className,
  ariaLabel,
  clearable = true,
  portal = false,
  initialViewDate,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
  ariaLabel?: string
  clearable?: boolean
  portal?:boolean
  initialViewDate?:string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const popupRef=useRef<HTMLDivElement>(null)
  const [position,setPosition]=useState<{left:number;top:number}|null>(null)
  useLayoutEffect(()=>{
    if(!open||!portal)return
    const place=()=>{const anchor=ref.current?.getBoundingClientRect(),popup=popupRef.current?.getBoundingClientRect();if(!anchor||!popup)return;setPosition({left:Math.max(8,Math.min(anchor.left,window.innerWidth-popup.width-8)),top:Math.max(8,anchor.bottom+popup.height+6<=window.innerHeight-8?anchor.bottom+6:anchor.top-popup.height-6)})}
    place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true)
    return ()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true)}
  },[open,portal])
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)&&!popupRef.current?.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const label = m ? `${m[1]}.${pad2(Number(m[2]))}.${pad2(Number(m[3]))}` : placeholder
  const popup=<div ref={popupRef} data-datepicker-popup className={portal?'mac-pop fixed z-[200] max-h-[calc(100dvh-16px)] overflow-auto':'mac-pop absolute left-0 top-full z-30 mt-1.5'} style={portal?{left:position?.left??0,top:position?.top??0,visibility:position?'visible':'hidden'}:undefined}><DatePopup value={value} initialViewDate={initialViewDate} onPick={iso=>{onChange(iso);setOpen(false)}} onClear={clearable?()=>{onChange('');setOpen(false)}:undefined}/></div>

  return (
    <div className={`relative inline-block shrink-0 ${className ?? ''}`} ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={ariaLabel}
        className={`flex h-8 w-full items-center gap-1.5 rounded-[18px] border border-[#ececef] bg-white px-3 text-[length:calc(13px*var(--ui-fs,1))] shadow-[0_3px_7px_rgba(0,0,0,0.05)] hover:bg-[#FAFAFA] ${
          m ? 'text-label' : 'text-label-3'
        } ${open ? 'shadow-focus' : ''}`}
      >
        <Calendar {...icSm} className="shrink-0 text-label-2" />
        <span className="truncate tabular-nums">{label}</span>
      </button>
      {open&&(portal?createPortal(popup,document.body):popup)}
    </div>
  )
}
