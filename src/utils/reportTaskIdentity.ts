// Lv3 이름만 업무 식별 기준으로 사용한다. 담당자·팀·공수·일정 차이로 건수를 늘리지 않는다.
export const reportTaskIdentity=(name:string)=>name.normalize('NFC').replace(/\s+/g,' ').trim()
export function reportTaskCount(rows:{task:string}[]):number{
  return new Set(rows.map(row=>reportTaskIdentity(row.task)).filter(Boolean)).size
}
