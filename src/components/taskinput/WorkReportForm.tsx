import Select from '../ui/Select'
import DatePicker from '../DatePicker'
import { normalizeReportTeam, splitReportPeople, type WorkReportRow } from '../../utils/workReport'
import type { ReportPerson, ReportTemplate } from '../../utils/workReportExcel'

export const REPORT_DATES = [['planStart','착수 계획'],['planMid','중간 계획'],['planEnd','완료 계획'],['actualStart','착수 실적'],['actualMid','중간 실적'],['actualEnd','완료 실적']] as const
export default function WorkReportForm({row,onChange,people,template}:{row:WorkReportRow;onChange:(r:WorkReportRow)=>void;people:ReportPerson[];template:ReportTemplate|null}){
  const teamNames=new Map(people.map(p=>[normalizeReportTeam(p.team),p.team]))
  if(row.team.trim())teamNames.set(normalizeReportTeam(row.team),row.team)
  const members=people.filter(p=>normalizeReportTeam(p.team)===normalizeReportTeam(row.team))
  const names=splitReportPeople(row.assignees)
  const unknown=names.filter(n=>!members.some(p=>p.name===n))
  const ow=(col:string,value:string)=>onChange({...row,ow:{...row.ow,...(['W','X'].includes(col)?{Y:''}:{}),...(col==='Z'&&template?.options?.AA?.length===1?{AA:template.options.AA[0]}:{}),[col]:value}})
  const field='mt-1 h-8 w-full rounded-control border border-separator px-2.5 text-sm text-label'
  return <div className="space-y-5">
    <p className="text-sm text-label-2">{row.category} / {row.group} · {row.type||'분류 미입력'}</p>
    <label className="block text-sm text-label-2">업무명<textarea aria-label="업무명" rows={2} value={row.task} onChange={e=>onChange({...row,task:e.target.value})} className="mt-1 w-full rounded-control border border-separator p-2 text-sm text-label"/></label>
    <div className="grid gap-4 md:grid-cols-2">
      <label className="text-sm text-label-2">담당팀<Select aria-label="담당팀 선택" value={row.team?normalizeReportTeam(row.team):''} onChange={e=>onChange({...row,team:teamNames.get(e.target.value)??'',assignees:'',peopleInfo:{}})} className="mt-1 h-8 w-full px-2.5"><option value="">팀 선택</option>{[...teamNames].map(([key,name])=><option key={key} value={key}>{name}</option>)}</Select></label>
      <div><p className="text-sm text-label-2">담당자</p><div className="mt-1 flex min-h-8 flex-wrap items-center gap-3 rounded-control border border-separator p-2">{members.map(p=><label key={p.name} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={names.includes(p.name)} onChange={e=>onChange({...row,assignees:(e.target.checked?[...names,p.name]:names.filter(n=>n!==p.name)).join(', '),peopleInfo:{...row.peopleInfo,[p.name]:p.info}})}/>{p.name}</label>)}{!members.length&&<span className="text-xs text-label-2">{row.team?'팀원 명단이 없습니다. 팀원 정보가 있는 엑셀 양식을 불러와 주세요.':'팀을 먼저 선택하세요.'}</span>}</div>{unknown.length>0&&<p className="mt-1 text-xs text-label-2">기존 담당자: {unknown.join(', ')}</p>}</div>
    </div>
    <div><p className="mb-2 text-sm font-medium">계획·실적 일정</p><div className="grid grid-cols-3 gap-3">{REPORT_DATES.map(([key,label])=><div key={key}><p className="mb-1 text-sm text-label-2">{label}</p><DatePicker ariaLabel={label} value={row[key]} onChange={value=>onChange({...row,[key]:value})} className="w-full" placeholder="날짜 선택"/>{row[key]&&!/^\d{4}-\d{2}-\d{2}$/.test(row[key])&&<p className="mt-1 text-xs text-label-2">원본: {row[key]} · 날짜를 선택하세요.</p>}</div>)}</div></div>
    <div className="border-t border-separator pt-4"><p className="mb-3 text-sm font-medium">공수</p><div className="grid grid-cols-3 gap-3">{[['W','단위업무시간 (h)'],['X','반복 횟수']].map(([key,label])=><label key={key} className="text-sm text-label-2">{label}<input aria-label={label} className={field} type="number" min="0" step="any" value={row.ow?.[key]??''} onChange={e=>ow(key,e.target.value)}/></label>)}<div><p className="text-sm text-label-2">연간소요시간 (h)</p><p className="mt-1 flex h-8 items-center text-sm">{row.ow?.W?.trim()&&row.ow?.X?.trim()?Number(row.ow.W)*Number(row.ow.X):'—'}<span className="ml-2 text-xs text-label-2">자동 계산</span></p></div></div></div>
    <div className="grid grid-cols-3 gap-3 border-t border-separator pt-4"><label className="text-sm text-label-2">성과지표<Select aria-label="성과지표" value={row.ow?.Z??''} onChange={e=>ow('Z',e.target.value)} className="mt-1 h-8 w-full px-2.5"><option value="">미입력</option>{[...new Set([...(template?.options?.Z??[]),...(row.ow?.Z?[row.ow.Z]:[])])].map(value=><option key={value} value={value}>{value}</option>)}</Select></label><label className="text-sm text-label-2">단위{template?.options?.AA?.length===1?<p className="mt-1 flex h-8 items-center text-sm text-label">{template.options.AA[0]}</p>:<Select aria-label="단위" value={row.ow?.AA??''} onChange={e=>ow('AA',e.target.value)} className="mt-1 h-8 w-full px-2.5"><option value="">미입력</option>{[...new Set([...(template?.options?.AA??[]),...(row.ow?.AA?[row.ow.AA]:[])])].map(value=><option key={value} value={value}>{value}</option>)}</Select>}</label><label className="text-sm text-label-2">연간 목표<input aria-label="연간 목표" className={field} type="number" min="0" step="any" value={row.ow?.AB??''} onChange={e=>ow('AB',e.target.value)}/></label></div>
  </div>
}
