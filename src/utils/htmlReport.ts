import type { ReportOptions, ReportSection } from './pdfReport'
import { saveBlobLocally } from './localSave'

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
type Cell = ReportSection['rows'][number][number]
function cell(value: Cell): string {
  if (typeof value !== 'object') return esc(value)
  if (value.percent !== undefined) {
    const pct = Number.isFinite(value.percent) ? Math.max(0, Math.min(100, value.percent)) : 0
    return `<span class="share"><span class="track"><span style="width:${pct}%;background:${value.muted ? '#9ca3af' : '#2563eb'}"></span></span><b>${esc(value.text)}</b></span>`
  }
  return `<span${value.emphasize ? ' class="accent"' : ''}>${esc(value.text)}</span>`
}
function sectionHtml(section: ReportSection, index: number, first = false): string {
  const header = first ? '' : `<div class="section-title"><h3>${esc(section.title)}</h3>${section.countLabel ? `<b class="accent">${esc(section.countLabel)}</b>` : ''}${section.headerDetail ? `<span class="muted">${esc(section.headerDetail)}</span>` : ''}${section.badge ? `<b class="badge">${esc(section.badge)}</b>` : ''}</div>`
  if (section.layout === 'heading') return ''
  if (section.layout === 'opinions') return `${header}<ul class="opinions">${section.rows.map(row => `<li>${cell(row[0])} <span class="muted">(${cell(row[1])})</span></li>`).join('')}</ul>`
  if (section.layout === 'description') return `${header}<dl>${section.rows.map((row,i) => `<div${section.highlightRows?.includes(i) ? ' class="highlight"' : ''}><dt>${cell(row[0])}</dt><dd>${cell(row[1])}</dd></div>`).join('')}</dl>`
  return `${header}<div class="table-wrap"><table><thead><tr>${section.columns.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead>${section.rows.length ? section.rows.map((row,i)=>`<tbody><tr${section.highlightRows?.includes(i) ? ' class="highlight"' : ''}>${row.map(c=>`<td>${cell(c)}</td>`).join('')}</tr>${section.rowDetails?.[i] ? `<tr class="calculation-row"><td colspan="${section.columns.length}"><details class="calculation"><summary>점수 계산 상세</summary><label class="detail-choice"><input type="checkbox" data-calculation="${index}-${i}"> 이 계산 상세도 PDF에 포함</label><p class="calculation-text">${esc(section.rowDetails[i])}</p></details></td></tr>` : ''}</tbody>`).join('') : `<tbody><tr><td colspan="${section.columns.length}">${esc(section.emptyLabel ?? '데이터가 없습니다.')}</td></tr></tbody>`}</table></div>`
}

