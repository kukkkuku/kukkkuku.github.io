import { reportCellText, REPORT_HEADERS, type ReportExcelLine } from './workReportReview'
import { reportSchedulePoint } from './reportSchedule'
import { normalizeReportTeam } from './workReport'
export interface ReportLiveIssue {key:string;signature:string;lineId:string;row:number;col:number;kind:'hours'|'date'|'value'|'duplicate';task:string;person:string;field:string;value:string;message:string;suggestion?:string;options?:string[]}
export function reportLiveIssues(lines:ReportExcelLine[],year:number):ReportLiveIssue[]{
  const issues:ReportLiveIssue[]=[],seen=new Map<string,ReportExcelLine>()
  const weeks=Array.from({length:12},(_,m)=>Array.from({length:5},(_,w)=>({month:m+1,week:w+1}))).flat()
  lines.forEach((line,index)=>{
    const v=line.values,t=(c:number)=>reportCellText(v[c]??null,c).trim()
    const add=(col:number,kind:ReportLiveIssue['kind'],message:string,suggestion?:string,options?:string[])=>issues.push({key:`${line.id}:${col}:${kind}`,signature:JSON.stringify([t(col),message,suggestion]),lineId:line.id,row:index+1,col,kind,task:t(5)||'업무명 미입력',person:t(14)||'담당자 미입력',field:REPORT_HEADERS[col],value:t(col),message,suggestion,options})
    if(!line.supervisor&&!t(14))add(14,'value','이 업무의 담당자가 비어 있습니다.')
    if(!t(5))add(5,'value','업무명을 입력해 주세요.')
    for(const col of [22,23,24])if(t(col)&&(!Number.isFinite(Number(t(col)))||Number(t(col))<0))add(col,'value','0 이상의 숫자가 필요합니다.')
    if([22,23,24].every(c=>t(c)&&Number.isFinite(Number(t(c))))){const expected=Number(t(22))*Number(t(23));if(Math.abs(expected-Number(t(24)))>0.001)add(24,'hours',`${t(22)}시간 × ${t(23)}회 = ${expected}시간입니다. 원본 값을 유지하거나 계산값을 적용해 주세요.`,String(expected))}
    const dates=new Map<number,ReturnType<typeof reportSchedulePoint>>()
    for(let c=28;c<34;c++)if(t(c)){
      const point=reportSchedulePoint(t(c),year,weeks);dates.set(c,point)
      if(point.error)add(c,'date',point.error)
      else if(/^20\d{2}/.test(t(c))&&Number(t(c).slice(0,4))!==year){const corrected=t(c).replace(/^20\d{2}/,String(year));add(c,'date',`작성 연도 ${year}년과 다른 날짜입니다.`,reportSchedulePoint(corrected,year,weeks).error?undefined:corrected)}
    }
    for(const [a,b] of [[28,29],[28,30],[29,30],[31,32],[31,33],[32,33]]){const first=dates.get(a),last=dates.get(b);if(first&&!first.error&&last&&!last.error&&first.index!==null&&last.index!==null&&(last.index<first.index||(first.day!==null&&last.day!==null&&last.day<first.day))&&!issues.some(i=>i.lineId===line.id&&i.col===b))add(b,'date',`${REPORT_HEADERS[a]} ${t(a)}보다 빠릅니다.`)}
    for(const [col,options]of [[6,['과제','일반','일상']],[8,['상','중','하']],[9,['상','중','하']],[10,['신규','개선']],[17,['수행','점검']]] as [number,string[]][])if(t(col)&&!options.includes(t(col)))add(col,'value',`선택 가능한 값: ${options.join(', ')}`,undefined,options)
    const identity=JSON.stringify([t(5).replace(/\s+/g,' '),normalizeReportTeam(t(13)),t(14)])
    if(!line.imported&&t(14)&&seen.has(identity)&&!seen.get(identity)?.imported)add(14,'duplicate','같은 업무·팀·담당자가 여러 행에 있습니다. 일정·공수가 다른 별도 업무인지 확인해 주세요.')
    else seen.set(identity,line)
  })
  return issues
}
export const actionableImportIssue=(issue:{message:string})=>!/팀명을 .*통일|값이 비어|머리글을 찾지|표준 항목에 연결되지/.test(issue.message)
