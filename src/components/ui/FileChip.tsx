import { FileText, X } from 'lucide-react'

export default function FileChip({name,onRemove,disabled=false,removeLabel}:{name:string;onRemove:()=>void;disabled?:boolean;removeLabel?:string}) {
  return <span className="inline-flex h-8 max-w-56 min-w-0 items-center gap-1.5 rounded-full border border-separator bg-subtle pl-2.5 pr-1 text-xs text-label-2" title={name}>
    <FileText size={14} className="shrink-0"/>
    <span className="truncate">{name}</span>
    <button type="button" aria-label={removeLabel??`${name} 삭제`} title={`${name} 삭제`} disabled={disabled} onClick={onRemove} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full hover:bg-black/[0.07] hover:text-label focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"><X size={13}/></button>
  </span>
}
