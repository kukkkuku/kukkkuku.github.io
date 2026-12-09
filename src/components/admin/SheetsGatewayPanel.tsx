import { verifySheetsGateway } from '../../utils/sheetSources'
import { useState } from 'react'
import { Copy, LockKeyhole, PlugZap } from 'lucide-react'
import Button from '../Button'
import { SHEETS_GATEWAY_URL, gatewayConfigured, validGatewayUrl } from '../../utils/sheetsGateway'
import { toast } from '../ui/Toast'

export default function SheetsGatewayPanel({spreadsheetId}:{spreadsheetId?:string}){
  const [busy,setBusy]=useState(false),[result,setResult]=useState('')
  const client=import.meta.env.VITE_GOOGLE_CLIENT_ID??''
  async function check(){
    setBusy(true);setResult('')
    try{
      if(!validGatewayUrl(SHEETS_GATEWAY_URL))throw new Error('배포한 저장 창구 주소를 먼저 연결해 주세요.')
      const response=await fetch(SHEETS_GATEWAY_URL,{credentials:'omit',signal:AbortSignal.timeout(20000)})
      const data=await response.json()
      if(!response.ok||data.version!=='pace-sheets-gateway-v1'||!data.configured)throw new Error('저장 프로그램의 배포·앱 ID 설정을 확인해 주세요.')
      if(spreadsheetId){await verifySheetsGateway(spreadsheetId);setResult('공통 저장 창구·사용자 인증·시트 접근을 확인했습니다.')}
      else setResult('저장 프로그램 응답을 확인했습니다. 시트를 연결하면 사용자·시트 접근도 확인합니다.')
    }catch(e){setResult(e instanceof Error?e.message:'저장 창구 연결을 확인하지 못했습니다.')}
    finally{setBusy(false)}
  }
  return <section className="rounded-card border border-separator p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-sm font-semibold"><LockKeyhole size={16}/>동시 업로드 방지</h3><span className={`text-xs ${gatewayConfigured()?'text-accent':'text-label-2'}`}>{gatewayConfigured()?'공통 저장 창구 사용':'공통 저장 창구 미연결'}</span></div><p className="mt-2 text-xs leading-relaxed text-label-2">{gatewayConfigured()?'앱 저장은 공통 창구를 거칩니다. 다른 사람이 저장 중이면 대기 안내를 표시하고 작성 내용은 유지합니다.':'아직 기존 직접 저장 방식입니다. Apps Script를 배포하고 발급된 웹 앱 주소를 앱에 연결해야 모든 사용자에게 적용됩니다.'}</p><div className="mt-3 flex flex-wrap items-center gap-2">{client&&<Button size="sm" onClick={()=>void navigator.clipboard.writeText(client).then(()=>toast('설정용 앱 ID를 복사했습니다.'))}><Copy size={14}/>설정용 앱 ID 복사</Button>}{gatewayConfigured()&&<Button size="sm" disabled={busy} onClick={()=>void check()}><PlugZap size={14}/>{busy?'확인 중…':'연결 확인'}</Button>}</div>{result&&<p role="status" className="mt-2 text-xs text-label-2">{result}</p>}</section>
}
