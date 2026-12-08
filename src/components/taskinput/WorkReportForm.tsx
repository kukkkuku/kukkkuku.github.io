import { accountScope } from '../../utils/accountScope'
import { useRef, useState } from 'react'
import { GripVertical, X } from 'lucide-react'
import Select from '../ui/Select'
import DatePicker from '../DatePicker'
import { REASON_COLS, reportPersonDefaults } from '../../utils/workReportDefaults'
import { normalizeReportTeam, splitReportPeople, type WorkReportRow } from '../../utils/workReport'
import { canonicalReportTeam } from '../../utils/reportTeams'
import type { ReportPerson, ReportTemplate } from '../../utils/workReportExcel'

export const REPORT_DATES = [['planStart','착수 계획'],['planMid','중간 계획'],['planEnd','완료 계획'],['actualStart','착수 실적'],['actualMid','중간 실적'],['actualEnd','완료 실적']] as const
const field='mt-1 h-8 w-full rounded-control border border-separator bg-white px-2.5 text-sm text-label'
const selectClass='mt-1 h-8 w-full px-2.5 text-left [&>span]:text-left'
export default function WorkReportForm({row,onChange,people,template}:{row:WorkReportRow;onChange:(r:WorkReportRow)=>void;people:ReportPerson[];template:ReportTemplate|null}){
  const [peopleOpen,setPeopleOpen]=useState(false)
  const [customMetric,setCustomMetric]=useState(false)
  const [customOffice,setCustomOffice]=useState(false)
  const officeKey=`work-report-offices:${accountScope()}`
  const [extraOffices,setExtraOffices]=useState<string[]>(()=>{try{const value=JSON.parse(localStorage.getItem(officeKey)??'[]');return Array.isArray(value)?value.filter((v:unknown)=>typeof v==='string'):[]}catch{return []}})
  function rememberOffice(){const value=row.ow?.M?.trim();if(!value)return;const next=[...new Set([...extraOffices,value])];setExtraOffices(next);try{localStorage.setItem(officeKey,JSON.stringify(next))}catch{/* 작성 행의 값은 그대로 유지한다. */}}

  const dragged=useRef('')
  const teamNames=new Map(people.map(p=>[normalizeReportTeam(p.team),canonicalReportTeam(p.team)]))
  if(row.team.trim())teamNames.set(normalizeReportTeam(row.team),canonicalReportTeam(row.team))
  const members=people.filter(p=>normalizeReportTeam(p.team)===normalizeReportTeam(row.team))
  const names=splitReportPeople(row.assignees)
  const offices=[...new Set(['제품디자인실','UX디자인실',...extraOffices,...(row.ow?.M?[row.ow.M]:[])])]
  const ow=(col:string,value:string)=>onChange({...row,ow:{...row.ow,...(['W','X'].includes(col)?{Y:''}:{}),...(col==='Z'?(value==='만족도'?{AA:'점',AB:'100'}:value==='달성률'?{AA:'%',AB:'100'}:{AA:'',AB:''}):{}),[col]:value}})
  function personInfo(name:string){return reportPersonDefaults({...members.find(p=>p.name===name)?.info,L:row.ow?.L??'디자인연구소',M:row.ow?.M??'',...row.peopleInfo?.[name]})}
  function changePerson(name:string,col:string,value:string){
    const info:Record<string,string>={...personInfo(name),...(['W','X'].includes(col)?{Y:''}:{}),[col]:value}
    if(['W','X'].includes(col)&&!value.trim())delete info[col]
    onChange({...row,peopleInfo:{...row.peopleInfo,[name]:info}})
  }
  function togglePerson(p:ReportPerson){
    onChange({...row,assignees:(names.includes(p.name)?names.filter(n=>n!==p.name):[...names,p.name]).join(', '),peopleInfo:{...row.peopleInfo,[p.name]:reportPersonDefaults({...p.info,L:row.ow?.L??'디자인연구소',M:row.ow?.M??'',...Object.fromEntries(REASON_COLS.map(([col])=>[col,row.ow?.[col]??(['S','U'].includes(col)?'○':'')])),...row.peopleInfo?.[p.name]})}})
  }
  function reorder(from:string,to:string){
    if(!names.includes(from)||!names.includes(to)||from===to)return
    const next=names.filter(n=>n!==from);next.splice(names.indexOf(to),0,from)
    onChange({...row,assignees:next.join(', ')})
  }
  function organization(col:string,value:string){
    onChange({...row,ow:{...row.ow,[col]:value},peopleInfo:Object.fromEntries(Object.entries(row.peopleInfo??{}).map(([name,info])=>[name,{...info,[col]:value}]))})
  }
  return <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
    <div className="min-w-0 space-y-5">
      <p className="text-sm text-label-2">{row.category} / {row.group} · {row.type||'분류 미입력'}</p>
      <label className="block text-sm text-label-2">업무명<textarea aria-label="업무명" rows={2} value={row.task} onChange={e=>onChange({...row,task:e.target.value})} className="mt-1 w-full rounded-control border border-separator p-2 text-sm text-label"/></label>
      <section><h4 className="mb-2 text-sm font-medium">실행조직</h4><div className="grid grid-cols-2 gap-3">
        <label className="text-sm text-label-2">본부<input aria-label="실행조직 본부" className={field} value={row.ow?.L??'디자인연구소'} onChange={e=>organization('L',e.target.value)}/></label>
        <div><label className="text-sm text-label-2">실<Select aria-label="실행조직 실" className={selectClass} value={customOffice?'__custom':row.ow?.M??''} onChange={e=>{if(e.target.value==='__custom'){setCustomOffice(true);organization('M','')}else{setCustomOffice(false);organization('M',e.target.value)}}}><option value="">실 선택</option>{offices.map(value=><option key={value} value={value}>{value}</option>)}<option value="__custom">+ 추가</option></Select></label>{customOffice&&<input autoFocus aria-label="실 직접 입력" onBlur={rememberOffice} className={field} placeholder="실 이름" value={row.ow?.M??''} onChange={e=>organization('M',e.target.value)}/>}</div>
        <label className="col-span-2 text-sm text-label-2">담당팀<Select aria-label="담당팀 선택" value={row.team?normalizeReportTeam(row.team):''} onChange={e=>onChange({...row,team:teamNames.get(e.target.value)??'',assignees:'',peopleInfo:{}})} className={selectClass}><option value="">팀 선택</option>{[...teamNames].map(([key,name])=><option key={key} value={key}>{name}</option>)}</Select></label>
      </div></section>
      <section><h4 className="mb-2 text-sm font-medium">업무정보</h4><label className="block max-w-44 text-sm text-label-2">난이도<Select aria-label="업무 난이도" className={selectClass} value={row.ow?.I??''} onChange={e=>ow('I',e.target.value)}><option value="">선택</option>{['상','중','하'].map(value=><option key={value} value={value}>{value}</option>)}</Select></label></section>
      <section><h4 className="mb-2 text-sm font-medium">계획·실적 일정</h4><div className="grid grid-cols-3 gap-3">{REPORT_DATES.map(([key,label])=><div key={key}><p className="mb-1 text-sm text-label-2">{label}</p><DatePicker ariaLabel={label} value={row[key]} onChange={value=>onChange({...row,[key]:value})} className="w-full" placeholder="날짜 선택"/>{key!=='planStart'&&key!=='actualStart'&&<div className="mt-1 flex flex-wrap gap-1">{[1,2,3,6,9,12].map(months=><button type="button" key={months} title={`${key.startsWith('plan')?'착수 계획':'착수 실적'} 기준 ${months}개월 후`} aria-label={`${label} +${months}m`} disabled={!/^\d{4}-\d{2}-\d{2}$/.test(row[key.startsWith('plan')?'planStart':'actualStart'])} onClick={()=>onChange({...row,[key]:addReportMonths(row[key.startsWith('plan')?'planStart':'actualStart'],months)})} className="rounded border border-separator px-1 py-0.5 text-xs text-label-2 disabled:opacity-30">+{months}m</button>)}</div>}{row[key]&&!/^\d{4}-\d{2}-\d{2}$/.test(row[key])&&<p className="mt-1 text-xs text-label-2">원본: {row[key]}</p>}</div>)}</div></section>
      <details className="rounded-control border border-separator p-3"><summary className="cursor-pointer text-sm font-medium">추가 옵션 · 공통 공수 / 성과지표 / 배정사유</summary><div className="mt-4 space-y-4">
        <div><p className="mb-2 text-sm font-medium">공통 공수</p><div className="grid grid-cols-3 gap-3">{[['W','단위업무시간 (h)'],['X','반복 횟수']].map(([key,label])=><label key={key} className="text-sm text-label-2">{label}<input aria-label={label} className={field} type="number" min="0" step="any" value={row.ow?.[key]??''} onChange={e=>ow(key,e.target.value)}/></label>)}<div className="text-sm text-label-2">연간소요시간 (h)<p className="mt-2 text-label">{row.ow?.W?.trim()&&row.ow?.X?.trim()?Number(row.ow.W)*Number(row.ow.X):'—'}</p></div></div></div>
        {template?.fields?.includes('Z')&&<div className="grid grid-cols-3 gap-3"><div><label className="text-sm text-label-2">성과지표<Select aria-label="성과지표" value={customMetric?'__custom':row.ow?.Z??'적기완료'} onChange={e=>{if(e.target.value==='__custom'){setCustomMetric(true);ow('Z','')}else{setCustomMetric(false);ow('Z',e.target.value)}}} className={selectClass}>{[...new Set(['적기완료','만족도','달성률',...(row.ow?.Z?[row.ow.Z]:[])])].map(value=><option key={value} value={value}>{value}</option>)}<option value="__custom">+ 직접 입력</option></Select></label>{customMetric&&<input autoFocus aria-label="성과지표 직접 입력" className={field} value={row.ow?.Z??''} onChange={e=>ow('Z',e.target.value)}/>}</div>{template.fields.includes('AA')&&<label className="text-sm text-label-2">단위<input aria-label="단위" className={field} value={row.ow?.AA??''} onChange={e=>ow('AA',e.target.value)}/></label>}{template.fields.includes('AB')&&<label className="text-sm text-label-2">연간 목표<input aria-label="연간 목표" className={field} type="number" min="0" step="any" value={row.ow?.AB??''} onChange={e=>ow('AB',e.target.value)}/></label>}</div>}
        <div><p className="mb-2 text-sm font-medium">업무배정사유</p><div className="flex flex-wrap gap-2">{REASON_COLS.map(([col,label])=><button type="button" key={col} aria-label={`업무배정사유 ${label}`} aria-pressed={!!row.ow?.[col]} className="rounded-control border border-separator px-3 py-1.5 text-sm" onClick={()=>{const value=row.ow?.[col]?'':'○';onChange({...row,ow:{...row.ow,[col]:value},peopleInfo:Object.fromEntries(Object.entries(row.peopleInfo??{}).map(([name,info])=>[name,{...info,[col]:value}]))})}}>{row.ow?.[col]?'○':'—'} {label}</button>)}</div></div>
      </div></details>
    </div>
    <section className="min-w-0 rounded-card border border-separator bg-black/[0.015] p-4 lg:sticky lg:top-0">
      <h4 className="text-sm font-semibold">업무 수행 담당자</h4><p className="mt-1 text-xs text-label-2">뱃지를 끌어 출력 순서를 바꿀 수 있습니다.</p>
      <div role="list" aria-label="담당자 순서" className="mt-3 flex min-h-10 flex-wrap gap-1.5">{names.map(name=><div role="listitem" key={name} draggable tabIndex={0} aria-label={`${name} 담당자 뱃지`} onDragStart={e=>{dragged.current=name;e.dataTransfer.setData('text/plain',name);e.dataTransfer.effectAllowed='move'}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();reorder(e.dataTransfer.getData('text/plain')||dragged.current,name)}} onKeyDown={e=>{if(e.altKey&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();const at=names.indexOf(name)+(e.key==='ArrowLeft'?-1:1);if(names[at])reorder(name,names[at])}}} className="flex cursor-grab items-center gap-1 rounded-full bg-sky-50 px-2 py-1 text-sm text-sky-800"><GripVertical size={12}/><span>{name}</span><button type="button" aria-label={`${name} 해제`} onClick={()=>onChange({...row,assignees:names.filter(n=>n!==name).join(', ')})}><X size={12}/></button></div>)}<button type="button" aria-expanded={peopleOpen} onClick={()=>setPeopleOpen(!peopleOpen)} disabled={!row.team} className="rounded-full border border-separator bg-white px-2.5 py-1 text-sm text-label-2 disabled:opacity-40">+ 담당자 선택</button></div>
      {peopleOpen&&<div className="mt-2 flex flex-wrap gap-1.5 rounded-control border border-separator bg-white p-2">{members.map(p=><button type="button" key={p.name} aria-pressed={names.includes(p.name)} onClick={()=>togglePerson(p)} className={names.includes(p.name)?'rounded-full bg-sky-50 px-2.5 py-1 text-sm text-sky-800':'rounded-full border border-separator px-2.5 py-1 text-sm text-label-2'}>{p.name}{names.includes(p.name)&&' ×'}</button>)}{!members.length&&<span className="text-xs text-label-2">이 팀의 명단이 없습니다. 권한 시트의 팀명을 확인해 주세요.</span>}<button type="button" onClick={()=>setPeopleOpen(false)} className="ml-auto px-2 text-sm text-accent">완료</button></div>}
      <div className="mt-3 space-y-3">{names.map(name=>{const info=personInfo(name);return <div key={name} className="rounded-control border border-separator bg-white p-3 text-sm"><div className="flex items-center gap-2"><strong className="flex-1">{name}</strong><div className="flex gap-1">{['수행','점검'].map(value=><button type="button" key={value} aria-label={`${name} ${value}`} aria-pressed={info.R===value} onClick={()=>changePerson(name,'R',value)} className={info.R===value?'rounded-control border border-accent bg-accent-soft px-2 py-1 text-accent':'rounded-control border border-separator px-2 py-1 text-label-2'}>{value}</button>)}</div></div>
        <div className="mt-2 grid grid-cols-2 gap-3"><label className="text-xs text-label-2">직급<input aria-label={`${name} 직급`} className={field} value={info.P??''} onChange={e=>changePerson(name,'P',e.target.value)}/></label><label className="text-xs text-label-2">직책<input aria-label={`${name} 직책`} className={field} value={info.Q??''} onChange={e=>{const next:Record<string,string>={...info,Q:e.target.value};next.R=/팀장|실장|연구소장/.test(next.Q)?'점검':'수행';onChange({...row,peopleInfo:{...row.peopleInfo,[name]:next}})}}/></label></div>
        <div className="mt-2 grid grid-cols-3 gap-3">{[['W','시간 (h)'],['X','반복 횟수']].map(([col,label])=><label key={col} className="text-xs text-label-2">{label}<input aria-label={`${name} ${label}`} className={field} type="number" min="0" step="any" placeholder={row.ow?.[col]||'공통값 사용'} value={row.peopleInfo?.[name]?.[col]??''} onChange={e=>changePerson(name,col,e.target.value)}/></label>)}<div className="text-xs text-label-2">연간 공수 (h)<p className="mt-2 text-sm text-label">{(info.W??row.ow?.W)?.trim()&&(info.X??row.ow?.X)?.trim()?Number(info.W??row.ow?.W)*Number(info.X??row.ow?.X):'—'}</p></div></div>
      </div>})}</div>
      <div className="mt-3 rounded-control border border-dashed border-separator p-3 text-sm"><div className="flex justify-between"><span>김의석 · 연구소장</span><span>점검</span></div><p className="mt-1 text-xs text-label-2">디자인연구소 · 과제 마지막 행에 자동 추가</p></div>
    </section>
  </div>
}
export function addReportMonths(value:string,months:number):string{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return ''
  const [year,month,day]=value.split('-').map(Number)
  const target=new Date(Date.UTC(year,month-1+months,1))
  const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate()
  target.setUTCDate(Math.min(day,last))
  return target.toISOString().slice(0,10)
}
