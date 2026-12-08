import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import { splitReportPeople, type WorkReportRow } from './workReport'

const HEADERS = ['NO','구분','본부/공통','LV1 (업무분장)','LV2 (세부업무)','LV3 (업무명)','과제/일반','과제명','난이도','중요도','신규/개선','본부','실','팀','이름','직급','직책','수행/점검','경력','희망','지시','교육','단위업무시간','반복주기','연간소요시간','성과지표','단위','년목표','착수보고계획','중간보고계획','완료보고계획','착수보고실적','중간보고실적','완료보고실적']
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
export interface ReportTemplate { bytes: ArrayBuffer; sheetName: string; sheetPath: string; name: string; headerRows: number }
const text = (c: ExcelJS.Cell) => c.text.replace(/\s/g, '')
export async function readReportTemplate(bytes: ArrayBuffer, name: string): Promise<ReportTemplate> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(bytes)
  const sheet = wb.worksheets.find((s) => text(s.getCell('F1')).includes('LV3') && text(s.getCell('G1')).includes('과제/일반') && text(s.getCell('AC2')).includes('착수보고계획') && text(s.getCell('AH2')).includes('완료보고실적'))
  if (!sheet) throw new Error('OW 양식이 아닙니다. F열 업무명, AC~AH열 계획·실적 일정이 있는 기존 양식을 선택해 주세요.')
  const zip = await JSZip.loadAsync(bytes)
  const workbook = xml(await zip.file('xl/workbook.xml')!.async('string'))
  const id = Array.from(workbook.getElementsByTagNameNS(NS, 'sheet')).find((s) => s.getAttribute('name') === sheet.name)?.getAttribute('r:id')
  const rels = xml(await zip.file('xl/_rels/workbook.xml.rels')!.async('string'))
  const target = Array.from(rels.getElementsByTagName('Relationship')).find((r) => r.getAttribute('Id') === id)?.getAttribute('Target')
  if (!target) throw new Error('양식의 워크시트를 찾을 수 없습니다.')
  const sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`
  return { bytes, sheetName: sheet.name, sheetPath, name, headerRows: 2 }
}
function xml(s: string) {
  const d = new DOMParser().parseFromString(s, 'application/xml')
  if (d.getElementsByTagName('parsererror').length) throw new Error('엑셀 양식 구조를 읽을 수 없습니다.')
  return d
}
function letter(n: number) {
  let s = ''
  while (n > 0) { const k = (n - 1) % 26; s = String.fromCharCode(65 + k) + s; n = Math.floor((n - 1) / 26) }
  return s
}
export function reportValues(rows: WorkReportRow[], splitPeople: boolean): (string | number | null)[][] {
  return rows.flatMap((r) => {
    const names = splitPeople ? splitReportPeople(r.assignees) : [r.assignees]
    return (names.length ? names : ['']).map((person) => {
      const v: (string | number | null)[] = Array(34).fill(null)
      v[1] = r.area; v[2] = '본부'; v[3] = r.category; v[4] = r.group; v[5] = r.task; v[6] = r.type; v[7] = r.group
      v[13] = r.team; v[14] = person; v[17] = '수행'
      v[28] = r.planStart; v[29] = r.planMid; v[30] = r.planEnd; v[31] = r.actualStart; v[32] = r.actualMid; v[33] = r.actualEnd
      return v
    })
  }).map((r, i) => { r[0] = i + 1; return r })
}
// 양식의 외부 참조·서식·다른 시트는 그대로 두고 데이터 영역만 교체한다.
async function fillTemplate(template: ReportTemplate, values: (string | number | null)[][]): Promise<Blob> {
  const zip = await JSZip.loadAsync(template.bytes)
  const doc = xml(await zip.file(template.sheetPath)!.async('string'))
  const body = doc.getElementsByTagNameNS(NS, 'sheetData')[0]
  const old = Array.from(body.children).filter((r) => Number(r.getAttribute('r')) > 2)
  const styleRow = old[0]
  const styles = new Map(Array.from(styleRow?.children ?? []).map((c) => [c.getAttribute('r')!.replace(/\d/g, ''), c.getAttribute('s')]))
  old.forEach((r) => r.remove())
  values.forEach((values, i) => {
    const row = doc.createElementNS(NS, 'row'); row.setAttribute('r', String(i + 3)); row.setAttribute('ht', '42'); row.setAttribute('customHeight', '1')
    values.forEach((value, c) => {
      const col = letter(c + 1); const cell = doc.createElementNS(NS, 'c'); cell.setAttribute('r', `${col}${i + 3}`)
      const style = styles.get(col); if (style) cell.setAttribute('s', style)
      if (value !== null && value !== '') {
        if (typeof value === 'number') { const v = doc.createElementNS(NS, 'v'); v.textContent = String(value); cell.append(v) }
        else { cell.setAttribute('t', 'inlineStr'); const is = doc.createElementNS(NS, 'is'); const t = doc.createElementNS(NS, 't'); t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve'); t.textContent = value; is.append(t); cell.append(is) }
      }
      row.append(cell)
    })
    body.append(row)
  })
  const last = Math.max(3, values.length + 2)
  doc.getElementsByTagNameNS(NS, 'dimension')[0]?.setAttribute('ref', `A1:AH${last}`)
  const filter = doc.getElementsByTagNameNS(NS, 'autoFilter')[0]
  if (filter) filter.setAttribute('ref', (filter.getAttribute('ref') ?? 'A2:AH3').replace(/(:[A-Z]+)\d+$/, `$1${last}`))
  // 데이터 영역에 걸린 과거 병합은 남기면 새 행을 가리므로 해제한다. 두 줄 머리글 병합은 보존한다.
  const merges = doc.getElementsByTagNameNS(NS, 'mergeCells')[0]
  if (merges) { Array.from(merges.children).filter((m) => Number(m.getAttribute('ref')?.split(':')[0].replace(/\D/g, '')) > 2).forEach((m) => m.remove()); merges.setAttribute('count', String(merges.children.length)) }
  zip.file(template.sheetPath, new XMLSerializer().serializeToString(doc))
  const workbook = xml(await zip.file('xl/workbook.xml')!.async('string'))
  for (const n of Array.from(workbook.getElementsByTagNameNS(NS, 'definedName'))) {
    if (n.getAttribute('name') === '_xlnm._FilterDatabase' && n.textContent?.includes(`${template.sheetName.replace(/'/g, "''")}`)) n.textContent = n.textContent.replace(/(:\$[A-Z]+\$)\d+$/, `$1${last}`)
  }
  zip.file('xl/workbook.xml', new XMLSerializer().serializeToString(workbook))
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
export async function buildWorkReportExcel(rows: WorkReportRow[], splitPeople: boolean, template: ReportTemplate | null): Promise<Blob> {
  if (!rows.length) throw new Error('다운로드할 업무를 선택해 주세요.')
  const values = reportValues(rows, splitPeople)
  if (template) return fillTemplate(template, values)
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('업무실적·계획')
  ws.addRow(HEADERS); ws.addRow(HEADERS)
  const groups: [number, number, string][] = [[1,1,'NO'],[2,2,'구분'],[3,3,'본부/공통'],[4,4,'LV1 (업무분장)'],[5,5,'LV2 (세부업무)'],[6,6,'LV3 (업무명)'],[7,7,'과제/일반'],[8,8,'과제명'],[9,11,'업무정보'],[12,14,'실행조직'],[15,18,'업무수행 담당자'],[19,22,'업무배정사유'],[23,25,'업무소요시간 (h)'],[26,28,'계획 입력'],[29,31,'OW 업무 계획 (일정)'],[32,34,'OW 업무 실적 (일정)']]
  for (const [a,b,title] of groups) { ws.mergeCells(1,a,a===b?2:1,b); ws.getCell(1,a).value=title }
  values.forEach((v)=>{ const r=ws.addRow(v); r.height=42 })
  ws.columns.forEach((c,i)=>{ c.width = [3,4,7].includes(i)?28:i===5?64:i>=28?24:13 })
  ws.eachRow((r,n)=>r.eachCell({includeEmpty:true},c=>{ c.font={name:'맑은 고딕',size:10,bold:n<=2};c.alignment={vertical:'middle',wrapText:true};c.border={bottom:{style:'thin',color:{argb:'FFDADDE2'}}};if(n<=2){c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFECEEF1'}};c.alignment.horizontal='center'} }))
  ws.getRow(1).height=30; ws.getRow(2).height=30
  ws.views=[{state:'frozen',ySplit:2,xSplit:6}]; ws.autoFilter=`A2:AH${values.length+2}`
  return new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
}
