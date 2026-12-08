// PPT의 원래 표를 엑셀로 옮긴다. 임의 OW 열을 추가하거나 추진현황 값으로 덮어쓰지 않는다.
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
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
export async function buildPptReportExcel(template:PptReportTemplate):Promise<Blob>{
  const wb=new ExcelJS.Workbook()
  for(const table of template.tables){
    const ws=wb.addWorksheet(table.name.slice(0,31));const columns=table.widths.length
    let top=1
    for(const title of table.titles){ws.mergeCells(top,1,top,columns);const c=ws.getCell(top,1);c.value=title;c.font={name:'맑은 고딕',size:14,bold:true};c.alignment={vertical:'middle',wrapText:true};ws.getRow(top).height=30;top++}
    if(table.titles.length)top++
    table.widths.forEach((w,i)=>{ws.getColumn(i+1).width=Math.max(6,w*13)})
    table.rows.forEach((row,ri)=>{
      ws.getRow(top+ri).height=Math.max(table.heights[ri]??20,20)
      row.forEach((value,ci)=>{
        if(value.continued)return
        const r=top+ri,c=ci+1,cell=ws.getCell(r,c)
        if(value.rowSpan>1||value.colSpan>1)ws.mergeCells(r,c,r+value.rowSpan-1,c+value.colSpan-1)
        cell.value=value.text;cell.font={name:value.font??'맑은 고딕',size:value.size??10,bold:value.bold,color:{argb:`FF${value.color??'18181B'}`}}
        cell.alignment={vertical:'middle',wrapText:true,horizontal:value.align==='ctr'?'center':value.align==='r'?'right':'left'}
        cell.border={top:{style:'thin',color:{argb:'FF909090'}},bottom:{style:'thin',color:{argb:'FF909090'}},left:{style:'thin',color:{argb:'FF909090'}},right:{style:'thin',color:{argb:'FF909090'}}}
        if(value.fill)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:`FF${value.fill}`}}
      })
    })
    ws.views=[{state:'frozen',ySplit:top}];ws.pageSetup={orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0};ws.pageSetup.printArea=`A1:${ws.getColumn(columns).letter}${top+table.rows.length-1}`
  }
  return new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
}
