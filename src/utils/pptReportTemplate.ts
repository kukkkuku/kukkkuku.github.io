import { canonicalReportTeam } from './reportTeams'
// PPT 업무기준을 읽고 담당팀마다 독립된 입력 항목을 만든다.
import JSZip from 'jszip'
import { normalizeReportTeam, type WorkReportRow } from './workReport'
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
export interface PptReportCell { text: string; rowSpan: number; colSpan: number; continued: boolean; fill?: string; color?: string; size?: number; font?: string; bold?: boolean; align?: string }
export interface PptReportTable { name: string; titles: string[]; widths: number[]; heights: number[]; rows: PptReportCell[][] }
export interface PptReportTemplate { name: string; tables: PptReportTable[] }
function parse(value: string) { const d = new DOMParser().parseFromString(value,'application/xml');if(d.getElementsByTagName('parsererror').length)throw new Error('PPT의 표 구조를 읽을 수 없습니다.');return d }
function runs(el: Element) { return Array.from(el.getElementsByTagNameNS(A,'p')).map(p=>Array.from(p.getElementsByTagNameNS(A,'t')).map(t=>t.textContent??'').join('')).join('\n') }
export async function readPptReportTemplate(bytes: ArrayBuffer, name: string): Promise<PptReportTemplate> {
  const zip = await JSZip.loadAsync(bytes)
  if(!zip.file('ppt/presentation.xml'))throw new Error('PPTX 파일이 아닙니다.')
  const tables:PptReportTable[]=[]
  const slides=Object.keys(zip.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a,b)=>Number(a.match(/slide(\d+)/)![1])-Number(b.match(/slide(\d+)/)![1]))
  for(const path of slides){
    const d=parse(await zip.file(path)!.async('string'))
    const titles=Array.from(d.getElementsByTagNameNS(P,'sp')).map(s=>runs(s)).filter(Boolean)
    for(const [i,table] of Array.from(d.getElementsByTagNameNS(A,'tbl')).entries()){
      const trs=Array.from(table.children).filter(e=>e.localName==='tr')
      const widths=Array.from(table.getElementsByTagNameNS(A,'gridCol')).map(c=>Number(c.getAttribute('w')??0)/914400)
      const rows=trs.map(tr=>Array.from(tr.children).filter(c=>c.localName==='tc').map(c=>{
        const props=Array.from(c.children).find(e=>e.localName==='tcPr')
        const paint=props&&Array.from(props.children).find(e=>e.localName==='solidFill')
        const fill=paint?.getElementsByTagNameNS(A,'srgbClr')[0]?.getAttribute('val')??undefined
        const rpr=c.getElementsByTagNameNS(A,'rPr')[0]??c.getElementsByTagNameNS(A,'defRPr')[0]
        const color=rpr?.getElementsByTagNameNS(A,'srgbClr')[0]?.getAttribute('val')??undefined
        const ppr=c.getElementsByTagNameNS(A,'pPr')[0]
        return {text:runs(c),rowSpan:Number(c.getAttribute('rowSpan')??1),colSpan:Number(c.getAttribute('gridSpan')??1),continued:c.getAttribute('vMerge')==='1'||c.getAttribute('hMerge')==='1',fill,color,size:rpr?.hasAttribute('sz')?Number(rpr.getAttribute('sz'))/100:undefined,font:rpr?.getElementsByTagNameNS(A,'ea')[0]?.getAttribute('typeface')??rpr?.getElementsByTagNameNS(A,'latin')[0]?.getAttribute('typeface')??undefined,bold:rpr?.getAttribute('b')==='1',align:ppr?.getAttribute('algn')??undefined}
      }))
      if(rows.length&&widths.length)tables.push({name:`슬라이드 ${path.match(/slide(\d+)/)![1]}${i?` 표 ${i+1}`:''}`,titles,widths,heights:trs.map(r=>Number(r.getAttribute('h')??0)/12700),rows})
    }
  }
  if(!tables.length)throw new Error('편집 가능한 표를 찾지 못했습니다. 이미지로 붙인 표는 변환할 수 없습니다.')
  return {name,tables}
}
export function pptCriteriaRows(template: PptReportTemplate): WorkReportRow[] {
  const result: WorkReportRow[] = []
  for (const table of template.tables) {
    if (table.widths.length !== 7 || !table.rows[0]?.[1]?.text.includes('LV1') || !table.rows[0]?.[4]?.text.includes('LV3')) throw new Error('No·LV1·LV2·구분·LV3·주관부서·비고의 7열 업무기준 PPT를 선택해 주세요.')
    const inherited: string[] = []
    table.rows.slice(1).forEach((cells, index) => {
      const values = cells.map((c,i) => c.continued ? inherited[i] ?? '' : (inherited[i] = c.text))
      if (!values[4]?.trim()) return
      const category = values[1].replace(/\s+/g, ' ').trim()
      const teams = splitPptTeams(values[5])
      for(const team of teams.length?teams:[''])result.push({ key: `ppt:${template.name}:${table.name}:${index}${teams.length>1?`:team:${encodeURIComponent(team.replace(/\s/g,'').replace(/팀$/,'').replace(/oneplatformt$/i,'OnePlatform').toLocaleLowerCase())}`:''}`, sourceRow: index + 1,
        area: category.match(/SW\s*디자인|브랜드\s*디자인|제품\s*디자인/)?.[0].replace(/\s/g,'') ?? '',
        category, focus: values[3].trim() === '중점', group: values[2].replace(/\s+/g,' ').trim(), task: values[4],
        type: ['중점','과제'].includes(values[3].trim()) ? '과제' : ['일상','일반'].includes(values[3].trim()) ? values[3].trim() : '',
        team: canonicalReportTeam(team), assignees: '', status: '', planStart: '', planMid: '', planEnd: '', actualStart: '', actualMid: '', actualEnd: '', months: [],
        sourceNote: [values[0], values[6]].filter(Boolean).join(' · '), ow: {C:'',R:''},
      })
    })
  }
  return result
}
export function pptCriteriaYear(template: PptReportTemplate): number | null {
  const text = template.tables.flatMap(t=>t.titles).join(' ')
  const match = text.match(/(20\d{2}|[’']\d{2})\s*년/)
  return match ? Number(match[1].replace(/[’']/,'20')) : null
}

export function splitPptTeams(value:string):string[]{
  const teams=new Map<string,string>()
  for(const part of value.split(/[,，、/／\n;；·ㆍ&＆]+/)){
    const name=part.replace(/\s+/g,' ').trim()
    if(name&&!teams.has(normalizeReportTeam(name)))teams.set(normalizeReportTeam(name),name)
  }
  return [...teams.values()]
}
