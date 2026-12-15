import { useEffect, useRef, useState } from 'react'

// Save on leaving a cell, but never end a Korean IME composition with Enter.
// A late sheet refresh must not replace a newer local edit.
export default function MemberCellInput({value,placeholder,disabled,onSave,ariaLabel}:{value:string;placeholder?:string;disabled?:boolean;onSave:(v:string)=>void|Promise<boolean|void>;ariaLabel?:string}){
  const [draft,setDraft]=useState(value)
  const focused=useRef(false),composing=useRef(false),dirty=useRef(false)
  const pending=useRef<string|null>(null),latest=useRef(value),saved=useRef(value)
  saved.current=value
  useEffect(()=>{
    if(pending.current!==null&&value!==pending.current)return
    if(pending.current===value)pending.current=null
    if(focused.current&&dirty.current&&latest.current!==value)return
    latest.current=value;dirty.current=false;setDraft(value)
  },[value])
  function commit(){
    if(composing.current)return
    const text=latest.current.trim()
    if(text===saved.current||text===pending.current)return
    pending.current=text
    Promise.resolve(onSave(text)).then(ok=>{if(ok===false&&pending.current===text){pending.current=null;dirty.current=true}},()=>{if(pending.current===text){pending.current=null;dirty.current=true}})
  }
  return <input aria-label={ariaLabel} value={draft} disabled={disabled}
    onFocus={()=>{focused.current=true}}
    onChange={e=>{latest.current=e.target.value;dirty.current=true;setDraft(e.target.value)}}
    onCompositionStart={()=>{composing.current=true}}
    onCompositionEnd={e=>{composing.current=false;latest.current=e.currentTarget.value;dirty.current=true;setDraft(e.currentTarget.value);if(!focused.current)commit()}}
    onBlur={()=>{focused.current=false;commit()}}
    onKeyDown={e=>{if(e.key==='Enter'&&!composing.current&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();e.currentTarget.blur()}if(e.key==='Escape'&&!composing.current){latest.current=saved.current;dirty.current=false;setDraft(saved.current);e.currentTarget.blur()}}}
    placeholder={placeholder}
    className="-mx-[7px] -my-1 h-6 w-[calc(100%+14px)] min-w-[90px] rounded-control border border-transparent bg-transparent px-1.5 text-[length:calc(14px*var(--ui-fs,1))] text-inherit outline-none hover:border-hairline focus:border-accent focus:bg-white"/>
}
