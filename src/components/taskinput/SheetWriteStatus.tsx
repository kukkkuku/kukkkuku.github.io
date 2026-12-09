import { useEffect, useSyncExternalStore } from 'react'
import { LockKeyhole, CloudUpload } from 'lucide-react'
import { gatewayConfigured, readWriteStatus, subscribeWriteStatus } from '../../utils/sheetsGateway'
import { getSheetWriteOwner } from '../../utils/sheetSources'

export default function SheetWriteStatus({spreadsheetId}:{spreadsheetId:string}){
  const state=useSyncExternalStore(subscribeWriteStatus,()=>readWriteStatus(spreadsheetId))
  useEffect(()=>{
    if(!gatewayConfigured())return
    let stopped=false,pending=false
    const poll=async()=>{if(stopped||pending||document.hidden)return;pending=true;try{await getSheetWriteOwner(spreadsheetId)}catch{/* 다음 저장 때 오류를 안내한다. 토큰 창은 자동으로 열지 않는다. */}finally{pending=false}}
    void poll();const timer=setInterval(()=>void poll(),5000)
    return()=>{stopped=true;clearInterval(timer)}
  },[spreadsheetId])
  if(!gatewayConfigured()||state.state==='idle')return null
  const writing=state.state==='writing'||state.state==='acquiring'
  const label=state.state==='acquiring'?'저장 순서 확인 중…':state.state==='writing'?'내가 업로드 중입니다':state.state==='uncertain'?'이전 업로드 결과를 확인해 주세요':state.owner?`${state.owner.ownerName}님이 업로드 중입니다`:'저장 대기 · 다시 시도해 주세요'
  return <div role="status" className={`flex items-center gap-2 rounded-control px-3 py-2 text-xs ${writing?'bg-accent-soft text-accent':'bg-warning-soft text-label-2'}`} title={state.message}>{writing?<CloudUpload size={14}/>:<LockKeyhole size={14}/>}<span>{label}{!writing&&' · 작성한 내용은 유지됩니다.'}</span></div>
}
