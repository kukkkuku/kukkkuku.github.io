import { readWorkReportData } from './workReportDataImport'
import { reportReviewToTasks } from './workReportReview'
import type { WorkReportRow } from './workReport'

// 업무명·담당자·직책·일정을 함께 가져온다. 색과 표 모양은 기존 추진현황 양식을 사용한다.
export async function readOWProgressSource(bytes:ArrayBuffer,name:string):Promise<{rows:WorkReportRow[];year:number|null}>{
  const parsed=await readWorkReportData(bytes,name)
  const rows=reportReviewToTasks(parsed.lines,[],{},false,true).map(row=>({...row,status:row.actualEnd?'완료':row.actualStart?'진행중':'대기'}))
  if(!rows.length)throw new Error('가져올 업무 데이터가 없습니다.')
  return {rows,year:parsed.year}
}
