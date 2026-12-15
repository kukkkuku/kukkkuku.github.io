import { reportOfficeForTeam, reportTeamAssignees } from '../../utils/reportAssignments'
import { reportReviewersFor, REVIEWER_NAMES } from '../../utils/reportReviewerRows'
import { findReportPerson } from '../../utils/reportDirectors'
import type { ReportFileKind } from '../../utils/workReportAnnual'
import { accountScope } from '../../utils/accountScope'
import { Fragment, useRef, useState, type ReactNode } from 'react'
import { GripVertical, X, ChevronRight } from 'lucide-react'
import Select from '../ui/Select'
import DatePicker from '../DatePicker'
import { REASON_COLS, reportPersonDefaults } from '../../utils/workReportDefaults'
import { normalizeReportTeam, splitReportPeople, type WorkReportRow } from '../../utils/workReport'
import { canonicalReportTeam } from '../../utils/reportTeams'
import type { ReportPerson, ReportTemplate } from '../../utils/workReportExcel'

export const REPORT_DATES = [['planStart','착수 계획'],['planMid','중간 계획'],['planEnd','완료 계획'],['actualStart','착수 실적'],['actualMid','중간 실적'],['actualEnd','완료 실적']] as const
const field='h-7 w-full rounded-control border border-separator bg-white px-2.5 text-sm text-label'
const selectClass='h-7 w-full px-2.5 text-left [&>span]:text-left'
export default function WorkReportForm({row,onChange,people,template,fileKind='plan'}:{fileKind?:ReportFileKind;row:WorkReportRow;onChange:(r:WorkReportRow)=>void;people:ReportPerson[];template:ReportTemplate|null}){
  const [peopleOpen,setPeopleOpen]=useState(false)
  const [openPerson,setOpenPerson]=useState<string|null>(null)
  const [pickerTeam,setPickerTeam]=useState(normalizeReportTeam(row.team))
  const [personQuery,setPersonQuery]=useState('')
  const [customOffice,setCustomOffice]=useState(false)
  const officeKey=`work-report-offices:${accountScope()}`
  const [extraOffices,setExtraOffices]=useState<string[]>(()=>{try{const value=JSON.parse(localStorage.getItem(officeKey)??'[]');return Array.isArray(value)?value.filter((v:unknown)=>typeof v==='string'):[]}catch{return []}})
  function rememberOffice(){const value=row.ow?.M?.trim();if(!value)return;const next=[...new Set([...extraOffices,value])];setExtraOffices(next);try{localStorage.setItem(officeKey,JSON.stringify(next))}catch{/* 작성 행의 값은 그대로 유지한다. */}}

  const dragged=useRef('')
  const teamNames=new Map(people.map(p=>[normalizeReportTeam(p.team),canonicalReportTeam(p.team)]))
  if(row.team.trim())teamNames.set(normalizeReportTeam(row.team),canonicalReportTeam(row.team))
  const names=splitReportPeople(row.assignees)
  const reviewerKind=(name:string)=>Object.entries(REVIEWER_NAMES).find(([,value])=>value===name)?.[0] as 'officeHead'|'director'|undefined
  const visibleNames=[...names.filter(name=>!reviewerKind(name)),...(['officeHead','director'] as const).filter(kind=>reportReviewersFor(row)[kind]).map(kind=>REVIEWER_NAMES[kind])]
  const candidates=people.filter(p=>(!pickerTeam||normalizeReportTeam(p.team)===pickerTeam)&&!names.includes(p.name)&&`${p.name} ${p.team}`.toLocaleLowerCase().includes(personQuery.trim().toLocaleLowerCase()))
  const offices=[...new Set(['제품디자인실','UX디자인실',...extraOffices,...(row.ow?.M?[row.ow.M]:[])])]
  const commonCols=['W','X','Y','Z','AA','AB','S','T','U','V']
  function fieldPatch(col:string,value:string):Record<string,string>{
    return {...(['W','X'].includes(col)?{Y:''}:{}),...(col==='Z'?(value==='만족도'?{AA:'점',AB:'100'}:value==='달성률'?{AA:'%',AB:'100'}:{AA:'',AB:''}):{}),[col]:value}
  }
  function ow(col:string,value:string){
    const patch=fieldPatch(col,value)
    onChange({...row,ow:{...row.ow,...patch},...(commonCols.includes(col)?{peopleInfo:Object.fromEntries(Object.entries(row.peopleInfo??{}).map(([name,info])=>[name,{...info,...patch}]))}:{})})
  }
  function personInfo(name:string){
    const source=findReportPerson(people,name,row.peopleInfo?.[name]?.N??row.team),kind=reviewerKind(name)
    if(kind)return reportPersonDefaults({...source?.info,L:'디자인연구소',M:kind==='officeHead'?'제품디자인실':'',Q:kind==='officeHead'?'실장':'연구소장',R:'점검',W:'',X:'',Y:'',...row.peopleInfo?.[name]})
    return reportPersonDefaults({...source?.info,L:row.ow?.L??'디자인연구소',M:row.ow?.M??'',...Object.fromEntries(commonCols.filter(col=>row.ow?.[col]!==undefined).map(col=>[col,row.ow![col]])),...row.peopleInfo?.[name]})
  }
  function changePerson(name:string,col:string,value:string){
    const info:Record<string,string>={...personInfo(name),...fieldPatch(col,value)}
    onChange({...row,peopleInfo:{...row.peopleInfo,[name]:info}})
  }
  function togglePerson(p:ReportPerson){
    onChange({...row,assigneesInitialized:true,team:row.team||canonicalReportTeam(p.team),assignees:(names.includes(p.name)?names.filter(n=>n!==p.name):[...names,p.name]).join(', '),peopleInfo:{...row.peopleInfo,[p.name]:reportPersonDefaults({...p.info,N:canonicalReportTeam(p.team),L:row.ow?.L??'디자인연구소',M:row.ow?.M??'',...Object.fromEntries(commonCols.filter(col=>row.ow?.[col]!==undefined).map(col=>[col,row.ow![col]])),...row.peopleInfo?.[p.name]})}})
  }
  function reorder(from:string,to:string){
    if(!names.includes(from)||!names.includes(to)||from===to)return
    const next=names.filter(n=>n!==from);next.splice(names.indexOf(to),0,from)
    onChange({...row,assigneeOrderManual:true,assignees:next.join(', ')})
  }
  function organization(col:string,value:string){
    onChange({...row,...(col==='M'?{officeManual:true}:{}),ow:{...row.ow,[col]:value},peopleInfo:Object.fromEntries(Object.entries(row.peopleInfo??{}).map(([name,info])=>[name,{...info,[col]:value}]))})
  }
  return <div className="grid min-h-full items-stretch gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
    <div className="min-w-0 space-y-2">
      <p title={`${row.category} / ${row.group}`} className="truncate text-xs text-label-2">{row.category} / {row.group}</p>
      <InlineField label="업무명"><textarea aria-label="업무명" rows={1} value={row.task} onChange={e=>onChange({...row,task:e.target.value})} className="min-h-8 w-full resize-y rounded-control border border-separator px-2 py-1.5 text-sm text-label"/></InlineField>
      <div className="grid grid-cols-3 gap-x-3 gap-y-2">
        <InlineField label="구분" width="w-44"><Select aria-label="업무 구분" className={selectClass} value={row.area} onChange={e=>onChange({...row,area:e.target.value})}><option value="">선택</option>{['브랜드디자인','제품디자인','SW디자인','ESG과제'].map(value=><option key={value} value={value}>{value}</option>)}</Select></InlineField>
        <InlineField label="본부/공통" width="w-28"><input aria-label="본부/공통" readOnly value="본부" className={field}/></InlineField>
        <InlineField label="분류" width="w-28"><Select aria-label="과제 분류" className={selectClass} value={row.type} onChange={e=>onChange({...row,type:e.target.value})}><option value="">선택</option>{['과제','일반','일상'].map(value=><option key={value} value={value}>{value}</option>)}</Select></InlineField>
        {([['I','난이도',['상','중','하']],['J','중요도',['상','중','하']],['K','신규/개선',['신규','개선']]] as const).map(([col,label,options])=><InlineField key={col} label={label} width={col==='K'?'w-36':'w-28'}><Select aria-label={`업무 ${label}`} className={selectClass} value={row.ow?.[col]??''} onChange={e=>ow(col,e.target.value)}><option value="">선택</option>{options.map(value=><option key={value} value={value}>{value}</option>)}</Select></InlineField>)}
      </div>
      <section className="border-t border-separator pt-2"><h4 className="sr-only">실행조직</h4><div className="flex flex-wrap items-center gap-3">
        <InlineField label="본부" width="w-44"><input aria-label="실행조직 본부" className={field} value={row.ow?.L??'디자인연구소'} onChange={e=>organization('L',e.target.value)}/></InlineField>
        <div className="w-44"><InlineField label="실"><Select aria-label="실행조직 실" className={selectClass} value={customOffice?'__custom':row.ow?.M??''} onChange={e=>{if(e.target.value==='__custom'){setCustomOffice(true);organization('M','')}else{setCustomOffice(false);organization('M',e.target.value)}}}><option value="">실 선택</option>{offices.map(value=><option key={value} value={value}>{value}</option>)}<option value="__custom">+ 추가</option></Select></InlineField>{customOffice&&<input autoFocus aria-label="실 직접 입력" onBlur={rememberOffice} className={`${field} mt-1`} placeholder="실 이름" value={row.ow?.M??''} onChange={e=>organization('M',e.target.value)}/>}</div>
        <InlineField label="담당팀" width="w-60"><Select aria-label="담당팀 선택" value={row.team?normalizeReportTeam(row.team):''} onChange={e=>{setPickerTeam(e.target.value);const team=teamNames.get(e.target.value)??'';const members=reportTeamAssignees(team,people);onChange({...row,team,assigneesInitialized:true,assigneeOrderManual:false,officeManual:false,ow:{...row.ow,L:row.ow?.L||'디자인연구소',M:reportOfficeForTeam(team,people)},assignees:members.map(p=>p.name).join(', '),peopleInfo:Object.fromEntries(members.map(p=>[p.name,reportPersonDefaults({...p.info,L:row.ow?.L||'디자인연구소',M:reportOfficeForTeam(team,people),...Object.fromEntries(commonCols.filter(col=>row.ow?.[col]!==undefined).map(col=>[col,row.ow![col]]))})]))})}} className={selectClass}><option value="">팀 선택</option>{[...teamNames].map(([key,name])=><option key={key} value={key}>{name}</option>)}</Select></InlineField>
      </div></section>
      <section className="space-y-1.5 border-t border-separator pt-2"><h4 className="text-xs font-semibold">{fileKind==='plan'?'계획 일정':'계획·실적 일정'}</h4><div className="grid grid-cols-[32px_repeat(3,minmax(0,1fr))] items-start gap-2"><span/>{['착수','중간','완료'].map(label=><span key={label} className="text-xs text-label-2">{label}</span>)}
        {(['plan','actual'] as const).filter(kind=>fileKind==='actual'||kind==='plan').map(kind=><Fragment key={kind}><span className="pt-2 text-xs text-label-2">{kind==='plan'?'계획':'실적'}</span>{REPORT_DATES.filter(([key])=>key.startsWith(kind)).map(([key,label])=><div key={key}><DatePicker portal initialViewDate={row[kind==='plan'?'planStart':'actualStart']} ariaLabel={label} value={row[key]} onChange={value=>onChange({...row,[key]:value})} className="w-full [&>button]:h-7 [&>button]:px-2" placeholder="날짜 선택"/>{key!==`${kind}Start`&&<div className="mt-1 flex gap-0.5 whitespace-nowrap">{[1,2,3,6,9,12].map(months=><button type="button" key={months} title={`${kind==='plan'?'착수 계획':'착수 실적'} 기준 ${months}개월 후`} aria-label={`${label} +${months}m`} disabled={!/^\d{4}-\d{2}-\d{2}$/.test(row[kind==='plan'?'planStart':'actualStart'])} onClick={()=>onChange({...row,[key]:addReportMonths(row[kind==='plan'?'planStart':'actualStart'],months)})} className="min-w-0 flex-1 rounded border border-separator px-0.5 py-1 text-[11px] text-label-2 disabled:opacity-30">+{months}m</button>)}</div>}{row[key]&&!/^\d{4}-\d{2}-\d{2}$/.test(row[key])&&<p className="mt-1 text-xs text-label-2">원본: {row[key]}</p>}</div>)}</Fragment>)}
      </div></section>
      <section className="space-y-1.5 rounded-control border border-separator p-2"><div className="flex flex-wrap items-center gap-2"><h4 className="text-xs font-semibold">공통 입력</h4><p className="text-[11px] text-label-2">전체 담당자에게 적용 · 개인별 수정 가능</p></div><ReportHours info={row.ow??{}} onChange={ow}/>{template?.fields?.includes('Z')&&<ReportMetric info={row.ow??{}} onChange={ow} template={template}/>}<ReportReasons info={row.ow??{}} onChange={ow}/></section>
    </div>
    <section className="min-w-0 space-y-1.5 rounded-card border border-separator bg-black/[0.015] p-2">
      <div className="flex items-center justify-between gap-2"><h4 className="text-xs font-semibold">담당자 <span className="font-normal text-label-2">{visibleNames.length}명</span></h4><button type="button" aria-expanded={peopleOpen} onClick={()=>setPeopleOpen(!peopleOpen)} disabled={!people.length} className="rounded-full border border-separator bg-white px-2.5 py-1 text-xs text-label-2 disabled:opacity-40">+ 담당자 선택</button></div>
      {peopleOpen&&<div className="space-y-2 rounded-control border border-separator bg-white p-2"><div className="flex gap-2"><Select aria-label="담당자 목록 팀" value={pickerTeam} onChange={e=>setPickerTeam(e.target.value)} className="h-7 w-40 px-2 text-xs"><option value="">전체 팀</option>{[...teamNames].map(([key,name])=><option key={key} value={key}>{name}</option>)}</Select><input aria-label="담당자 검색" value={personQuery} onChange={e=>setPersonQuery(e.target.value)} placeholder="이름·팀 검색" className="h-7 min-w-0 flex-1 rounded-control border border-separator px-2 text-xs"/></div><div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">{candidates.map(p=><button type="button" key={`${p.team}:${p.name}`} aria-label={`${p.name} 선택`} title={`${canonicalReportTeam(p.team)} · ${p.info.P??''} ${p.info.Q??'팀원'}`} onClick={()=>togglePerson(p)} className="rounded-full border border-separator px-2.5 py-1 text-xs text-label-2">{p.name}{!pickerTeam&&<span className="ml-1 text-[10px] text-label-3">{canonicalReportTeam(p.team)}</span>}</button>)}{!candidates.length&&<span className="py-1 text-xs text-label-2">선택할 담당자가 없습니다.</span>}</div><button type="button" onClick={()=>setPeopleOpen(false)} className="block ml-auto px-2 text-xs text-accent">완료</button></div>}
      <p className="text-[11px] text-label-2">이름을 눌러 상세 수정 · 손잡이를 끌어 순서 변경</p>
      <div role="list" aria-label="담당자 순서" className="space-y-1.5">{visibleNames.map(name=>{const info=personInfo(name),kind=reviewerKind(name);return <details role="listitem" key={name} open={openPerson===name} data-person={name} className={`group rounded-control border border-separator ${kind?'bg-black/[0.04]':'bg-white'}`}><summary draggable={!kind} onDragStart={e=>{dragged.current=name;e.dataTransfer.setData('text/plain',name);e.dataTransfer.effectAllowed='move'}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();reorder(e.dataTransfer.getData('text/plain')||dragged.current,name)}} onKeyDown={e=>{if(e.altKey&&(e.key==='ArrowUp'||e.key==='ArrowDown')){e.preventDefault();const at=names.indexOf(name)+(e.key==='ArrowUp'?-1:1);if(names[at])reorder(name,names[at])}}} onClick={e=>{e.preventDefault();setOpenPerson(openPerson===name?null:name)}} aria-label={`${name} 개인 항목 열기`} className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm [&::-webkit-details-marker]:hidden"><GripVertical size={13} className="shrink-0 cursor-grab text-label-3"/><ChevronRight size={13} className="shrink-0 text-label-3 transition-transform group-open:rotate-90"/><strong className="text-xs">{name}</strong><span className="text-[11px] text-label-2">{info.P} · {info.Q??'팀원'}</span><span className="ml-auto whitespace-nowrap text-[11px] text-label-2">{info.R}</span><button type="button" aria-label={`${name} 해제`} title="담당자 삭제" onClick={e=>{e.preventDefault();e.stopPropagation();onChange(kind?{...row,reviewers:{...reportReviewersFor(row),[kind]:false}}:{...row,assigneesInitialized:true,assignees:names.filter(n=>n!==name).join(', ')});if(openPerson===name)setOpenPerson(null)}} className="rounded p-1 text-label-3 hover:bg-danger-soft hover:text-danger"><X size={13}/></button></summary><div className="space-y-1.5 border-t border-separator p-2"><div className="grid grid-cols-2 gap-2"><InlineField label="직급"><input aria-label={`${name} 직급`} className={field} value={info.P??''} onChange={e=>changePerson(name,'P',e.target.value)}/></InlineField><InlineField label="직책"><input aria-label={`${name} 직책`} className={field} value={info.Q??'팀원'} onChange={e=>{const next:Record<string,string>={...info,Q:e.target.value};next.R=/팀장|실장|연구소장/.test(next.Q)?'점검':'수행';onChange({...row,peopleInfo:{...row.peopleInfo,[name]:next}})}}/></InlineField></div><div className="flex items-center gap-2"><span className="w-16 text-xs text-label-2">수행/점검</span>{['수행','점검'].map(value=><button type="button" key={value} aria-label={`${name} ${value}`} aria-pressed={info.R===value} onClick={()=>changePerson(name,'R',value)} className={info.R===value?'rounded-control border border-accent bg-accent-soft px-2 py-1 text-xs text-accent':'rounded-control border border-separator px-2 py-1 text-xs text-label-2'}>{value}</button>)}</div><ReportHours prefix={name} info={info} onChange={(col,value)=>changePerson(name,col,value)}/>{template?.fields?.includes('Z')&&<ReportMetric prefix={name} info={info} onChange={(col,value)=>changePerson(name,col,value)} template={template}/>}<ReportReasons prefix={name} info={info} onChange={(col,value)=>changePerson(name,col,value)}/></div></details>})}</div>
      {(!reportReviewersFor(row).officeHead||!reportReviewersFor(row).director)&&<fieldset className="space-y-1 border-t border-separator pt-2"><legend className="pt-2 text-[11px] text-label-2">점검 담당자 추가</legend>{([['officeHead','김용진 · 제품디자인실장'],['director','김의석 · 연구소장']] as const).filter(([kind])=>!reportReviewersFor(row)[kind]).map(([kind,label])=><label key={kind} className="flex items-center gap-2 text-xs"><input type="checkbox" aria-label={`${label} 자동 추가`} checked={reportReviewersFor(row)[kind]} onChange={e=>onChange({...row,reviewers:{...reportReviewersFor(row),[kind]:e.target.checked}})}/>{label}</label>)}</fieldset>}
    </section>
  </div>
}
function InlineField({label,children,width=''}:{label:string;children:ReactNode;width?:string}){return <label className={`flex min-w-0 items-center gap-2 ${width}`}><span className="shrink-0 whitespace-nowrap text-xs text-label-2">{label}</span><span className="min-w-0 flex-1">{children}</span></label>}
function annualHours(info:Record<string,string>){return info.W?.trim()&&info.X?.trim()?String(Number(info.W)*Number(info.X)):'—'}
function ReportHours({info,onChange,prefix=''}:{info:Record<string,string>;onChange:(col:string,value:string)=>void;prefix?:string}){
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">{[['W',prefix?'시간 (h)':'시간 (h)'],['X','반복']].map(([col,label])=><InlineField key={col} label={label}><input aria-label={prefix?`${prefix} ${col==='W'?'시간 (h)':'반복 횟수'}`:col==='W'?'단위업무시간 (h)':'반복 횟수'} className={`${field} !w-20`} type="number" min="0" step="any" value={info[col]??''} onChange={e=>onChange(col,e.target.value)}/></InlineField>)}<div className="flex items-center gap-2 text-xs text-label-2"><span>연간 (h)</span><strong className="font-medium text-label">{annualHours(info)}</strong></div></div>
}
function ReportMetric({info,onChange,template,prefix=''}:{info:Record<string,string>;onChange:(col:string,value:string)=>void;template:ReportTemplate;prefix?:string}){
  const [custom,setCustom]=useState(false)
  const label=(text:string)=>`${prefix?prefix+' ':''}${text}`
  const customActive=custom&&!['적기완료','만족도','달성률'].includes(info.Z??'')
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5"><div><InlineField label="성과지표"><Select aria-label={label('성과지표')} value={customActive?'__custom':info.Z??'적기완료'} onChange={e=>{if(e.target.value==='__custom'){setCustom(true);onChange('Z','')}else{setCustom(false);onChange('Z',e.target.value)}}} className={`${selectClass} !w-28`}>{[...new Set(['적기완료','만족도','달성률',...(info.Z?[info.Z]:[])])].map(value=><option key={value} value={value}>{value}</option>)}<option value="__custom">+ 직접 입력</option></Select></InlineField>{customActive&&<input autoFocus aria-label={label('성과지표 직접 입력')} className={`${field} mt-1`} value={info.Z??''} onChange={e=>onChange('Z',e.target.value)}/>}</div>{template.fields?.includes('AA')&&<InlineField label="단위"><input aria-label={label('단위')} className={`${field} !w-12`} value={info.AA??''} onChange={e=>onChange('AA',e.target.value)}/></InlineField>}{template.fields?.includes('AB')&&<InlineField label="목표"><input aria-label={label('연간 목표')} className={`${field} !w-20`} type="number" min="0" step="any" value={info.AB??''} onChange={e=>onChange('AB',e.target.value)}/></InlineField>}</div>
}
function ReportReasons({info,onChange,prefix=''}:{info:Record<string,string>;onChange:(col:string,value:string)=>void;prefix?:string}){
  return <div className="flex flex-wrap items-center gap-1.5"><span className="mr-1 text-xs text-label-2">배정사유</span>{REASON_COLS.map(([col,label])=><button type="button" key={col} aria-label={`${prefix?prefix+' ':''}업무배정사유 ${label}`} aria-pressed={!!info[col]} className="rounded-control border border-separator px-2 py-1 text-xs" onClick={()=>onChange(col,info[col]?'':'○')}>{info[col]?'○':'—'} {label}</button>)}</div>
}
export function addReportMonths(value:string,months:number):string{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return ''
  const [year,month,day]=value.split('-').map(Number)
  const target=new Date(Date.UTC(year,month-1+months,1))
  const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate()
  target.setUTCDate(Math.min(day,last))
  return target.toISOString().slice(0,10)
}
