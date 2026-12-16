import { isProductOfficeHead } from './reportAssignments'
import { isReportDirector, isResearchDirectorTitle, normalizeReportName } from './reportDirectors'
import { isUnscheduledReportDate } from './reportSchedule'
import ExcelJS from 'exceljs'
import { REPORT_HEADERS, type ReportCell, type ReportExcelLine } from './workReportReview'
import type { ReportFileKind } from './workReportAnnual'
import { reportTaskIdentity } from './reportTaskIdentity'
import { canonicalReportTeam } from './reportTeams'

export interface ReportImportIssue { sheet:string; cell:string; field:string; value:string; message:string; action:string }
export interface ReportImportAudit { name:string; sheet:string; issues:ReportImportIssue[]; skipped:number; imported:number }
export interface ReportDataImport extends ReportImportAudit { lines:ReportExcelLine[]; year:number|null; kind:ReportFileKind }
const compact=(s:string)=>s.replace(/[\s()（）·]/g,'').toLowerCase()
const aliases:Record<number,string[]>={0:['NO','번호'],2:['본부/공통','본부공통'],3:['LV1','LV1업무분장'],4:['LV2','LV2세부업무'],5:['LV3','LV3업무명','업무명'],6:['과제/일반','과제분류','과제/일반/일상'],23:['반복주기','반복횟수'],27:['년목표','연간목표'],28:['착수보고계획','착수계획'],29:['중간보고계획','중간계획'],30:['완료보고계획','완료계획'],31:['착수보고실적','착수실적'],32:['중간보고실적','중간실적'],33:['완료보고실적','완료실적']}
const letter=(n:number)=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s}
function columns(sheet:ExcelJS.Worksheet){
  const result=new Map<number,number>()
  for(let c=1;c<=Math.min(sheet.columnCount,150);c++){
    const labels=[sheet.getCell(1,c).text,sheet.getCell(2,c).text].map(compact)
    for(let i=0;i<34;i++)if(!result.has(i)&&(aliases[i]??[REPORT_HEADERS[i]]).some(name=>labels.includes(compact(name))))result.set(i,c)
  }
  return result
}
function isoDate(value:unknown,date1904:boolean):string|null{
  let d:Date
  if(value instanceof Date)d=value
  else if(typeof value==='number'&&value>=0&&value<100000)d=new Date((value-(date1904?24107:25569))*86400000)
  else if(typeof value==='string'){
    const m=value.trim().match(/^(20\d{2})[-./년]\s*(\d{1,2})[-./월]\s*(\d{1,2})일?\s*$/)
    if(!m)return null
    const text=`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`
    d=new Date(`${text}T00:00:00Z`)
    return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===text?text:null
  }else return null
  return Number.isFinite(d.getTime())?d.toISOString().slice(0,10):null
}
export async function readWorkReportData(bytes:ArrayBuffer,name:string):Promise<ReportDataImport>{
  if(bytes.byteLength>30*1024*1024)throw new Error('30MB 이하의 엑셀 파일을 선택해 주세요.')
  const wb=new ExcelJS.Workbook()
  try{await wb.xlsx.load(bytes)}catch{throw new Error('엑셀 파일을 읽지 못했습니다. 암호를 해제하고 .xlsx 형식으로 저장한 뒤 다시 선택해 주세요.')}
  const candidates=wb.worksheets.map(sheet=>({sheet,map:columns(sheet)})).filter(x=>x.map.has(5)&&x.map.has(3))
  if(!candidates.length)throw new Error('업무명(LV3)과 업무분장(LV1) 열을 찾지 못했습니다. OW 업무계획·실적 파일의 1~2행 머리글을 확인해 주세요.')
  // 여러 업무 시트는 누락 없이 모두 읽는다. 참고/코드 시트는 포함하지 않는다.
  const directors=new Set<string>(['김의석'])
  for(const {sheet,map}of candidates)sheet.eachRow((row,index)=>{if(index>=3&&map.has(14)&&map.has(16)&&isResearchDirectorTitle(row.getCell(map.get(16)!).text))directors.add(normalizeReportName(row.getCell(map.get(14)!).text))})
  const issues:ReportImportIssue[]=[],lines:ReportExcelLine[]=[],years=new Map<number,number>();let skipped=0
  const groups=new Map<string,string>()
  for(const {sheet,map} of candidates){
    const missing=Array.from({length:34},(_,i)=>i).filter(i=>i!==0&&!map.has(i))
    for(const col of missing)issues.push({sheet:sheet.name,cell:`${letter(col)}1:2`,field:REPORT_HEADERS[col],value:'',message:'연결할 머리글을 찾지 못했습니다.',action:'이 항목은 빈 값으로 가져옵니다. 원본 머리글을 확인하거나 가져온 뒤 입력해 주세요.'})
    const add=(row:number,col:number,value:string,message:string,action='원본 값을 유지했습니다. 가져온 뒤 수정해 주세요.')=>issues.push({sheet:sheet.name,cell:`${letter((map.get(col)??col+1)-1)}${row}`,field:REPORT_HEADERS[col],value,message,action})
    sheet.eachRow((row,index)=>{
      if(index<3)return
      const texts=Array.from({length:34},(_,i)=>map.has(i)?row.getCell(map.get(i)!).text.trim():'')
      if(!texts.slice(1).some(Boolean))return
      if(!texts[5]){skipped++;add(index,5,'','업무명이 없어 이 행을 가져오지 않았습니다.','원본 엑셀에 업무명을 입력하고 다시 불러와 주세요.');return}
      const values:ReportCell[]=texts.map(v=>v||null)
      for(let col=0;col<34;col++){
        const cell=map.has(col)?row.getCell(map.get(col)!):null;if(!cell)continue
        let v=cell.value
        if(v&&typeof v==='object'&&'formula' in v){
          if(v.result===undefined){values[col]=`=${v.formula}`;add(index,col,values[col] as string,'수식의 계산 결과가 없습니다.','수식을 텍스트로 보관했습니다. Excel에서 재계산 후 다시 불러오거나 값을 입력해 주세요.');continue}
          v=v.result as ExcelJS.CellValue
        }
        if(v&&typeof v==='object'&&'error' in v){add(index,col,cell.text,'엑셀 오류 값입니다.');continue}
        if(col>=28&&texts[col]){
          const date=isoDate(v,!!wb.properties.date1904)??isoDate(texts[col],false)
          if(date){values[col]=date;const year=Number(date.slice(0,4));if(col<=30)years.set(year,(years.get(year)??0)+1)}
          else if(!isUnscheduledReportDate(texts[col]))add(index,col,texts[col],'날짜를 해석할 수 없습니다. 예: 2027-01-31')
        }else if([22,23,24,27].includes(col)&&texts[col]){
          const n=typeof v==='number'?v:Number(texts[col].replace(/,/g,''))
          if(Number.isFinite(n)){values[col]=n;if(col!==27&&n<0)add(index,col,texts[col],'공수·반복 횟수는 0 이상인지 확인해 주세요.')}
          else if(col!==27)add(index,col,texts[col],'숫자로 해석할 수 없습니다.')
        }
      }
      for(const [col,allowed] of [[1,['브랜드디자인','제품디자인','SW디자인','ESG과제']],[6,['과제','일반','일상']],[8,['상','중','하']],[9,['상','중','하']],[10,['신규','개선']],[17,['수행','점검']]] as [number,string[]][]){
        if(texts[col]&&!allowed.some(a=>compact(a)===compact(texts[col])))add(index,col,texts[col],`선택 항목(${allowed.join('/')})과 다릅니다.`)
      }
      for(const col of [18,19,20,21])if(texts[col]&&!['○','◯','O','o','ㅇ'].includes(texts[col]))add(index,col,texts[col],'업무배정사유의 동그라미 표기와 다릅니다.')
      for(const col of [3,4,13,14])if(!texts[col])add(index,col,'','값이 비어 있습니다.','빈 값으로 가져왔습니다. 필요한 경우 입력해 주세요.')
      if(typeof values[22]==='number'&&typeof values[23]==='number'&&typeof values[24]==='number'&&Math.abs(values[22]*values[23]-values[24])>0.001)add(index,24,String(values[24]),'연간소요시간이 단위업무시간 × 반복주기와 다릅니다.')
      for(const [a,b] of [[28,29],[28,30],[29,30],[31,32],[31,33],[32,33]])if(/^20\d{2}-\d{2}-\d{2}$/.test(String(values[a]))&&/^20\d{2}-\d{2}-\d{2}$/.test(String(values[b]))&&String(values[a])>String(values[b]))add(index,b,String(values[b]),'앞 단계보다 날짜가 빠릅니다.')
      const team=canonicalReportTeam(texts[13]);if(team!==texts[13]){values[13]=team;add(index,13,texts[13],`팀명을 ${team}(으)로 통일했습니다.`,'통일된 팀명으로 가져옵니다.')}
      for(let c=1;c<=sheet.columnCount;c++)if(![...map.values()].includes(c)&&row.getCell(c).text.trim())issues.push({sheet:sheet.name,cell:`${letter(c-1)}${index}`,field:'추가 열',value:row.getCell(c).text,message:'OW 표준 항목에 연결되지 않은 열입니다.',action:'이 값은 가져오지 않습니다. 필요한 내용은 원본 파일에서 표준 항목으로 옮겨 주세요.'})
      const group=JSON.stringify([reportTaskIdentity(String(values[5]??'')),team])
      if(!groups.has(group))groups.set(group,`manual:ow:${sheet.id}:group:${groups.size}`)
      let sourceKey=groups.get(group)!
      const reviewer=isReportDirector(texts[14],{Q:texts[16]},directors)?'director':isProductOfficeHead(texts[14])&&/실장/.test(texts[16].replace(/\s/g,''))?'officeHead':undefined
      let supervisor=!!reviewer
      if(supervisor){
        const parent=[...lines].reverse().find(l=>!l.supervisor&&l.id.startsWith(`ow:${sheet.id}:`)&&[3,4,5].every(c=>l.values[c]===values[c]))
        if(parent)sourceKey=parent.sourceKey
        else{supervisor=false;add(index,16,texts[16],'연결할 업무 담당자 행을 찾지 못했습니다.','독립 행으로 보관했습니다. 업무 연결을 확인해 주세요.')}
      }
      if(lines.some(l=>l.sourceKey===sourceKey&&l.values[14]===values[14]))add(index,14,texts[14],'같은 업무에 동일 담당자 행이 여러 개 있습니다.','행은 모두 보관했습니다. 중복 여부를 확인해 주세요.')
      lines.push({id:`ow:${sheet.id}:${index}`,sourceKey,values,supervisor,reviewer,imported:true})
    })
  }
  if(!lines.length)throw new Error('가져올 업무 행이 없습니다. 3행 이후의 업무명(LV3)을 확인해 주세요.')
  const fileYear=name.match(/(?:^|[^\d])(20\d{2})\s*년/);const year=fileYear?Number(fileYear[1]):[...years].sort((a,b)=>b[1]-a[1])[0]?.[0]??null
  const kind:ReportFileKind=lines.some(l=>l.values.slice(31).some(v=>v!==null&&v!==''))?'actual':'plan'
  return {name,sheet:candidates.map(x=>x.sheet.name).join(', '),issues,skipped,imported:lines.length,lines,year,kind}
}
