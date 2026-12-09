import { useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import Modal from '../ui/Modal'
import Button from '../Button'
import { readOWProgressSource } from '../../utils/workReportImport'
import { workReportToProgress } from '../../utils/workReportProgress'
import type { WorkReportRow } from '../../utils/workReport'
import type { ProgressData } from '../../utils/progressBoard'
export default function OWProgressDialog({defaultYear,rows:currentRows,takenYears,onCreate,onClose}:{defaultYear:number;rows?:WorkReportRow[];takenYears:number[];onCreate:(data:ProgressData)=>void;onClose:()=>void}){
  const [year,setYear]=useState(defaultYear),[rows,setRows]=useState<WorkReportRow[]>(currentRows??[]),[file,setFile]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const input=useRef<HTMLInputElement>(null),clash=takenYears.includes(year)
  async function load(file:File){setBusy(true);setError('');try{const data=await readOWProgressSource(await file.arrayBuffer(),file.name);setRows(data.rows);if(data.year)setYear(data.year);setFile(file.name)}catch(e){setError(e instanceof Error?e.message:'파일을 읽지 못했습니다.')}finally{setBusy(false);if(input.current)input.current.value=''}}
  function create(){try{const data=workReportToProgress(rows,year);onCreate(data);onClose()}catch(e){setError(e instanceof Error?e.message:'추진현황을 만들지 못했습니다.')}}
  return <Modal title="업무계획·실적으로 추진현황 만들기" size="md" busy={busy} onClose={onClose} sub="업무 데이터만 가져오고, 표·월별 일정은 기존 추진현황 형식을 사용합니다." footer={<><Button onClick={onClose}>취소</Button><Button variant="primary" disabled={busy||!rows.length||clash||year<2000||year>2100} onClick={create}>추진현황 만들기</Button></>}><div className="space-y-4"><div className="flex items-center gap-2"><span className="text-sm text-label-2">연도</span><input aria-label="추진현황 생성 연도" className="h-8 w-24 rounded-control border border-separator px-2 text-sm" type="number" min={2000} max={2100} value={year} onChange={e=>setYear(Number(e.target.value))}/></div><div className="flex flex-wrap items-center gap-2">{currentRows&&<Button size="sm" onClick={()=>{setRows(currentRows);setFile('');setError('')}}>현재 작성본 사용</Button>}<Button size="sm" disabled={busy} onClick={()=>input.current?.click()}><Upload size={14}/>OW 엑셀 불러오기</Button><input ref={input} aria-label="OW 업무계획·실적 파일" type="file" accept=".xlsx" className="hidden" onChange={e=>{const file=e.target.files?.[0];if(file)void load(file)}}/></div><p className="text-sm text-label-2">{file|| (currentRows?'현재 업무계획·실적 작성본':'완성한 OW 엑셀 파일을 선택해 주세요.')}{rows.length>0&&` · ${rows.length}개 업무`}</p><p className="text-xs text-label-3">업무명·구분·담당팀·담당자와 계획·실적 일정을 가져옵니다. 기존 추진현황을 덮어쓰지 않습니다.</p>{clash&&<p role="alert" className="text-sm text-danger">이 연도의 추진현황이 이미 있습니다. 새 연도를 선택해 주세요.</p>}{error&&<p role="alert" className="text-sm text-danger">{error}</p>}</div></Modal>
}
