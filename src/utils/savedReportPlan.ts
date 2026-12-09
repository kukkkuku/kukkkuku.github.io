import type { ReportDocument } from './workReportDocuments'
import { reportEditsFor } from './workReport'
import { reportRowDefaults } from './workReportDefaults'
import { applyReportReview, reportExcelLines, reportReviewToTasks } from './workReportReview'
import { reportOutputLines } from './workReportAnnual'

// 저장된 계획의 최종 편집 상태만 읽는다. 원본 작성본·실적·엑셀 서식은 변경하지 않는다.
export function savedReportPlanRows(document: ReportDocument) {
  if (document.kind !== 'plan') throw new Error('업무계획 작성본을 선택해 주세요.')
  const rows = document.sourceRows.map(row => reportRowDefaults({
    ...row, ...reportEditsFor(row, document.edits), key: row.key, months: row.months,
  }, [], true))
  const lines = reportOutputLines(applyReportReview(reportExcelLines(rows), document.review), 'plan')
  const excluded = new Set(document.excluded)
  return reportReviewToTasks(lines, rows, document.review.common)
    .filter(row => !excluded.has(row.sourceKey) && !row.excelIds.some(id => excluded.has(`list:${id}`)))
    .map(row => ({ ...row, actualStart: '', actualMid: '', actualEnd: '', status: '대기' }))
}
