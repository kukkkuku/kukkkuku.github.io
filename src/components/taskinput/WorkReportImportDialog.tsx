import { useState } from 'react'
import Modal from '../ui/Modal'
import Button from '../Button'
import Select from '../ui/Select'
import type { ReportDataImport, ReportImportAudit } from '../../utils/workReportDataImport'
import type { ReportFileKind } from '../../utils/workReportAnnual'
import type { ReportDocument } from '../../utils/workReportDocuments'
export default function WorkReportImportDialog({reconciliation,appendMode=false,fixedYear,fixedKind,preview,audit,outputTemplateName,fallbackYear,documents=[],onClose,onApply,onTemplateOnly}:{reconciliation?:{excluded:number;updated:number};appendMode?:boolean;fixedYear?:number;fixedKind?:ReportFileKind;preview?:ReportDataImport;audit?:ReportImportAudit;outputTemplateName?:string;fallbackYear?:number;documents?:ReportDocument[];onClose:()=>void;onApply?:(year:number,kind:ReportFileKind)=>void;onTemplateOnly?:()=>void}){
  const [year,setYear]=useState(fixedYear??preview?.year??fallbackYear??new Date().getFullYear())
  const [kind,setKind]=useState<ReportFileKind>(fixedKind??preview?.kind??'plan')
  const [query,setQuery]=useState('')
  const [page,setPage]=useState(0)
  const data=preview??audit!
  const issues=data.issues.filter(i=>!query||`${i.sheet} ${i.cell} ${i.field} ${i.value} ${i.message}`.toLowerCase().includes(query.toLowerCase()))
  const pageCount=Math.max(1,Math.ceil(issues.length/100))
  return <Modal title={preview?'엑셀 데이터 가져오기':'엑셀 가져오기 확인 내역'} size="report" onClose={onClose} footer={<>{onTemplateOnly&&<Button variant="ghost" onClick={onTemplateOnly}>양식만 사용 (현재 업무 유지)</Button>}<Button onClick={onClose}>{preview?'취소':'닫기'}</Button>{preview&&<Button variant="primary" disabled={!Number.isInteger(year)||year<2000||year>2100} onClick={()=>onApply?.(year,kind)}>{appendMode?'현재 작성본에 반영':'데이터·양식 함께 가져오기'} ({data.imported}행)</Button>}</>}>
    <div className="space-y-3"><p className="text-sm">{data.name} · {data.imported}행{data.skipped>0&&` · 업무명 없는 ${data.skipped}행 제외`}</p><p className="text-xs text-label-2">{data.sheet}{preview&&` · 출력 양식: ${outputTemplateName}`}</p>
    {preview&&<><div className="flex items-center gap-3"><label className="flex items-center gap-2 text-sm">연도<input aria-label="가져오기 연도" disabled={fixedYear!==undefined} type="number" min={2000} max={2100} value={year} onChange={e=>setYear(Number(e.target.value))} className="h-8 w-24 rounded-control border border-separator px-2"/></label><Select disabled={!!fixedKind} aria-label="가져오기 구분" value={kind} onChange={e=>setKind(e.target.value as ReportFileKind)}><option value="plan">업무계획</option><option value="actual">업무실적</option></Select></div><p className="text-xs text-label-2">같은 과제명(L3)은 원본 엑셀 명단을 기준으로 PPT 자동 생성 행을 교체합니다. 원본에 없는 자동 생성 담당자는 제외하며, 직접 추가한 담당자는 유지합니다. 나머지 새 업무·담당자 행은 추가하고 중복은 건너뜁니다. 추가된 행은 주황색으로 표시하며, 저장 전까지 기존 저장본은 유지됩니다.</p>{!appendMode&&documents.some(d=>d.year===year&&d.kind===kind)&&<p className="text-sm text-warning">같은 연도의 저장본이 있습니다. 별도 작성본은 ‘다시 만들기 → 새 작성본 만들기’로 먼저 만들어 주세요.</p>}{kind==='plan'&&preview.kind==='actual'&&<p className="text-sm text-warning">실적 날짜도 포함된 파일입니다. 값은 보관되지만 계획 다운로드에는 실적 날짜가 제외됩니다.</p>}</>}
    {preview&&reconciliation&&(reconciliation.excluded+reconciliation.updated>0)&&<p role="status" className="rounded-control bg-warning-soft p-3 text-sm">PPT 자동 생성 행: 원본 명단에 없는 {reconciliation.excluded}행 제외 · 원본에 있는 {reconciliation.updated}행 값 교체. 공수·직급·일정은 원본 값을 사용합니다.</p>}
    {data.issues.length?<><p className="text-sm font-medium">확인할 항목 {data.issues.length}건</p><input aria-label="확인 내역 검색" placeholder="셀·항목·내용 검색" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}} className="h-8 w-64 rounded-control border border-separator px-2 text-sm"/><div className="max-h-[45vh] overflow-auto"><table className="w-full text-left text-xs"><thead className="sticky top-0 bg-subtle"><tr>{['위치 / 항목','원본 값','확인 내용 / 처리'].map(t=><th key={t} className="p-2">{t}</th>)}</tr></thead><tbody>{issues.slice(page*100,(page+1)*100).map((issue,i)=><tr key={i} className="border-t border-separator align-top"><td className="p-2">{issue.sheet}!{issue.cell}<br/>{issue.field}</td><td className="max-w-48 break-words p-2">{issue.value||'빈 값'}</td><td className="p-2">{issue.message}<p className="mt-1 text-label-2">{issue.action}</p></td></tr>)}</tbody></table></div><div className="flex items-center gap-2 text-xs"><Button size="sm" disabled={page===0} onClick={()=>setPage(p=>p-1)}>이전</Button><span>{page+1} / {pageCount} · {issues.length}건</span><Button size="sm" disabled={page+1>=pageCount} onClick={()=>setPage(p=>p+1)}>다음</Button></div></>:<p className="text-sm">양식·값 검사에서 확인할 항목이 없습니다.</p>}
    <p className="text-xs text-label-2">업로드 당시 검사 결과입니다. 값은 엑셀 모드와 업무 보기에서 수정할 수 있습니다. 표준 OW 파일은 업로드한 양식을 유지하며, 다른 열 배치는 기본 OW 양식으로 출력합니다.</p>
    </div>
  </Modal>
}
