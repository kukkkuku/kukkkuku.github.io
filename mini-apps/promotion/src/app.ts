import {readMiniWorkbook,type ImportPerson} from './utils/miniExcel'
import { DEFAULT_GRADE_SCORES, DEFAULT_PROMOTION_CRITERIA, YEAR_WEIGHTS_BY_TENURE, calcProjectedPromotionScore, reviewWindow, yearScoreParts, yearGradeSum, type ReviewKind } from './utils/promotion'
import { appraisalCalendar, isFutureAppraisalField, simulationAppraisalView, separateAppraisalRecords } from './utils/appraisalSeparation'
import type { HRAppraisalRecord, PromotionCriteriaRow, EvaluationGrade } from './types'

const KEY='pace-promotion-mini:v1'
const fields=['firstHalfGrade','secondHalfGrade','competencyGrade'] as const
const auxFields=[['position','직책'],['reward','상벌'],['tenure','체류'],['education','교육']] as const
const grades=['','S','A','B','C','D']
interface Person {
  id:string; name:string; level:string; since:number|null; reviewYear:number; kind:ReviewKind;
  actual:HRAppraisalRecord[]; assumptions:HRAppraisalRecord[]; extraYears:number[];
  aux:Record<string,number>
}
interface Data {schema:1; selected:string; people:Person[]; criteria:PromotionCriteriaRow[]}
const current=appraisalCalendar()
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const escape=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
const clone=<T>(v:T):T=>JSON.parse(JSON.stringify(v))
function newPerson():Person{
  return {id:crypto.randomUUID(),name:'팀원 1',level:'대리',since:null,reviewYear:current.year+1,kind:'regular',actual:[],assumptions:[],extraYears:[],aux:{position:0,reward:0,tenure:0,education:0}}
}
function initial():Data{
  const person=newPerson()
  return {schema:1,selected:person.id,people:[person],criteria:clone(DEFAULT_PROMOTION_CRITERIA)}
}
function numeric(v:unknown,min:number,max:number){
  return typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max
}
function validRecord(r:any,id:string){
  return r&&r.memberId===id&&numeric(r.year,1970,2100)&&Number.isInteger(r.year)&&fields.every(key=>grades.includes(r[key]))
}
function validate(v:any):Data{
  if(v?.schema!==1||!Array.isArray(v.people)||!v.people.length||v.people.length>200||!Array.isArray(v.criteria)||v.criteria.length!==4)throw new Error('Pace 승진 시뮬레이션의 백업 파일을 선택해 주세요.')
  const ids=new Set<string>()
  for(const p of v.people){
    if(!p||typeof p.id!=='string'||p.id.length>100||ids.has(p.id)||typeof p.name!=='string'||p.name.length>40||!DEFAULT_PROMOTION_CRITERIA.some(c=>c.fromLevel===p.level)||!numeric(p.reviewYear,2000,2100)||!Number.isInteger(p.reviewYear)||!['regular','special'].includes(p.kind)||(p.since!==null&&(!numeric(p.since,1970,2100)||!Number.isInteger(p.since)))||!p.aux||!auxFields.every(([key])=>numeric(p.aux[key],-100,100))||!Array.isArray(p.actual)||!Array.isArray(p.assumptions)||p.actual.length>150||p.assumptions.length>150||!Array.isArray(p.extraYears)||!p.extraYears.every(y=>numeric(y,1970,current.year)&&Number.isInteger(y)))throw new Error('팀원 데이터의 형식을 확인해 주세요.')
    for(const list of [p.actual,p.assumptions]){
      if(!list.every(r=>validRecord(r,p.id))||new Set(list.map(r=>r.year)).size!==list.length)throw new Error('평가 이력 형식을 확인해 주세요.')
    }
    const split=separateAppraisalRecords(p.actual,p.assumptions)
    p.actual=split.hrAppraisals;p.assumptions=split.simulationAppraisals
    ids.add(p.id)
  }
  for(let i=0;i<4;i++){
    const c=v.criteria[i],base=DEFAULT_PROMOTION_CRITERIA[i]
    if(!c||c.fromLevel!==base.fromLevel||c.toLevel!==base.toLevel||![3,4,5].includes(c.tenureYears)||!numeric(c.requiredScore,1,500))throw new Error('승진 기준 형식을 확인해 주세요.')
  }
  if(!ids.has(v.selected))v.selected=v.people[0].id
  return v
}
let state:Data
try {const stored=localStorage.getItem(KEY);state=stored?validate(JSON.parse(stored)):initial()}
catch {state=initial();$('storage-error').hidden=false;$('storage-error').textContent='저장된 데이터를 읽지 못했습니다. 백업 파일을 불러오거나 새 입력 내용을 백업해 주세요.'}
for(const p of state.people)if(p.name==='나의 시뮬레이션')p.name='팀원 1'
let mode:'simulation'|'actual'='simulation'
let toastTimer:number
function toast(message:string){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>$('toast').hidden=true,3500)}
function person(){return state.people.find(p=>p.id===state.selected)!}
function save(){
  try{localStorage.setItem(KEY,JSON.stringify(state));$('save-state').textContent='저장됨'}
  catch{$('save-state').textContent='백업 필요';$('storage-error').hidden=false;$('storage-error').textContent='이 기기에 저장하지 못했습니다. 상단 백업으로 입력 내용을 내려받아 주세요.'}
}
function criteria(){return state.criteria.find(c=>c.fromLevel===person().level)!}
function scoreData(){
  const p=person(),c=criteria(),projection=simulationAppraisalView({hrAppraisals:p.actual,simulationAppraisals:p.assumptions})
  const weights=YEAR_WEIGHTS_BY_TENURE[c.tenureYears]
  const aux=auxFields.reduce((s,[key])=>s+p.aux[key],0)
  let ach=0,comp=0
  const years=reviewWindow(p.reviewYear,p.kind).map((w,i)=>{
    const parts=yearScoreParts(projection,DEFAULT_GRADE_SCORES,w.year,w.halfOnly,p.actual),weight=weights[i]??0
    ach+=parts.ach*weight;comp+=parts.comp*weight
    return {...w,...parts,weight,total:(parts.ach+parts.comp)*weight}
  })
  return {years,projection,aux,ach,comp,...calcProjectedPromotionScore(projection,DEFAULT_GRADE_SCORES,c,p.reviewYear,aux,p.kind,p.actual)}
}
function renderPeople(){
  $('people').innerHTML=state.people.map(p=>'<button role="tab" data-person="'+escape(p.id)+'" aria-selected="'+(p.id===state.selected)+'">'+escape(p.name||'이름 없음')+'</button>').join('')
}
function syncSettings(){
  const p=person()
  $<HTMLInputElement>('person-name').value=p.name
  $<HTMLSelectElement>('level').innerHTML=state.criteria.map(c=>'<option value="'+escape(c.fromLevel)+'">'+escape(c.fromLevel)+'</option>').join('')
  $<HTMLSelectElement>('level').value=p.level
  $<HTMLInputElement>('since').value=p.since===null?'':String(p.since)
  $<HTMLInputElement>('review-year').value=String(p.reviewYear)
  $<HTMLSelectElement>('kind').value=p.kind
}
function render(){
  const p=person(),c=criteria(),result=scoreData()
  renderPeople()
  $('sim-mode').setAttribute('aria-selected',String(mode==='simulation'))
  $('actual-mode').setAttribute('aria-selected',String(mode==='actual'))
  $('window-label').textContent=mode==='simulation'?p.reviewYear+'년 '+(p.kind==='regular'?'4월 정기':'9월 특별')+'심사 · 최근 '+c.tenureYears+'개년 반영':'실제 평가를 받은 등급을 입력하세요.'
  $('mode-note').textContent=mode==='simulation'?'빈 연도는 실제 이력의 평균 점수로 예상합니다. 시뮬레이션 가정은 실제 이력과 따로 저장됩니다.':'미래 연도는 시뮬레이션 가정에서 입력하세요.'
  $('score-head').textContent=mode==='simulation'?'가중합':'평가 합계'
  const actualYears=[...new Set([...Array.from({length:5},(_,i)=>current.year-i),...p.actual.map(r=>r.year),...p.extraYears])].sort((a,b)=>b-a)
  const displayYears=mode==='simulation'?result.years.slice(0,c.tenureYears):actualYears.map(year=>({year,halfOnly:false,weight:1,predicted:false,total:0}))
  $('grade-rows').innerHTML=displayYears.map(w=>{
    const record=(mode==='simulation'?result.projection:p.actual).find(r=>r.year===w.year)
    const assumed=mode==='simulation'&&p.assumptions.some(r=>r.year===w.year)
    const total=mode==='simulation'?w.total:record?yearGradeSum(record,DEFAULT_GRADE_SCORES):0
    return '<tr class="'+(assumed?'assumed':'')+'"><td>'+w.year+'<span class="year-meta">'+(mode==='simulation'?'×'+(w.weight*100).toFixed(0)+'%'+(w.halfOnly?' · 상반기':''):'실제 이력')+'</span></td>'+fields.map((key,index)=>{
      const disabled=mode==='actual'?isFutureAppraisalField(w.year,key):w.halfOnly&&index>0
      return '<td><select class="grade-select" aria-label="'+w.year+'년 '+['업적 상반기','업적 하반기','역량'][index]+'" data-year="'+w.year+'" data-field="'+key+'" '+(disabled?'disabled':'')+'>'+grades.map(g=>'<option value="'+g+'" '+(record?.[key]===g?'selected':'')+'>'+(g||'–')+'</option>').join('')+'</select></td>'
    }).join('')+'<td>'+total.toFixed(1)+(mode==='simulation'&&w.predicted?'<span class="predicted">예상</span>':'')+'</td></tr>'
  }).join('')
  const actualTotal=p.actual.filter(r=>actualYears.includes(r.year)).reduce((s,r)=>s+yearGradeSum(r,DEFAULT_GRADE_SCORES),0)
  $('grade-total').innerHTML='<tr><td colspan="4">'+(mode==='simulation'?'예상 합계 · 보조지표 포함':'실제 이력 합계')+'</td><td>'+(mode==='simulation'?result.projectedTotal:actualTotal).toFixed(1)+'</td></tr>'
  $('actual-years').hidden=mode!=='actual'
  if(!$<HTMLInputElement>('history-year').value)$<HTMLInputElement>('history-year').value=String(current.year-5)
  $('aux-total').textContent='합계 '+result.aux.toFixed(1)+'점'
  $('aux-inputs').innerHTML=auxFields.map(([key,label])=>'<label>'+label+'<input type="number" step="0.5" min="-100" max="100" inputmode="decimal" aria-label="'+label+' 보조점수" data-aux="'+key+'" value="'+p.aux[key]+'"></label>').join('')
  $('projected-score').textContent=result.projectedTotal.toFixed(1)
  $('required-score').textContent=String(c.requiredScore)
  $('next-level').textContent=c.fromLevel+' → '+c.toLevel
  $('meter-fill').style.width=Math.max(0,Math.min(100,result.projectedTotal/c.requiredScore*100))+'%'
  const hasInput=p.actual.length>0||p.assumptions.length>0||result.aux!==0
  $('score-gap').textContent=!hasInput?'평가 등급을 입력하면 예상 점수가 나옵니다.':result.projectedEligible?'점수 기준을 '+result.projectedGap.toFixed(1)+'점 넘었습니다.': '목표까지 '+Math.abs(result.projectedGap).toFixed(1)+'점이 더 필요합니다.'
  $('breakdown').innerHTML='<span>업적 <b>'+result.ach.toFixed(1)+'</b></span><span>역량 <b>'+result.comp.toFixed(1)+'</b></span><span>보조 <b>'+result.aux.toFixed(1)+'</b></span>'
  const completed=p.since===null?null:Math.max(0,p.reviewYear-p.since)
  const actualRaw=p.actual.filter(r=>result.years.slice(0,c.tenureYears).some(y=>y.year===r.year)).reduce((s,r)=>s+yearGradeSum(r,DEFAULT_GRADE_SCORES),0)
  $('readiness').innerHTML='<div><span>심사 시점 체류</span><b>'+(completed===null?'시작 연도 입력':completed+' / '+c.tenureYears+'년')+'</b></div><div><span>예상 점수 기준</span><b>'+(!hasInput?'입력 대기':result.projectedEligible?'충족':'추가 점수 필요')+'</b></div><div><span>실제 이력 점수 합계</span><b>'+actualRaw.toFixed(1)+'점</b></div>'
  $('year-bars').innerHTML=result.years.slice(0,c.tenureYears).map(y=>'<div class="bar-row"><span>'+y.year+'</span><div class="track"><span style="width:'+Math.max(0,Math.min(100,y.total/30*100))+'%"></span></div><b>'+y.total.toFixed(1)+'</b></div>').join('')
  $<HTMLButtonElement>('delete-person').disabled=state.people.length<=1
}
$('people').addEventListener('click',e=>{
  const id=(e.target as HTMLElement).closest<HTMLElement>('[data-person]')?.dataset.person
  if(!id)return;state.selected=id;save();syncSettings();render()
})
$('add-person').addEventListener('click',()=>{
  if(state.people.length>=200){toast('팀원은 최대 200명까지 추가할 수 있습니다.');return}
  const p=newPerson();p.name='팀원 '+(state.people.length+1);state.people.push(p);state.selected=p.id;save();syncSettings();render();$<HTMLInputElement>('person-name').focus();$<HTMLInputElement>('person-name').select()
})
$('person-name').addEventListener('input',()=>{person().name=$<HTMLInputElement>('person-name').value;save();renderPeople()})
function inputSetting(id:string,fn:(value:string)=>void){
  $(id).addEventListener('change',()=>{fn($<HTMLInputElement>(id).value);save();syncSettings();render()})
}
inputSetting('level',value=>person().level=value)
inputSetting('since',value=>{
  const n=Number(value);person().since=value&&Number.isInteger(n)&&n>=1970&&n<=2100?n:null
})
inputSetting('review-year',value=>{const n=Number(value);if(Number.isInteger(n)&&n>=2000&&n<=2100)person().reviewYear=n;else toast('심사 연도는 2000~2100년으로 입력해 주세요.')})
inputSetting('kind',value=>person().kind=value as ReviewKind)
$('sim-mode').addEventListener('click',()=>{mode='simulation';render()})
$('actual-mode').addEventListener('click',()=>{mode='actual';render()})
$('grade-rows').addEventListener('change',e=>{
  const select=e.target as HTMLSelectElement,year=Number(select.dataset.year),key=select.dataset.field as typeof fields[number],p=person()
  if(!fields.includes(key)||!grades.includes(select.value))return
  if(mode==='actual'&&isFutureAppraisalField(year,key))return
  const list=mode==='simulation'?p.assumptions:p.actual
  let record=list.find(r=>r.year===year)
  if(!record){record={id:crypto.randomUUID(),memberId:p.id,year,firstHalfGrade:'',secondHalfGrade:'',competencyGrade:''};list.push(record)}
  record[key]=select.value as EvaluationGrade|''
  if(fields.every(f=>!record![f]))list.splice(list.indexOf(record),1)
  save();render()
  document.querySelector<HTMLSelectElement>(`select[data-year="${year}"][data-field="${key}"]`)?.focus()
})
$('aux-inputs').addEventListener('change',e=>{
  const input=e.target as HTMLInputElement,key=input.dataset.aux
  if(!key||!auxFields.some(([k])=>k===key))return
  const n=Number(input.value);if(Number.isFinite(n)&&n>=-100&&n<=100){person().aux[key]=n;save()}else toast('보조점수는 -100~100 범위로 입력해 주세요.')
  render()
})
$('add-history').addEventListener('click',()=>{
  const n=Number($<HTMLInputElement>('history-year').value)
  if(!Number.isInteger(n)||n<1970||n>current.year){toast('현재 연도까지의 이력을 추가할 수 있습니다.');return}
  if(!person().extraYears.includes(n))person().extraYears.push(n)
  save();render()
})
function renderCriteria(){
  $('criteria-rows').innerHTML=state.criteria.map((c,i)=>'<tr><td>'+c.fromLevel+' → '+c.toLevel+'</td><td><select aria-label="'+c.fromLevel+' 반영 연수" data-rule="'+i+'" data-rule-field="tenureYears">'+[3,4,5].map(n=>'<option value="'+n+'" '+(n===c.tenureYears?'selected':'')+'>'+n+'년</option>').join('')+'</select></td><td><input aria-label="'+c.toLevel+' 목표 점수" type="number" min="1" max="500" step="0.5" data-rule="'+i+'" data-rule-field="requiredScore" value="'+c.requiredScore+'"></td></tr>').join('')
  $('weight-info').innerHTML=Object.entries(YEAR_WEIGHTS_BY_TENURE).map(([n,weights])=>'<div>'+n+'개년 가중치 · '+weights.map(w=>(w*100).toFixed(0)+'%').join(' / ')+'</div>').join('')
}
$('criteria-open').addEventListener('click',()=>{renderCriteria();$<HTMLDialogElement>('criteria-dialog').showModal()})
$('criteria-rows').addEventListener('change',e=>{
  const input=e.target as HTMLInputElement,index=Number(input.dataset.rule),key=input.dataset.ruleField as 'tenureYears'|'requiredScore',n=Number(input.value)
  if(!state.criteria[index]||!['tenureYears','requiredScore'].includes(key))return
  if(key==='tenureYears'?![3,4,5].includes(n):!Number.isFinite(n)||n<1||n>500){toast('기준 값을 확인해 주세요.');renderCriteria();return}
  state.criteria[index][key]=n;save();render();renderCriteria()
})
$('reset-criteria').addEventListener('click',()=>{state.criteria=clone(DEFAULT_PROMOTION_CRITERIA);save();render();renderCriteria();toast('기본 승진 기준으로 복원했습니다.')})
$('criteria-done').addEventListener('click',()=>$<HTMLDialogElement>('criteria-dialog').close())
$('delete-person').addEventListener('click',()=>{$('delete-message').textContent=(person().name||'이 팀원')+'의 이력과 시뮬레이션을 삭제합니다.';$<HTMLDialogElement>('confirm-dialog').showModal()})
$('cancel-delete').addEventListener('click',()=>$<HTMLDialogElement>('confirm-dialog').close())
$('confirm-delete').addEventListener('click',()=>{
  if(state.people.length<=1)return
  state.people=state.people.filter(p=>p.id!==state.selected);state.selected=state.people[0].id;save();syncSettings();render();$<HTMLDialogElement>('confirm-dialog').close()
})
$('backup').addEventListener('click',()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'})),link=document.createElement('a')
  link.href=url;link.download='pace-promotion-'+new Date().toISOString().slice(0,10)+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
})
$('restore').addEventListener('click',()=>$<HTMLInputElement>('restore-file').click())
$('restore-file').addEventListener('change',async()=>{
  const input=$<HTMLInputElement>('restore-file'),file=input.files?.[0]
  if(!file)return
  try{
    if(file.size>2_000_000)throw new Error('2MB 이하의 백업 파일을 선택해 주세요.')
    const imported=validate(JSON.parse(await file.text()))
    if(!window.confirm('백업의 팀원 '+imported.people.length+'명과 승진 기준으로 현재 내용을 복원할까요? 현재 입력을 보관하려면 먼저 백업해 주세요.'))return
    state=imported
    save();syncSettings();render();toast('백업의 팀원과 승진 기준을 복원했습니다.')
  }catch(e){toast(e instanceof Error?e.message:'백업을 읽지 못했습니다.')}
  input.value=''
})
let installPrompt:any=null
window.addEventListener('beforeinstallprompt',(e:Event)=>{e.preventDefault();installPrompt=e;$('install').hidden=false})
$('install').addEventListener('click',async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('install').hidden=true}})
window.addEventListener('appinstalled',()=>$('install').hidden=true)
if('serviceWorker' in navigator&&location.protocol!=='file:'){
  navigator.serviceWorker.register('./sw.js').then(reg=>{
    const ready=()=>{if(reg.waiting)$('update-bar').hidden=false}
    ready();reg.addEventListener('updatefound',()=>{reg.installing?.addEventListener('statechange',()=>{if(navigator.serviceWorker.controller)ready()})})
    $('update').addEventListener('click',()=>{save();reg.waiting?.postMessage({type:'SKIP_WAITING'})})
  }).catch(()=>toast('오프라인 준비를 완료하지 못했습니다. 온라인에서 다시 열어 주세요.'))
  let refreshing=false
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!refreshing){refreshing=true;location.reload()}})
}
syncSettings();render()

