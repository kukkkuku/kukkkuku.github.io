import type { WorkReportRow } from './workReport'
import { reportValues, type ReportPerson } from './workReportExcel'
import { normalizeReportName } from './reportDirectors'
export type ReportReviewerKind='officeHead'|'director'
export interface ReportReviewerOptions {officeHead:boolean;director:boolean}
export const DEFAULT_REPORT_REVIEWERS:ReportReviewerOptions={officeHead:false,director:true}
export const reportReviewersFor=(row:WorkReportRow):ReportReviewerOptions=>row.reviewers??{officeHead:row.ow?.M==='제품디자인실',director:true}
export const REVIEWER_NAMES={officeHead:'김용진',director:'김의석'} as const
export function reportReviewerValues(row:WorkReportRow,kind:ReportReviewerKind,person?:ReportPerson){
  const name=REVIEWER_NAMES[kind],stored=Object.entries(row.peopleInfo??{}).find(([key])=>normalizeReportName(key)===name)?.[1]
  return reportValues([{...row,team:kind==='director'?'디자인연구소':person?.team??'',assignees:name,peopleInfo:{[name]:{...person?.info,L:'디자인연구소',M:kind==='officeHead'?'제품디자인실':'',N:kind==='director'?'디자인연구소':person?.team??'',P:stored?.P||person?.info.P||'',Q:kind==='officeHead'?'실장':'연구소장',R:'점검',W:'',X:'',Y:'',...stored}}}],true)[0]
}
