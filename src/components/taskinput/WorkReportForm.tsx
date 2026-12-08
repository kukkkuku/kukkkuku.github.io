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
  const commonCols=['W','X','Y','Z','AA','AB','S','T','U','V']
  function fieldPatch(col:string,value:string):Record<string,string>{
    return {...(['W','X'].includes(col)?{Y:''}:{}),...(col==='Z'?(value==='만족도'?{AA:'점',AB:'100'}:value==='달성률'?{AA:'%',AB:'100'}:{AA:'',AB:''}):{}),[col]:value}
  }
  function ow(col:string,value:string){
    const patch=fieldPatch(col,value)
    onChange({...row,ow:{...row.ow,...patch},...(commonCols.includes(col)?{peopleInfo:Object.fromEntries(Object.entries(row.peopleInfo??{}).map(([name,info])=>[name,{...info,...patch}]))}:{})})
  }
  function personInfo(name:string){return reportPersonDefaults({...members.find(p=>p.name===name)?.info,L:row.ow?.L??'디자인연구소',M:row.ow?.M??'',...Object.fromEntries(commonCols.filter(col=>row.ow?.[col]!==undefined).map(col=>[col,row.ow![col]])),...row.peopleInfo?.[name]})}
  function changePerson(name:string,col:string,value:string){
    const info:Record<string,string>={...personInfo(name),...fieldPatch(col,value)}
    onChange({...row,peopleInfo:{...row.peopleInfo,[name]:info}})
  }
  function togglePerson(p:ReportPerson){
    onChange({...row,assignees:(names.includes(p.name)?names.filter(n=>n!==p.name):[...names,p.name]).join(', '),peopleInfo:{...row.peopleInfo,[p.name]:reportPersonDefaults({...p.info,L:row.ow?.L??'디자인연구소',M:row.ow?.M??'',...Object.fromEntries(commonCols.filter(col=>row.ow?.[col]!==undefined).map(col=>[col,row.ow![col]])),...row.peopleInfo?.[p.name]})}})
  }
  function reorder(from:string,to:string){
    if(!names.includes(from)||!names.includes(to)||from===to)return
    const next=names.filter(n=>n!==from);next.splice(names.indexOf(to),0,from)
    onChange({...row,assignees:next.join(', ')})
  }
  function organization(col:string,value:string){
    onChange({...row,ow:{...row.ow,[col]:value},peopleInfo:Object.fromEntries(Object.entries(row.peopleInfo??{}).map(([name,info])=>[name,{...info,[col]:value}]))})
  }
  return <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
    <div className="min-w-0 space-y-5">
      <p className="text-sm text-label-2">{row.category} / {row.group} · {row.type||'분류 미입력'}</p>
      <label className="block text-sm text-label-2">업무명<textarea aria-label="업무명" rows={2} value={row.task} onChange={e=>onChange({...row,task:e.target.value})} className="mt-1 w-full rounded-control border border-separator p-2 text-sm text-label"/></label>
      <section className="grid grid-cols-3 gap-3"><label className="text-sm text-label-2">구분<Select aria-label="업무 구분" className={selectClass} value={row.area} onChange={e=>onChange({...row,area:e.target.value})}><option value="">선택</option>{['브랜드디자인','제품디자인','SW디자인','ESG과제'].map(value=><option key={value} value={value}>{value}</option>)}</Select></label><label className="text-sm text-label-2">본부/공통<input aria-label="본부/공통" readOnly value="본부" className={field}/></label><label className="text-sm text-label-2">과제 분류<Select aria-label="과제 분류" className={selectClass} value={row.type} onChange={e=>onChange({...row,type:e.target.value})}><option value="">선택</option>{['과제','일반','일상'].map(value=><option key={value} value={value}>{value}</option>)}</Select></label></section>
      <section><h4 className="mb-2 text-sm font-medium">실행조직</h4><div className="grid grid-cols-3 gap-3">
        <label className="text-sm text-label-2">본부<input aria-label="실행조직 본부" className={field} value={row.ow?.L??'디자인연구소'} onChange={e=>organization('L',e.target.value)}/></label>
        <div><label className="text-sm text-label-2">실<Select aria-label="실행조직 실" className={selectClass} value={customOffice?'__custom':row.ow?.M??''} onChange={e=>{if(e.target.value==='__custom'){setCustomOffice(true);organization('M','')}else{setCustomOffice(false);organization('M',e.target.value)}}}><option value="">실 선택</option>{offices.map(value=><option key={value} value={value}>{value}</option>)}<option value="__custom">+ 추가</option></Select></label>{customOffice&&<input autoFocus aria-label="실 직접 입력" onBlur={rememberOffice} className={field} placeholder="실 이름" value={row.ow?.M??''} onChange={e=>organization('M',e.target.value)}/>}</div>
        <label className="text-sm text-label-2">담당팀<Select aria-label="담당팀 선택" value={row.team?normalizeReportTeam(row.team):''} onChange={e=>onChange({...row,team:teamNames.get(e.target.value)??'',assignees:'',peopleInfo:{}})} className={selectClass}><option value="">팀 선택</option>{[...teamNames].map(([key,name])=><option key={key} value={key}>{name}</option>)}</Select></label>
      </div></section>
      <section><h4 className="mb-2 text-sm font-medium">업무정보</h4><div className="grid grid-cols-3 gap-3">{([['I','난이도',['상','중','하']],['J','중요도',['상','중','하']],['K','신규/개선',['신규','개선']]] as const).map(([col,label,options])=><label key={col} className="text-sm text-label-2">{label}<Select aria-label={`업무 ${label}`} className={selectClass} value={row.ow?.[col]??''} onChange={e=>ow(col,e.target.value)}><option value="">선택</option>{options.map(value=><option key={value} value={value}>{value}</option>)}</Select></label>)}</div></section>
      <section><h4 className="mb-2 text-sm font-medium">계획·실적 일정</h4><div className="grid grid-cols-3 gap-3">{REPORT_DATES.map(([key,label])=><div key={key}><p className="mb-1 text-sm text-label-2">{label}</p><DatePicker ariaLabel={label} value={row[key]} onChange={value=>onChange({...row,[key]:value})} className="w-full" placeholder="날짜 선택"/>{key!=='planStart'&&key!=='actualStart'&&<div className="mt-1 flex gap-0.5 whitespace-nowrap">{[1,2,3,6,9,12].map(months=><button type="button" key={months} title={`${key.startsWith('plan')?'착수 계획':'착수 실적'} 기준 ${months}개월 후`} aria-label={`${label} +${months}m`} disabled={!/^\d{4}-\d{2}-\d{2}$/.test(row[key.startsWith('plan')?'planStart':'actualStart'])} onClick={()=>onChange({...row,[key]:addReportMonths(row[key.startsWith('plan')?'planStart':'actualStart'],months)})} className="rounded border border-separator min-w-0 flex-1 px-0.5 py-1 text-[11px] text-label-2 disabled:opacity-30">+{months}m</button>)}</div>}{row[key]&&!/^\d{4}-\d{2}-\d{2}$/.test(row[key])&&<p className="mt-1 text-xs text-label-2">원본: {row[key]}</p>}</div>)}</div></section>
      <section className="rounded-control border border-separator p-3"><h4 className="text-sm font-semibold">공통 입력</h4><p className="mt-1 text-xs text-label-2">변경한 항목은 모든 담당자에게 적용됩니다. 오른쪽에서 개별 수정할 수 있습니다.</p><div className="mt-4 space-y-4">
        <ReportHours info={row.ow??{}} onChange={ow}/>
        {template?.fields?.includes('Z')&&<ReportMetric info={row.ow??{}} onChange={ow} template={template}/>}
        <ReportReasons info={row.ow??{}} onChange={ow}/>
      </div></section>
    </div>
    <section className="min-w-0 rounded-card border border-separator bg-black/[0.015] p-4 lg:sticky lg:top-0">
      <h4 className="text-sm font-semibold">업무 수행 담당자</h4><p className="mt-1 text-xs text-label-2">뱃지를 끌어 출력 순서를 바꿀 수 있습니다.</p>
      <div role="list" aria-label="담당자 순서" className="mt-3 flex min-h-10 flex-wrap gap-1.5">{names.map(name=><div role="listitem" key={name} draggable tabIndex={0} aria-label={`${name} 담당자 뱃지`} onDragStart={e=>{dragged.current=name;e.dataTransfer.setData('text/plain',name);e.dataTransfer.effectAllowed='move'}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();reorder(e.dataTransfer.getData('text/plain')||dragged.current,name)}} onKeyDown={e=>{if(e.altKey&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();const at=names.indexOf(name)+(e.key==='ArrowLeft'?-1:1);if(names[at])reorder(name,names[at])}}} className="flex cursor-grab items-center gap-1 rounded-full bg-sky-50 px-2 py-1 text-sm text-sky-800"><GripVertical size={12}/><span>{name}</span><button type="button" aria-label={`${name} 해제`} onClick={()=>onChange({...row,assignees:names.filter(n=>n!==name).join(', ')})}><X size={12}/></button></div>)}<button type="button" aria-expanded={peopleOpen} onClick={()=>setPeopleOpen(!peopleOpen)} disabled={!row.team} className="rounded-full border border-separator bg-white px-2.5 py-1 text-sm text-label-2 disabled:opacity-40">+ 담당자 선택</button></div>
      {peopleOpen&&<div className="mt-2 flex flex-wrap gap-1.5 rounded-control border border-separator bg-white p-2">{members.filter(p=>!names.includes(p.name)).map(p=><button type="button" key={p.name} aria-pressed={names.includes(p.name)} onClick={()=>togglePerson(p)} className={names.includes(p.name)?'rounded-full bg-sky-50 px-2.5 py-1 text-sm text-sky-800':'rounded-full border border-separator px-2.5 py-1 text-sm text-label-2'}>{p.name}</button>)}{members.length>0&&members.every(p=>names.includes(p.name))&&<span className="text-xs text-label-2">모든 팀원이 선택되었습니다.</span>}{!members.length&&<span className="text-xs text-label-2">이 팀의 명단이 없습니다. 권한 시트의 팀명을 확인해 주세요.</span>}<button type="button" onClick={()=>setPeopleOpen(false)} className="ml-auto px-2 text-sm text-accent">완료</button></div>}
      <div className="mt-3 space-y-3">{names.map(name=>{const info=personInfo(name);return <div key={name} data-person={name} className="rounded-control border border-separator bg-white p-3 text-sm"><div className="flex flex-wrap items-center gap-2"><strong>{name}</strong><input aria-label={`${name} 직급`} title="직급" placeholder="직급" className="h-7 w-16 rounded border border-transparent bg-transparent px-1 text-xs text-label-2 hover:border-separator focus:border-accent" value={info.P??''} onChange={e=>changePerson(name,'P',e.target.value)}/><input aria-label={`${name} 직책`} title="직책" placeholder="직책" className="h-7 w-20 rounded border border-transparent bg-transparent px-1 text-xs text-label-2 hover:border-separator focus:border-accent" value={info.Q??'팀원'} onChange={e=>{const next:Record<string,string>={...info,Q:e.target.value};next.R=/팀장|실장|연구소장/.test(next.Q)?'점검':'수행';onChange({...row,peopleInfo:{...row.peopleInfo,[name]:next}})}}/><div className="ml-auto flex gap-1">{['수행','점검'].map(value=><button type="button" key={value} aria-label={`${name} ${value}`} aria-pressed={info.R===value} onClick={()=>changePerson(name,'R',value)} className={info.R===value?'rounded-control border border-accent bg-accent-soft px-2 py-1 text-accent':'rounded-control border border-separator px-2 py-1 text-label-2'}>{value}</button>)}</div></div>
        <div className="mt-3 space-y-3"><ReportHours prefix={name} info={info} onChange={(col,value)=>changePerson(name,col,value)}/>{template?.fields?.includes('Z')&&<ReportMetric prefix={name} info={info} onChange={(col,value)=>changePerson(name,col,value)} template={template}/>}<ReportReasons prefix={name} info={info} onChange={(col,value)=>changePerson(name,col,value)}/></div>
      </div>})}</div>
      <div className="mt-3 rounded-control border border-dashed border-separator p-3 text-sm"><div className="flex justify-between"><span>김의석 · 연구소장</span><span>점검</span></div><p className="mt-1 text-xs text-label-2">디자인연구소 · 과제 마지막 행에 자동 추가</p></div>
    </section>
  </div>
}
function ReportHours({info,onChange,prefix=''}:{info:Record<string,string>;onChange:(col:string,value:string)=>void;prefix?:string}){
  return <div className="grid grid-cols-3 gap-3">{[['W',prefix?'시간 (h)':'단위업무시간 (h)'],['X','반복 횟수']].map(([col,label])=><label key={col} className="text-xs text-label-2">{label}<input aria-label={`${prefix?prefix+' ':''}${label}`} className={field} type="number" min="0" step="any" value={info[col]??''} onChange={e=>onChange(col,e.target.value)}/></label>)}<div className="text-xs text-label-2">연간소요시간 (h)<p className="mt-2 text-sm text-label">{info.W?.trim()&&info.X?.trim()?Number(info.W)*Number(info.X):'—'}</p></div></div>
}
function ReportMetric({info,onChange,template,prefix=''}:{info:Record<string,string>;onChange:(col:string,value:string)=>void;template:ReportTemplate;prefix?:string}){
  const [custom,setCustom]=useState(false)
  const label=(text:string)=>`${prefix?prefix+' ':''}${text}`
  return <div className="grid grid-cols-3 gap-3"><div><label className="text-xs text-label-2">성과지표<Select aria-label={label('성과지표')} value={custom?'__custom':info.Z??'적기완료'} onChange={e=>{if(e.target.value==='__custom'){setCustom(true);onChange('Z','')}else{setCustom(false);onChange('Z',e.target.value)}}} className={selectClass}>{[...new Set(['적기완료','만족도','달성률',...(info.Z?[info.Z]:[])])].map(value=><option key={value} value={value}>{value}</option>)}<option value="__custom">+ 직접 입력</option></Select></label>{custom&&<input autoFocus aria-label={label('성과지표 직접 입력')} className={field} value={info.Z??''} onChange={e=>onChange('Z',e.target.value)}/>}</div>{template.fields?.includes('AA')&&<label className="text-xs text-label-2">단위<input aria-label={label('단위')} className={field} value={info.AA??''} onChange={e=>onChange('AA',e.target.value)}/></label>}{template.fields?.includes('AB')&&<label className="text-xs text-label-2">연간 목표<input aria-label={label('연간 목표')} className={field} type="number" min="0" step="any" value={info.AB??''} onChange={e=>onChange('AB',e.target.value)}/></label>}</div>
}
function ReportReasons({info,onChange,prefix=''}:{info:Record<string,string>;onChange:(col:string,value:string)=>void;prefix?:string}){
  return <div><p className="mb-2 text-xs text-label-2">업무배정사유</p><div className="flex flex-wrap gap-2">{REASON_COLS.map(([col,label])=><button type="button" key={col} aria-label={`${prefix?prefix+' ':''}업무배정사유 ${label}`} aria-pressed={!!info[col]} className="rounded-control border border-separator px-2.5 py-1.5 text-sm" onClick={()=>onChange(col,info[col]?'':'○')}>{info[col]?'○':'—'} {label}</button>)}</div></div>
}
export function addReportMonths(value:string,months:number):string{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return ''
  const [year,month,day]=value.split('-').map(Number)
  const target=new Date(Date.UTC(year,month-1+months,1))
  const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate()
  target.setUTCDate(Math.min(day,last))
  return target.toISOString().slice(0,10)
}
