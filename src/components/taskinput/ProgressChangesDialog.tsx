import Button from '../Button'
import Modal from '../ui/Modal'
import type { ProgressChange } from '../../utils/progressChanges'

export default function ProgressChangesDialog({ changes, onClose, onCheck, onRemove, onNavigate }: {
  changes: ProgressChange[]; onClose: () => void
  onCheck: (index: number) => void; onRemove: (index: number) => void
  onNavigate: (change: ProgressChange) => void
}) {
  return (
    <Modal title="시트에서 달라진 내용" size="lg" onClose={onClose} sub="이번에 불러온 시트와 직전에 불러온 시트를 비교합니다. 저장하지 않은 내 편집 내용은 비교에 포함하지 않습니다.">
      <p className="mb-4 text-sm text-label-2">추가 {changes.filter((c) => c.kind === '추가').length}건 · 수정 {changes.filter((c) => c.kind === '수정').length}건 · 삭제 {changes.filter((c) => c.kind === '삭제').length}건</p>
      <p className="mb-4 text-xs text-label-3">과제 이름이나 구분을 바꾼 경우에는 이전 과제 삭제와 새 과제 추가로 표시될 수 있습니다.</p>
      {changes.length === 0 && <p className="py-8 text-center text-label-2">표시할 변경 내역이 없습니다.</p>}
      <div className="space-y-4">
        {changes.map((change, i) => (
          <section key={i} className={`rounded-card border border-separator p-4 ${change.checked ? 'bg-black/[0.02]' : ''}`}>
            <div className="flex items-start gap-3">
              <button type="button" className="min-w-0 flex-1 text-left disabled:cursor-default" disabled={!change.rowKeys?.length} onClick={() => onNavigate(change)} title={change.rowKeys?.length ? '해당 행으로 이동' : '삭제된 행이나 표 전체 변경은 이동할 수 없습니다'}>
                <p className="text-xs text-label-2">{change.kind} · {change.group}{change.checked ? ' · 확인 완료' : ''}</p>
                <h3 className="mt-1 font-semibold text-label">{change.task}{!!change.rowKeys?.length && <span className="ml-2 text-xs font-normal text-label-2">행으로 이동 →</span>}</h3>
              </button>
              <Button variant="ghost" size="sm" onClick={() => onCheck(i)}>{change.checked ? '미확인으로' : '확인'}</Button>
              <Button variant="ghost" size="sm" onClick={() => onRemove(i)} title="변경 목록에서만 삭제합니다. 실제 과제는 삭제하지 않습니다">목록에서 삭제</Button>
            </div>
            {change.details.length > 0 && <table className="mt-3 w-full table-fixed text-left text-sm">
              <thead><tr className="text-label-2"><th className="w-1/5 py-2">항목</th><th className="w-2/5 py-2">이전</th><th className="w-2/5 py-2">현재</th></tr></thead>
              <tbody>{change.details.map((d, j) => <tr key={j} className="border-t border-separator align-top"><td className="break-words py-2 pr-3">{d.label}</td><td className="whitespace-pre-wrap break-words py-2 pr-3 text-label-2">{d.before}</td><td className="whitespace-pre-wrap break-words py-2 text-label">{d.after}</td></tr>)}</tbody>
            </table>}
          </section>
        ))}
      </div>
    </Modal>
  )
}
