import { reportOfficeForTeam, reportTeamAssignees } from './reportAssignments'
import { findReportPerson, isReportDirector } from './reportDirectors'
import { canonicalReportTeam } from './reportTeams'
import { normalizeReportTeam, splitReportPeople, type WorkReportRow } from './workReport'
import type { ReportPerson } from './workReportExcel'
import { workspacesKey, workspaceStateKey } from './storageKeys'

export const REASON_COLS = [['S','경력'],['T','희망'],['U','지시'],['V','교육']] as const
export function reportPersonDefaults(info:Record<string,string>={}):Record<string,string>{
  return {Q:'팀원',R:/팀장|실장|연구소장/.test(info.Q??'')?'점검':'수행',S:'○',T:'',U:'○',V:'',...info}
}
export function reportRowDefaults(row:WorkReportRow,people:ReportPerson[],metricFields:boolean,year?:number):WorkReportRow{
  if(row.key.startsWith('ppt:')&&!row.assigneesInitialized&&!row.assignees.trim()&&row.team){const members=reportTeamAssignees(row.team,people);if(members.length)row={...row,assigneesInitialized:true,assignees:members.map(p=>p.name).join(', '),peopleInfo:{...row.peopleInfo,...Object.fromEntries(members.map(p=>[p.name,{...p.info,...row.peopleInfo?.[p.name]}]))}}}
  const ow:Record<string,string>={S:'○',T:'',U:'○',V:'',...(metricFields?{Z:'적기완료'}:{}),...row.ow,C:'본부',L:row.ow?.L||'디자인연구소',I:row.ow?.I||'상',J:row.ow?.J||'상',K:row.ow?.K||'신규',M:row.officeManual?(row.ow?.M??''):(row.ow?.M||reportOfficeForTeam(row.team,people))}
  const peopleInfo={...row.peopleInfo}
  for(const name of splitReportPeople(row.assignees)){
    const source=findReportPerson(people,name,row.team)
    const director=isReportDirector(name,source?.info)||isReportDirector(name,peopleInfo[name])
    peopleInfo[name]=reportPersonDefaults({...source?.info,...Object.fromEntries(REASON_COLS.map(([col])=>[col,ow[col]])),...peopleInfo[name],P:peopleInfo[name]?.P||source?.info.P||'',L:ow.L,M:director?(peopleInfo[name]?.M??source?.info.M??''):(ow.M??peopleInfo[name]?.M??source?.info.M??''),...(director?{P:peopleInfo[name]?.P||source?.info.P||'',Q:'연구소장',R:peopleInfo[name]?.R||source?.info.R||'점검'}:{})})
  }
  const area=row.area.replace(/\s/g,'')
  const categoryArea=row.category.match(/브랜드\s*디자인|제품\s*디자인|SW\s*디자인|ESG\s*과제/)?.[0].replace(/\s/g,'')??''
  return {...row,planStart:row.planStart||(!row.imported&&year?`${year}-01-02`:''),area:['브랜드디자인','제품디자인','SW디자인','ESG과제'].includes(area)?area:categoryArea,team:canonicalReportTeam(row.team),ow,peopleInfo}
}
// 현재 계정의 저장된 평가 중 최신 팀원 정보를 우선한다.
export function readReportMembers():ReportPerson[]{
  try{
    const workspaces=JSON.parse(localStorage.getItem(workspacesKey())??'[]') as {id:string;teamName:string;updatedAt?:string}[]
    const people=new Map<string,ReportPerson>()
    for(const workspace of [...workspaces].sort((a,b)=>(a.updatedAt??'').localeCompare(b.updatedAt??''))){
      const state=JSON.parse(localStorage.getItem(workspaceStateKey(workspace.id))??'{}') as {members?:{name:string;team?:string;level?:string;role?:string;active?:boolean}[]}
      for(const member of state.members??[]){
        const team=member.team?.trim()||workspace.teamName
        if(!member.name?.trim()||!team)continue
        const key=`${normalizeReportTeam(team)}|${member.name.trim()}`
        if(member.active===false){people.delete(key);continue}
        const grade=({G4:'대리',G5:'과장',G6:'차장',G7:'부장'} as Record<string,string>)[member.level??'']??member.level??''
        people.set(key,{name:member.name.trim(),team,info:{...(grade?{P:grade}:{}),...(member.role?.trim()?{Q:member.role.trim()}: {})}})
      }
    }
    return [...people.values()]
  }catch{return []}
}
