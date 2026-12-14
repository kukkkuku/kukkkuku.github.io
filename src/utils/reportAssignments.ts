import { canonicalReportTeam } from './reportTeams'
import { normalizeReportTeam } from './workReport'
import { isReportDirector, normalizeReportName } from './reportDirectors'
import type { ReportPerson } from './workReportExcel'
export function reportOfficeForTeam(team:string,people:ReportPerson[]=[]):string{
  const key=normalizeReportTeam(team),counts=new Map<string,number>()
  for(const person of people)if(normalizeReportTeam(person.team)===key&&person.info.M?.trim())counts.set(person.info.M.trim(),(counts.get(person.info.M.trim())??0)+1)
  if(counts.size)return [...counts].sort((a,b)=>b[1]-a[1])[0][0]
  const name=canonicalReportTeam(team)
  if(/브랜드|제품디자인/.test(name))return '제품디자인실'
  if(/one\s*(platform|product)|pms|sw/i.test(name))return 'UX디자인실'
  return ''
}
export function isProductOfficeHead(name:string):boolean{return normalizeReportName(name)==='김용진'}
export function reportTeamAssignees(team:string,people:ReportPerson[]):ReportPerson[]{
  const key=normalizeReportTeam(team)

  return people.filter(p=>normalizeReportTeam(p.team)===key&&!isReportDirector(p.name,p.info)&&!isProductOfficeHead(p.name)).sort((a,b)=>reportPersonRank(a)-reportPersonRank(b)||a.name.localeCompare(b.name,'ko'))
}

export const reportPersonRank=(p:ReportPerson)=>{const grade=p.info.P??'';const g=grade.match(/G(\d+)/i);if(g)return Number(g[1]);return [['사원',1],['주임',2],['대리',4],['과장',5],['차장',6],['부장',7],['상무',8],['전무',9]].find(([label])=>grade.includes(String(label)))?.[1] as number??100}
