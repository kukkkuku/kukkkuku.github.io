// 확인된 회사 직급 코드만 변환한다. 다른 직급과 연차는 그대로 둔다.
export function normalizeMemberLevel(value: string): string {
  const code = value.trim().toUpperCase()
  if (code === 'G4') return '대리'
  if (code === 'G5') return '과장'
  if (code === 'G6') return '차장'
  if (code === 'G7') return '부장'
  return value
}