let pendingImport:ImportPerson[]=[]
function importPreview(){
 $('import-preview').hidden=!pendingImport.length
 $('import-summary').textContent=pendingImport.length+'명 · 가져올 팀원을 선택하세요.'
 $('import-rows').innerHTML=pendingImport.map((p,i)=>'<tr><td><input type="checkbox" data-import="'+i+'" checked aria-label="'+escape(p.name)+' 선택"></td><td>'+escape(p.name)+'<small>'+escape(p.sheetName)+'</small></td><td><select aria-label="'+escape(p.name)+' 현재 직급" data-import-level="'+i+'"><option value="">직급 선택</option>'+state.criteria.map(c=>'<option value="'+c.fromLevel+'" '+(c.fromLevel===p.currentLevel?'selected':'')+'>'+c.fromLevel+'</option>').join('')+'</select></td><td>'+p.years.length+'년'+((p.simulationYears?.length??0)?'<small>가정 '+p.simulationYears!.length+'년</small>':'')+'</td></tr>').join('')
 $<HTMLInputElement>('import-all').checked=true
 importSelection()
}
function importSelection(){
 const checked=[...document.querySelectorAll<HTMLInputElement>('[data-import]:checked')]
 const valid=checked.length>0&&checked.every(x=>!!document.querySelector<HTMLSelectElement>('[data-import-level="'+x.dataset.import+'"]')?.value)
 $<HTMLButtonElement>('import-apply').disabled=!valid
 $('import-apply').textContent=checked.length?checked.length+'명 가져오기':'가져오기'
 $<HTMLInputElement>('import-all').checked=checked.length===pendingImport.length
}
$('excel-open').addEventListener('click',()=>{$<HTMLDialogElement>('excel-dialog').showModal()})
$('excel-close').addEventListener('click',()=>$<HTMLDialogElement>('excel-dialog').close())
$('excel-file').addEventListener('change',async()=>{
 const input=$<HTMLInputElement>('excel-file'),file=input.files?.[0];if(!file)return
 pendingImport=[];importPreview();$('import-error').hidden=true;$('excel-file-label').textContent='파일 읽는 중…'
 try{
  if(file.size>15_000_000)throw Error('15MB 이하의 엑셀 파일을 선택해 주세요.')
  const parsed=readMiniWorkbook(await file.arrayBuffer())
  if(!parsed.length)throw Error('팀원 데이터를 찾지 못했습니다. 양식을 내려받아 작성해 주세요.')
  if(parsed.length>200)throw Error('한 번에 최대 200명까지 가져올 수 있습니다.')
  for(const p of parsed){if(p.name.length>40)throw Error('이름은 40자 이하로 입력해 주세요.');for(const r of [...p.years,...p.simulationYears??[]])if(!Number.isInteger(r.year)||r.year<1970||r.year>2100)throw Error(p.name+'의 평가 연도를 확인해 주세요.')}
  pendingImport=parsed;importPreview()
 }catch(e){$('import-error').textContent=e instanceof Error?e.message:'엑셀 파일을 읽지 못했습니다.';$('import-error').hidden=false}
 $('excel-file-label').textContent=file.name;input.value=''
})
$('import-all').addEventListener('change',()=>{const checked=$<HTMLInputElement>('import-all').checked;document.querySelectorAll<HTMLInputElement>('[data-import]').forEach(x=>x.checked=checked);importSelection()})
$('import-rows').addEventListener('change',importSelection)
$('import-apply').addEventListener('click',()=>{
 const selected=[...document.querySelectorAll<HTMLInputElement>('[data-import]:checked')].map(x=>Number(x.dataset.import)),update=$<HTMLInputElement>('import-update').checked
 if(!selected.length)return
 try{
  if(update&&new Set(selected.map(i=>pendingImport[i].name)).size!==selected.length)throw Error('파일에 같은 이름이 여러 명 있습니다. 이름을 구분하거나 업데이트 선택을 해제해 각각 추가해 주세요.')
  const next=clone(state),emptyDefault=next.people.length===1&&['팀원 1','나의 시뮬레이션'].includes(next.people[0].name)&&!next.people[0].actual.length&&!next.people[0].assumptions.length&&auxFields.every(([k])=>next.people[0].aux[k]===0)
  if(emptyDefault)next.people=[]
  for(const i of selected){
   const row=pendingImport[i],level=document.querySelector<HTMLSelectElement>('[data-import-level="'+i+'"]')!.value
   if(!state.criteria.some(c=>c.fromLevel===level))throw Error(row.name+'의 현재 직급을 선택해 주세요.')
   const matches=next.people.filter(p=>p.name===row.name)
   if(update&&matches.length>1)throw Error(row.name+'과 같은 이름이 여러 명 있어 업데이트하지 않았습니다. 이름을 구분해 주세요.')
   const p=update&&matches.length===1?matches[0]:newPerson()
   p.name=row.name;p.level=level
   if(row.since!==undefined)p.since=row.since
   const year=Number(row.promotionReviewDate?.slice(0,4)),month=Number(row.promotionReviewDate?.slice(5,7))
   if(Number.isInteger(year)&&year>=2000&&year<=2100){p.reviewYear=year;p.kind=month>=7?'special':'regular'}
   const records=(list:typeof row.years)=>list.map(r=>({...r,id:crypto.randomUUID(),memberId:p.id}))
   p.actual=records(row.years);p.assumptions=records(row.simulationYears??[])
   if(row.auxScores)p.aux={...row.auxScores}
   if(!next.people.some(x=>x.id===p.id))next.people.push(p)
   next.selected=p.id
  }
  if(next.people.length>200)throw Error('팀원은 최대 200명까지 저장할 수 있습니다.')
  state=validate(next);save();syncSettings();render();$<HTMLDialogElement>('excel-dialog').close();toast(selected.length+'명을 가져왔습니다.')
 }catch(e){$('import-error').textContent=e instanceof Error?e.message:'가져오지 못했습니다.';$('import-error').hidden=false}
})
