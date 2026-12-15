import { canonicalReportTeam } from './reportTeams'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import { normalizeReportTeam, splitReportPeople, type WorkReportRow } from './workReport'

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
export interface ReportPerson { name: string; team: string; info: Record<string,string> }
export interface ReportTemplate { dataRowCount?:number; fields?: string[]; people?: ReportPerson[]; options?: Record<string,string[]>; bytes: ArrayBuffer; sheetName: string; sheetPath: string; name: string; headerRows: number }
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
  const target = Array.from(rels.getElementsByTagNameNS('*', 'Relationship')).find((r) => r.getAttribute('Id') === id)?.getAttribute('Target')
  if (!target) throw new Error('양식의 워크시트를 찾을 수 없습니다.')
  const sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`
  const people = new Map<string, ReportPerson>()
  const options: Record<string,string[]> = {}
  sheet.eachRow((row,n) => {
    if(n<3)return
    const team=row.getCell('N').text.trim(), person=row.getCell('O').text.trim()
    if(team&&person){const key=JSON.stringify([team,person]);if(!people.has(key))people.set(key,{name:person,team,info:Object.fromEntries(['L','M','P','Q'].map(c=>[c,row.getCell(c).text.trim()]))})}
    for(const c of ['Z','AA']){const value=row.getCell(c).text.trim();if(value && !options[c]?.includes(value))options[c]=[...(options[c]??[]),value]}
  })
  const fields=['Z','AA','AB'].filter(c=>[1,2].some(n=>sheet.getCell(`${c}${n}`).text.trim()))
  let dataRowCount=0
  sheet.eachRow((row,n)=>{if(n>=3&&row.getCell('F').text.trim())dataRowCount++})
  return { dataRowCount, fields, people:[...people.values()], options, bytes, sheetName: sheet.name, sheetPath, name, headerRows: 2 }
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
      v[13] = canonicalReportTeam(r.team); v[14] = person; v[17] = '수행'
      for (const [col, value] of Object.entries(r.ow ?? {})) {
        let index = 0; for (const ch of col) index = index * 26 + ch.charCodeAt(0) - 64
        if (index >= 1 && index <= 34) v[index - 1] = ['W','X','Y','AB'].includes(col) && value.trim() && Number.isFinite(Number(value)) ? Number(value) : value || null
      }
      for(const [col,value] of Object.entries(r.peopleInfo?.[person]??{})){let index=0;for(const ch of col)index=index*26+ch.charCodeAt(0)-64;if(index>=1&&index<=34)v[index-1]=['W','X','Y','AB'].includes(col)&&value.trim()&&Number.isFinite(Number(value))?Number(value):value||null}
      if ((v[24] === null || v[24] === '') && typeof v[22] === 'number' && typeof v[23] === 'number') v[24] = v[22] * v[23]
      v[28] = r.planStart; v[29] = r.planMid; v[30] = r.planEnd; v[31] = r.actualStart; v[32] = r.actualMid; v[33] = r.actualEnd
      for(let index=28;index<34;index++){
        const value=v[index];if(typeof value!=='string')continue
        const m=value.match(/^(20\d{2})-(\d{2})-(\d{2})$/)
        if(m){const day=new Date(Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3])));if(day.getUTCFullYear()===Number(m[1])&&day.getUTCMonth()===Number(m[2])-1&&day.getUTCDate()===Number(m[3]))v[index]=day.getTime()/86400000+25569}
      }
      return v
    })
  }).map((r, i) => { r[0] = i + 1; return r })
}
// 양식의 외부 참조·서식·다른 시트는 그대로 두고 데이터 영역만 교체한다.
async function fillTemplate(template: ReportTemplate, values: (string | number | null)[][], sheetTitle?:string,rowFills:(string|null)[]=[]): Promise<Blob> {
  const zip = await JSZip.loadAsync(template.bytes)
  const doc = xml(await zip.file(template.sheetPath)!.async('string'))
  const body = doc.getElementsByTagNameNS(NS, 'sheetData')[0]
  const styleDoc=xml(await zip.file('xl/styles.xml')!.async('string'))
  const fills=styleDoc.getElementsByTagNameNS(NS,'fills')[0],xfs=styleDoc.getElementsByTagNameNS(NS,'cellXfs')[0]
  const colored=new Map<string,string>(),fillIds=new Map<string,string>()
  const colorStyle=(base:string,color:string)=>{
    const key=`${base}:${color}`;if(colored.has(key))return colored.get(key)!
    if(!fillIds.has(color)){const fill=styleDoc.createElementNS(NS,'fill'),pattern=styleDoc.createElementNS(NS,'patternFill'),fg=styleDoc.createElementNS(NS,'fgColor'),bg=styleDoc.createElementNS(NS,'bgColor');pattern.setAttribute('patternType','solid');fg.setAttribute('rgb',`FF${color}`);bg.setAttribute('indexed','64');pattern.append(fg,bg);fill.append(pattern);fillIds.set(color,String(fills.children.length));fills.append(fill);fills.setAttribute('count',String(fills.children.length))}
    const xf=xfs.children[Number(base)||0].cloneNode(true) as Element;xf.setAttribute('fillId',fillIds.get(color)!);xf.setAttribute('applyFill','1');const index=String(xfs.children.length);xfs.append(xf);xfs.setAttribute('count',String(xfs.children.length));colored.set(key,index);return index
  }
  const old = Array.from(body.children).filter((r) => Number(r.getAttribute('r')) > 2)
  const styleRow = old[0]
  const styles = new Map(Array.from(styleRow?.children ?? []).map((c) => [c.getAttribute('r')!.replace(/\d/g, ''), c.getAttribute('s')]))
  old.forEach((r) => r.remove())
  values.forEach((values, i) => {
    const styleSource = old[i] ?? styleRow
    const row = doc.createElementNS(NS, 'row')
    for (const attr of Array.from(styleSource?.attributes ?? [])) row.setAttribute(attr.name, attr.value)
    row.setAttribute('r', String(i + 3))
    const rowStyles = new Map(Array.from(styleSource?.children ?? []).map((c) => [c.getAttribute('r')!.replace(/\d/g, ''), c.getAttribute('s')]))
    values.forEach((value, c) => {
      const col = letter(c + 1); const cell = doc.createElementNS(NS, 'c'); cell.setAttribute('r', `${col}${i + 3}`)
      const style = rowStyles.get(col) ?? styles.get(col); if(rowFills[i])cell.setAttribute('s',colorStyle(style??'0',rowFills[i]!));else if (style) cell.setAttribute('s', style)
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
  zip.file(template.sheetPath, new XMLSerializer().serializeToString(doc))
  if(colored.size)zip.file('xl/styles.xml',new XMLSerializer().serializeToString(styleDoc))
  const workbook = xml(await zip.file('xl/workbook.xml')!.async('string'))
  for (const n of Array.from(workbook.getElementsByTagNameNS(NS, 'definedName'))) {
    if (n.getAttribute('name') === '_xlnm._FilterDatabase' && n.textContent?.includes(`${template.sheetName.replace(/'/g, "''")}`)) n.textContent = n.textContent.replace(/(:\$[A-Z]+\$)\d+$/, `$1${last}`)
  }
  if(sheetTitle){
    const sheet=Array.from(workbook.getElementsByTagNameNS(NS,'sheet')).find(node=>node.getAttribute('name')===template.sheetName)
    sheet?.setAttribute('name',sheetTitle)
    for(const name of Array.from(workbook.getElementsByTagNameNS(NS,'definedName')))if(name.textContent)name.textContent=name.textContent.split(template.sheetName).join(sheetTitle)
    const app=zip.file('docProps/app.xml')
    if(app){const doc=xml(await app.async('string'));for(const node of Array.from(doc.getElementsByTagNameNS('*','lpstr')))if(node.textContent===template.sheetName)node.textContent=sheetTitle;zip.file('docProps/app.xml',new XMLSerializer().serializeToString(doc))}
  }
  zip.file('xl/workbook.xml', new XMLSerializer().serializeToString(workbook))
  // 본문 수식을 교체했으므로 이전 계산 체인을 남기지 않는다. Excel이 재계산한다.
  if(zip.file('xl/calcChain.xml')){
    zip.remove('xl/calcChain.xml')
    const relPath='xl/_rels/workbook.xml.rels'
    const rel=xml(await zip.file(relPath)!.async('string'))
    for(const node of Array.from(rel.getElementsByTagNameNS('*','Relationship')))if(node.getAttribute('Type')?.endsWith('/calcChain'))node.remove()
    zip.file(relPath,new XMLSerializer().serializeToString(rel))
    const types=xml(await zip.file('[Content_Types].xml')!.async('string'))
    for(const node of Array.from(types.getElementsByTagNameNS('*','Override')))if(node.getAttribute('PartName')==='/xl/calcChain.xml')node.remove()
    zip.file('[Content_Types].xml',new XMLSerializer().serializeToString(types))
  }

  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
export async function buildWorkReportExcel(rows: WorkReportRow[], splitPeople: boolean, template: ReportTemplate | null): Promise<Blob> {
  if (!rows.length) throw new Error('다운로드할 업무를 선택해 주세요.')
  if (!template) throw new Error('기존 엑셀 양식을 먼저 불러와 주세요.')
  const enriched=rows.map(row=>({...row,peopleInfo:{...Object.fromEntries((template.people??[]).filter(p=>normalizeReportTeam(p.team)===normalizeReportTeam(row.team)&&splitReportPeople(row.assignees).includes(p.name)).map(p=>[p.name,p.info])),...row.peopleInfo}}))
  return fillTemplate(template, reportValues(enriched, splitPeople))
}

export async function buildWorkReportExcelValues(template:ReportTemplate|null,values:(string|number|null)[][],annual?:{year:number;kind:'plan'|'actual'},rowFills?:(string|null)[]):Promise<Blob>{
  if(!template)throw new Error('엑셀 양식을 불러오지 못했습니다.')
  if(!values.length)throw new Error('다운로드할 행이 없습니다.')
  const title=annual?template.sheetName.replace(/\d{2,4}년(?:계획|실적)/,`${String(annual.year).slice(-2)}년${annual.kind==='plan'?'계획':'실적'}`):undefined
  return fillTemplate(template,values,title,rowFills)
}
