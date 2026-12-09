import ExcelJS from 'exceljs'
import { reportReviewToTasks, type ReportExcelLine } from './workReportReview'
import type { WorkReportRow } from './workReport'

// 서식/열폭/색상은 가져오지 않는다. 기존 추진현황을 채울 업무 데이터만 읽는다.
export async function readOWProgressSource(bytes:ArrayBuffer,name:string):Promise<{rows:WorkReportRow[];year:number|null}>{
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(bytes)
  const compact=(cell:ExcelJS.Cell)=>cell.text.replace(/\s/g,'')
  const sheet=workbook.worksheets.find(s=>compact(s.getCell('F1')).includes('LV3')&&compact(s.getCell('G1')).includes('과제/일반')&&compact(s.getCell('AC2')).includes('착수'))
  if(!sheet)throw new Error('OW 업무계획·실적 양식을 선택해 주세요.')
  const lines:ReportExcelLine[]=[];const years=new Map<number,number>()
  const dateText=(cell:ExcelJS.Cell):string=>{
    const value=cell.value
    if(value instanceof Date)return value.toISOString().slice(0,10)
    if(typeof value==='number')return new Date((value-25569)*86400000).toISOString().slice(0,10)
    const raw=cell.text.trim(),match=raw.match(/^(20\d{2})[-./년]\s*(\d{1,2})[-./월]\s*(\d{1,2})일?$/)
    return match?`${match[1]}-${match[2].padStart(2,'0')}-${match[3].padStart(2,'0')}`:raw
  }
  sheet.eachRow((row,index)=>{
    if(index<3||!row.getCell('F').text.trim())return
    const values:(string|number|null)[]=Array(34).fill(null)
    for(const col of [1,3,4,5,6,13,14])values[col]=row.getCell(col+1).text.trim()
    for(let col=28;col<34;col++){values[col]=dateText(row.getCell(col+1));const year=String(values[col]).match(/^(20\d{2})/);if(year)years.set(Number(year[1]),(years.get(Number(year[1]))??0)+1)}
    const supervisor=/연구소장/.test(row.getCell('Q').text)
    const sourceKey=JSON.stringify([values[1],values[3],values[4],values[5],values[6],values[13],...values.slice(28)])
    lines.push({id:`ow:${index}`,sourceKey,values,supervisor})
  })
  const rows=reportReviewToTasks(lines,[]).map(row=>({...row,status:row.actualEnd?'완료':row.actualStart?'진행중':'대기'}))
  if(!rows.length)throw new Error('가져올 업무 데이터가 없습니다.')
  const year=Number(name.match(/20\d{2}/)?.[0])||[...years].sort((a,b)=>b[1]-a[1])[0]?.[0]||null
  return {rows,year}
}
