// OW의 '일정 미정'은 잘못된 날짜가 아니라 아직 정하지 않은 일정이다.
export function isUnscheduledReportDate(value:string):boolean{
  return /^(?:|[-—–]|미정|일정미정|날짜미정|tbd)$/i.test(value.replace(/\s/g,''))
}
export const REPORT_SCHEDULE_FIELDS=[['planStart','착수 계획','AC'],['planMid','중간 계획','AD'],['planEnd','완료 계획','AE'],['actualStart','착수 실적','AF'],['actualMid','중간 실적','AG'],['actualEnd','완료 실적','AH']] as const
export type ReportScheduleField=typeof REPORT_SCHEDULE_FIELDS[number][0]
export function reportSchedulePoint(text:string,year:number,weekCols:{month:number;week:number}[]):{index:number|null;day:number|null;error?:string}{
  if(isUnscheduledReportDate(text))return {index:null,day:null}
  const raw=text.trim()
  const weekly=raw.match(/^(?:(20\d{2})년\s*)?(\d{1,2})월\s*(\d)주$/)
  const date=raw.match(/^(?:(20\d{2})[-./]\s*)?(\d{1,2})[-./]\s*(\d{1,2})\.?$/)
  let month=0,week=0,dateYear=year,day:number|null=null
  if(weekly){month=Number(weekly[2]);week=Number(weekly[3]);dateYear=Number(weekly[1]??year);if(month<1||month>12||week<1||week>5)return {index:null,day:null,error:'올바른 월·주차를 입력해 주세요.'}}
  else if(date){month=Number(date[2]);const d=Number(date[3]);dateYear=Number(date[1]??year);day=Date.UTC(dateYear,month-1,d);const check=new Date(day);if(check.getUTCMonth()!==month-1||check.getUTCDate()!==d)return {index:null,day:null,error:'실제로 존재하지 않는 날짜입니다.'};week=Math.min(Math.ceil(d/7),weekCols.filter(w=>w.month===month).length)}
  else return {index:null,day:null,error:`날짜(예: ${year}-01-31), 주차(예: ${year}년 1월 1주) 또는 일정 미정으로 입력해 주세요.`}
  if(dateYear!==year)return {index:dateYear<year?-1:weekCols.length,day}
  const index=weekCols.findIndex(w=>w.month===month&&w.week===week)
  return index<0?{index:null,day,error:'해당 연도에 없는 주차입니다.'}:{index,day}
}
