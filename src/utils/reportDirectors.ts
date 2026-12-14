import type { ReportPerson } from './workReportExcel'
import type { WorkReportRow } from './workReport'
import { normalizeReportTeam } from './workReport'
export const normalizeReportName=(name:string)=>name.normalize('NFC').replace(/\s/g,'')
export const isResearchDirectorTitle=(title:string|undefined)=>/연구소장/.test((title??'').replace(/\s/g,''))
// 조직에서 지정한 연구소장은 실·팀 정보가 없어도 이름으로 식별한다.
export function isReportDirector(name:string,info?:Record<string,string>,knownNames:Iterable<string>=[]):boolean{
  const key=normalizeReportName(name)
  if(!key)return false
  return key==='김의석'||isResearchDirectorTitle(info?.Q)||[...knownNames].some(value=>normalizeReportName(value)===key)
}
export function findReportPerson(people:ReportPerson[],name:string,team:string):ReportPerson|undefined{
  const matches=people.filter(person=>normalizeReportName(person.name)===normalizeReportName(name))
  return matches.find(person=>isReportDirector(person.name,person.info))??matches.find(person=>normalizeReportTeam(person.team)===normalizeReportTeam(team))
}
export function reportDirectorNames(rows:WorkReportRow[]):Set<string>{
  const names=new Set(['김의석'])
  for(const row of rows)for(const [name,info]of Object.entries(row.peopleInfo??{}))if(isResearchDirectorTitle(info.Q))names.add(normalizeReportName(name))
  return names
}