export function buildReportHtml(options: ReportOptions): string {
  const groups: {category:string;sections:ReportSection[]}[] = []
  let category = '평가 결과'
  for (const section of options.sections) {
    if (section.layout === 'heading') { category = section.title; continue }
    const last = groups[groups.length-1]
    if (section.groupId && last?.sections[0].groupId === section.groupId) last.sections.push(section)
    else groups.push({category,sections:[section]})
  }
  const filename = options.fileName.replace(/\.pdf$/i, '.html')
  let previous = ''
  const content = groups.map((group,index) => {
    const categoryTitle = previous !== group.category && group.category !== group.sections[0].title ? `<h2 class="category" data-category="${esc(group.category)}">${esc(group.category)}</h2>` : ''
    previous = group.category
    const first = group.sections[0]
    const title = first.title
    const meta = `${first.countLabel ? `<b class="accent">${esc(first.countLabel)}</b> ` : ''}${first.headerDetail ? `<span>${esc(first.headerDetail)}</span>` : ''}${first.badge ? `<b class="summary-score">${esc(first.badge)}</b>` : ''}`
    return `${categoryTitle}<section class="entry" data-category="${esc(group.category)}"><label class="entry-choice"><input type="checkbox" data-entry="${index}" checked> PDF 포함</label><details class="entry-details"${index === 0 ? ' open' : ''}><summary>${esc(title)} <span class="summary-meta">${meta}</span></summary><div class="entry-body">${group.sections.map((s,i)=>sectionHtml(s,index*1000+i,i===0)).join('')}</div></details></section>`
  }).join('')
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"><title>${esc(options.title)}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f6f8;color:#20242c;font:14px/1.65 -apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif}button,input,summary{font:inherit}button,summary,input[type=checkbox]{cursor:pointer}button:focus-visible,summary:focus-visible,input:focus-visible{outline:2px solid #2563eb;outline-offset:3px}button{border:1px solid #dfe2e8;border-radius:8px;padding:8px 12px;background:#fff;color:#20242c}button.primary{background:#2563eb;border-color:#2563eb;color:white}.toolbar{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid #e5e7eb;padding:12px 20px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}.toolbar .actions{display:flex;gap:8px;margin-left:auto}.toolbar small{width:100%;color:#68707d}.paper{max-width:980px;margin:24px auto;padding:28px;background:#fff;border-radius:12px}h1{margin:0;font-size:24px}h2{font-size:18px;margin:28px 0 12px}h3{font-size:14px;margin:0}.meta,.muted{color:#68707d;font-size:12px}.accent{color:#2563eb}.entry{border:1px solid #e5e7eb;border-radius:10px;margin:12px 0;background:#fff;position:relative}.entry-choice{position:absolute;right:14px;top:13px;display:flex;align-items:center;gap:5px;color:#68707d;font-size:12px}.entry-details>summary{padding:14px 112px 14px 16px;font-weight:700;overflow-wrap:anywhere}.summary-meta{font-size:12px;font-weight:400;color:#68707d;margin-left:8px}.summary-score{color:#20242c;white-space:nowrap}.entry-body{border-top:1px solid #edf0f4;padding:16px}.section-title{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap;margin-bottom:10px}.badge{margin-left:auto}.section-title:not(:first-child){margin-top:16px}.entry-body>.section-title:first-child{font-size:13px}.table-wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:13px}th{text-align:left;color:#68707d;font-size:12px;border-bottom:2px solid #374151;white-space:nowrap}th,td{padding:9px 10px;vertical-align:top}tbody{border-bottom:1px solid #e5e7eb}.highlight{background:#edf3ff;font-weight:600}td{overflow-wrap:anywhere;white-space:pre-wrap}.share{display:flex;align-items:center;gap:8px;min-width:130px}.track{width:85px;height:7px;border-radius:8px;background:#e5e7eb;overflow:hidden;display:inline-block}.track>span{height:100%;display:block;border-radius:8px}dl{margin:0}dl>div{display:flex;gap:12px;padding:6px 0}dl>.highlight{padding:8px 10px;border-radius:6px}dt{min-width:65px;color:#68707d;font-size:12px}dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.opinions{padding-left:20px;margin:8px 0}.opinions li{margin:8px 0;white-space:pre-wrap;overflow-wrap:anywhere}.calculation-row td{padding-top:0}.calculation{font-size:12px;color:#68707d}.calculation summary{width:fit-content;padding:5px 0}.detail-choice{display:flex;align-items:center;gap:5px;margin:5px 0}.calculation-text{margin:6px 0;white-space:pre-wrap;overflow-wrap:anywhere}#status{font-size:12px;color:#68707d}input[type=checkbox]{accent-color:#2563eb}#print-help{font-size:12px;color:#68707d;margin:8px 0 0}html{scroll-padding-top:130px}
@media(max-width:600px){.paper{padding:16px;margin:12px 0}.toolbar{padding:10px 12px}.toolbar .actions{margin-left:0;flex-wrap:wrap}.table-wrap{max-width:100%}.section-title{gap:6px}dl>div{gap:8px}}
@page{size:A4;margin:14mm 12mm}
@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact;background:white;font-size:11px;line-height:1.6}.toolbar,.entry-choice,.detail-choice,#print-help{display:none!important}.paper{padding:0;margin:0;max-width:none;border-radius:0}h1{font-size:21px}.entry{margin:10px 0;border-radius:6px;break-inside:auto}.entry-details>summary{padding:10px 12px;font-size:13px;list-style:none;break-after:avoid}.entry-details>summary::-webkit-details-marker{display:none}.entry-body{padding:12px}.entry.excluded,.category.excluded,.calculation-row.excluded{display:none!important}.calculation summary{display:none}.calculation-text{font-size:9px}.table-wrap{overflow:visible}table{font-size:10px}th{font-size:10px}td,th{padding:6px 7px}tbody,.opinions li,dl>div{break-inside:avoid}h2,.section-title{break-after:avoid}.share{min-width:110px}.track{width:70px}.entry-body>.section-title:first-child{display:none}a{color:inherit}}
</style></head><body>
<div class="toolbar"><button id="select-all" type="button">모두 선택</button><button id="select-none" type="button">선택 해제</button><button id="expand" type="button">모두 펼치기</button><button id="collapse" type="button">모두 접기</button><span id="status" aria-live="polite"></span><div class="actions"><button id="export-html" type="button">HTML 내보내기</button><button id="create-pdf" type="button" class="primary">선택 항목 PDF 생성</button></div><small>제목을 눌러 상세를 확인하고 PDF에 넣을 항목을 선택하세요. 점수 계산 상세는 기본 제외됩니다. PDF 생성 시 인쇄창에서 ‘PDF로 저장’을 선택하세요.</small></div>
<main class="paper"><header><p class="meta">${esc(options.teamName)} · ${esc(options.periodName)} · 생성일 ${esc(new Date().toLocaleDateString('ko-KR'))}</p><h1>${esc(options.title)}</h1></header>${content}<p id="print-help" role="status"></p></main>
<script>
(function(){
'use strict';
var entries=Array.from(document.querySelectorAll('.entry'));
var status=document.getElementById('status');
function update(){var n=0;entries.forEach(function(entry){var selected=entry.querySelector('[data-entry]').checked;entry.classList.toggle('excluded',!selected);if(selected)n++;entry.querySelectorAll('.calculation-row').forEach(function(row){row.classList.toggle('excluded',!row.querySelector('[data-calculation]').checked);});});document.querySelectorAll('.category').forEach(function(h){h.classList.toggle('excluded',!entries.some(function(e){return e.dataset.category===h.dataset.category&&!e.classList.contains('excluded');}));});status.textContent=n+' / '+entries.length+'개 선택';document.getElementById('create-pdf').disabled=n===0;}
document.addEventListener('change',update);
document.getElementById('select-all').onclick=function(){entries.forEach(function(e){e.querySelector('[data-entry]').checked=true;});update();};
document.getElementById('select-none').onclick=function(){entries.forEach(function(e){e.querySelector('[data-entry]').checked=false;});update();};
document.getElementById('expand').onclick=function(){document.querySelectorAll('.entry-details').forEach(function(d){d.open=true;});};
document.getElementById('collapse').onclick=function(){document.querySelectorAll('.entry-details').forEach(function(d){d.open=false;});};
var openState=[];var scrollState=0;
function beforePrint(){update();scrollState=window.scrollY;window.scrollTo(0,0);if(openState.length)return;openState=Array.from(document.querySelectorAll('details')).map(function(d){return[d,d.open];});document.querySelectorAll('details').forEach(function(d){d.open=d.classList.contains('calculation')?d.querySelector('[data-calculation]').checked:true;});}
function afterPrint(){openState.forEach(function(pair){pair[0].open=pair[1];});openState=[];window.scrollTo(0,scrollState);}
window.addEventListener('beforeprint',beforePrint);window.addEventListener('afterprint',afterPrint);
document.getElementById('create-pdf').onclick=function(){update();if(!entries.some(function(e){return !e.classList.contains('excluded');}))return;document.getElementById('print-help').textContent='인쇄창에서 저장 대상을 PDF로 선택해 주세요.';window.print();};
document.getElementById('export-html').onclick=function(){document.querySelectorAll('input[type=checkbox]').forEach(function(input){if(input.checked)input.setAttribute('checked','');else input.removeAttribute('checked');});var blob=new Blob(['<!doctype html>\\n'+document.documentElement.outerHTML],{type:'text/html;charset=utf-8'});var url=URL.createObjectURL(blob);var a=document.createElement('a');a.href=url;a.download=document.documentElement.dataset.filename||'성과리포트.html';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},30000);};
update();
})();
</script></body></html>`.replace('<html lang="ko">', `<html lang="ko" data-filename="${esc(filename)}">`)
}

export async function downloadReportHtml(options: ReportOptions): Promise<void> {
  await saveBlobLocally(new Blob([buildReportHtml(options)], {type:'text/html;charset=utf-8'}),options.fileName.replace(/\.pdf$/i,'.html'))
}
export function openReportHtml(options: ReportOptions): void {
  const url=URL.createObjectURL(new Blob([buildReportHtml(options)],{type:'text/html;charset=utf-8'}))
  const opened=window.open(url,'_blank')
  if (!opened) { URL.revokeObjectURL(url); throw new Error('리포트 창을 열 수 없습니다. 팝업을 허용하거나 HTML 내보내기를 사용해 주세요.') }
  setTimeout(()=>URL.revokeObjectURL(url),60_000)
}
