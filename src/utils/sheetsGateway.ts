// 공통 배포 주소는 비밀키가 아니다. 사용자 토큰과 명단/시트 권한을 서버에서 검증한다.
const DEPLOYED_GATEWAY_URL = 'https://script.google.com/macros/s/AKfycbxcx1BM6MG7-KwB_gjYgwfgbzOVsUVSDH7ImhrxXGR_bhupc56A0LmEfDMVBC1G9t8E/exec'
const gatewayOverride = import.meta.env.VITE_SHEETS_GATEWAY_URL?.trim()
// 비상 복구용 off는 관리자 빌드 설정에서만 허용한다. 연결 실패 시 직접 저장으로 자동 우회하지 않는다.
export const SHEETS_GATEWAY_URL = gatewayOverride === 'off' ? '' : gatewayOverride || DEPLOYED_GATEWAY_URL
export const gatewayConfigured = () => !!SHEETS_GATEWAY_URL
export interface WriteOwner {ownerName:string;ownerEmail?:string;expiresAt:number;uncertain?:boolean}
export interface SheetWriteLease {resourceId:string;id:string;secret:string;expiresAt:number;closeWatch?:boolean}
export interface WriteStatus {state:'idle'|'acquiring'|'writing'|'blocked'|'uncertain';owner?:WriteOwner;message?:string}
export class SheetsGatewayError extends Error {
  constructor(public code:string,message:string,public details?:{status?:number;owner?:WriteOwner}){super(message);this.name='SheetsGatewayError'}
  get status(){return this.details?.status}
}
const states=new Map<string,WriteStatus>(),listeners=new Set<()=>void>(),idle:WriteStatus={state:'idle'}
export const readWriteStatus=(id:string)=>states.get(id)??idle
export function subscribeWriteStatus(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn)}}
function status(id:string,value:WriteStatus){states.set(id,value);listeners.forEach(fn=>fn())}
export function validGatewayUrl(url:string){return /^https:\/\/script\.google\.com\/macros\/s\/[-_A-Za-z0-9]+\/exec$/.test(url)}
async function request<T>(token:string,payload:Record<string,unknown>):Promise<T>{
  if(!validGatewayUrl(SHEETS_GATEWAY_URL))throw new SheetsGatewayError('NOT_CONFIGURED','공통 저장 창구 주소를 확인해 주세요.')
  let response:Response
  try{response=await fetch(SHEETS_GATEWAY_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',redirect:'follow',body:JSON.stringify({...payload,accessToken:token}),signal:AbortSignal.timeout(90000)})}
  catch{throw new SheetsGatewayError('TRANSPORT','공통 저장 창구 응답을 받지 못했습니다. 작성 내용은 유지됩니다.')}
  let result:{ok:boolean;data:T;error?:{code:string;message:string;details?:{status?:number;owner?:WriteOwner}}}
  try{result=await response.json()}catch{throw new SheetsGatewayError('TRANSPORT','저장 창구의 배포·접근 설정을 확인해 주세요.')}
  if(!response.ok||!result.ok)throw new SheetsGatewayError(result.error?.code??'SERVER_ERROR',result.error?.message??'공통 저장에 실패했습니다.',result.error?.details)
  return result.data
}
export async function gatewayStatus(token:string,id:string):Promise<WriteOwner|null>{
  const owner=await request<WriteOwner|null>(token,{action:'status',resourceId:id})
  const current=readWriteStatus(id)
  if(current.state!=='writing'&&current.state!=='acquiring')status(id,owner?{state:owner.uncertain?'uncertain':'blocked',owner}:{state:'idle'})
  return owner
}
export async function withGatewayLease<T>(token:string,resourceId:string,operation:(lease:SheetWriteLease)=>Promise<T>,watchTabs:string[]=[]):Promise<T>{
  status(resourceId,{state:'acquiring'})
  let lease:SheetWriteLease|undefined,heartbeat:ReturnType<typeof setInterval>|undefined
  try{
    const granted=await request<{id:string;secret:string;expiresAt:number;ownerName:string}>(token,{action:'acquire',resourceId,watchTabs})
    lease={...granted,resourceId};status(resourceId,{state:'writing',owner:{ownerName:granted.ownerName,expiresAt:granted.expiresAt}})
    // 120초 임대는 갱신한다. 서버가 쓰기를 실행하는 동안에는 서버 잠금도 유지된다.
    let renewing=false
    heartbeat=setInterval(()=>{if(renewing||!lease)return;renewing=true;void request<{expiresAt:number}>(token,{action:'renew',resourceId,leaseId:lease.id,secret:lease.secret}).then(r=>{if(lease)lease.expiresAt=r.expiresAt},()=>{/* 다음 쓰기는 서버가 임대 소유권을 다시 확인한다. */}).finally(()=>{renewing=false})},25000)
    const result=await operation(lease)
    return result
  }catch(error){
    const e=error as SheetsGatewayError
    status(resourceId,{state:e.code==='WRITE_UNCERTAIN'?'uncertain':'blocked',owner:e.details?.owner,message:e.message})
    throw error
  }finally{
    if(heartbeat)clearInterval(heartbeat)
    if(lease){
      try{await request(token,{action:'release',resourceId,leaseId:lease.id,secret:lease.secret})}catch{/* 실패 시 서버의 만료/격리 시간이 잠금을 정리한다. */}
      if(readWriteStatus(resourceId).state==='writing')status(resourceId,{state:'idle'})
    }
  }
}
export async function gatewayWrite<T>(token:string,url:string,init:{method:string;body:string},lease?:SheetWriteLease):Promise<T>{
  const parsed=new URL(url)
  if(parsed.origin!=='https://sheets.googleapis.com')throw new SheetsGatewayError('BAD_REQUEST','시트 저장 경로를 확인해 주세요.')
  const resourceId=parsed.pathname==='/v4/spreadsheets'?'__create__':parsed.pathname.match(/^\/v4\/spreadsheets\/([-_A-Za-z0-9]+)/)?.[1]
  if(!resourceId)throw new SheetsGatewayError('BAD_REQUEST','시트 주소를 확인해 주세요.')
  if(!lease)return withGatewayLease(token,resourceId,session=>gatewayWrite(token,url,init,session))
  if(lease.resourceId!==resourceId)throw new SheetsGatewayError('LEASE_LOST','다른 시트의 저장 순서를 사용할 수 없습니다.')
  const requestId=crypto.randomUUID(),payload={action:'write',resourceId,path:parsed.pathname+parsed.search,method:init.method,body:init.body,leaseId:lease.id,secret:lease.secret,requestId,closeWatch:lease.closeWatch===true}
  try{return await request<T>(token,payload)}
  catch(error){
    // 전송 실패 때 쓰기를 재전송하지 않는다. 같은 요청의 서버 영수증만 조회한다.
    if(!(error instanceof SheetsGatewayError)||error.code!=='TRANSPORT')throw error
    for(let attempt=0;attempt<3;attempt++){
      await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)))
      try{
        const receipt=await request<{state:string;value?:T;error?:{code:string;message:string;details?:{status?:number}}}>(token,{action:'result',resourceId,requestId})
        if(receipt.state==='done')return receipt.value as T
        if(receipt.state==='failed'&&receipt.error)throw new SheetsGatewayError(receipt.error.code,receipt.error.message,receipt.error.details)
        if(['unknown','applied','expired'].includes(receipt.state))break
      }catch(e){if(e instanceof SheetsGatewayError&&e.code!=='TRANSPORT')throw e}
    }
    throw new SheetsGatewayError('WRITE_UNCERTAIN','업로드 결과를 확인하지 못했습니다. 중복 저장하지 말고 시트를 다시 불러와 확인해 주세요.')
  }
}
