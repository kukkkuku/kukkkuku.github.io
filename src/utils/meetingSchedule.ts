import type { MeetingNote } from '../types'

export function isMeetingSchedule(note: MeetingNote): boolean {
  return note.kind === 'schedule' || (note.kind !== 'record' && Boolean(note.calendarEventId || !note.comment.trim()))
}

// null = 일정만 삭제. 작성한 기록은 일정의 유무나 설명으로 덮어쓰지 않는다.
export function syncMeetingCalendarNote(note: MeetingNote, event?: { date: string; description?: string }): MeetingNote | null {
  const scheduleOnly = note.kind === 'schedule' || !note.comment.trim()
  if (!event) return scheduleOnly ? null : { ...note, calendarEventId: undefined }
  if (!scheduleOnly) return note
  const comment = event.description?.trim() || note.comment
  return event.date === note.date && comment === note.comment ? note : { ...note, date: event.date, comment }
}
