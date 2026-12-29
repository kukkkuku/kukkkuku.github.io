import * as XLSX from 'xlsx'
import {parsePromotionHistoryWorkbook, splitImportedAppraisals, type ParsedEmployeeSheet, type ParsedAppraisalYear} from './promotionImport'
import type {EvaluationGrade,Level} from '../types'
export type ImportPerson=ParsedEmployeeSheet & {since?:number|null}
const levels=['사원','대리','과장','차장','부장']
function rows(wb:XLSX.WorkBook,name:string):Record<string,unknown>[] {
 const ws=wb.Sheets[name];if(!ws)throw Error('‘'+name+'’ 탭이 없습니다.')
 const all=XLSX.utils.sheet_to_json<unknown[]>(ws,{header:1,defval:''})
 const i=all.slice(0,8).findIndex(r=>r.includes('이름'))
 if(i<0)throw Error('‘'+name+'’ 탭의 이름 열을 찾지 못했습니다.')
 return XLSX.utils.sheet_to_json(ws,{range:i,defval:''})
}
const text=(v:unknown)=>String(v??'').trim()
function year(v:unknown,label:string,optional=false){if(optional&&!text(v))return null;const n=Number(v);if(!Number.isInteger(n)||n<1970||n>2100)throw Error(label+'을 확인해 주세요.');return n}
function grade(v:unknown,label:string):EvaluationGrade|'' {const s=text(v).toUpperCase();if(!s||s==='-')return '';if(!['S','A','B','C','D'].includes(s))throw Error(label+'은 S/A/B/C/D 또는 빈칸으로 입력해 주세요.');return s as EvaluationGrade}
export function readMiniWorkbook(bytes:ArrayBuffer):ImportPerson[]{
 const wb=XLSX.read(bytes,{type:'array',cellDates:true})
 if(!wb.Sheets['팀원 정보'])return parsePromotionHistoryWorkbook(bytes)
 const people=rows(wb,'팀원 정보'),history=rows(wb,'평가 이력'),names=new Map<string,ImportPerson>()
 for(const r of people){
  const name=text(r['이름']);if(!name)continue
  if(name.length>40)throw Error('이름은 40자 이하로 입력해 주세요.')
  if(names.has(name))throw Error('팀원 정보에 ‘'+name+'’이 두 번 있습니다. 동명이인은 이름에 구분을 붙여 주세요.')
  const level=text(r['현재 직급']);if(!levels.includes(level))throw Error(name+'의 현재 직급을 확인해 주세요.')
  const reviewYear=year(r['심사 연도'],name+' 심사 연도')!,kind=text(r['심사 종류'])||'정기(4월)'
  if(!['정기(4월)','특별(9월)'].includes(kind))throw Error(name+'의 심사 종류를 확인해 주세요.')
  const aux={position:0,reward:0,tenure:0,education:0}
  for(const [k,label] of [['position','직책 점수'],['reward','상벌 점수'],['tenure','체류 점수'],['education','교육 점수']] as const){const n=Number(r[label]||0);if(!Number.isFinite(n)||n< -100||n>100)throw Error(name+'의 '+label+'는 -100~100 범위로 입력해 주세요.');aux[k]=n}
  names.set(name,{sheetName:'팀원 정보',name,currentLevel:level as Level,hireDate:null,promotionReviewDate:reviewYear+'-'+(kind==='특별(9월)'?'09':'04'),since:year(r['직급 시작 연도'],name+' 직급 시작 연도',true),years:[],simulationYears:[],auxScores:aux})
 }
 let lastName=''
 for(const r of history){
  const rawName=text(r['이름']);if(rawName)lastName=rawName
  if(!Object.values(r).some(v=>text(v)))continue
  const p=names.get(lastName);if(!p)throw Error('평가 이력의 ‘'+lastName+'’을 팀원 정보 탭에 먼저 입력해 주세요.')
  const y=year(r['평가 연도'],lastName+' 평가 연도')!,kind=text(r['입력 구분'])||'실제'
  if(!['실제','가정'].includes(kind))throw Error(lastName+'의 입력 구분은 실제 또는 가정으로 선택해 주세요.')
  const row:ParsedAppraisalYear={year:y,firstHalfGrade:grade(r['업적 상반기'],lastName+' '+y+'년 업적 상반기'),secondHalfGrade:grade(r['업적 하반기'],lastName+' '+y+'년 업적 하반기'),competencyGrade:grade(r['역량'],lastName+' '+y+'년 역량')}
  if(!row.firstHalfGrade&&!row.secondHalfGrade&&!row.competencyGrade)continue
  const list=kind==='가정'?p.simulationYears!:p.years
  if(list.some(r=>r.year===y))throw Error(lastName+'의 '+y+'년 '+kind+' 이력이 두 번 있습니다.')
  list.push(row)
 }
 return [...names.values()].map(p=>splitImportedAppraisals(p))
}
