import type { RankReview, TeamMember } from '../types'

// 원본은 보존하고 현재 활성 명단으로만 집계한다. 재활성화하면 원래 순서가 복원된다.
export function activeRankReviews(reviews: RankReview[], members: TeamMember[]): RankReview[] {
  const active = new Set(members.filter((m) => m.active).map((m) => m.id))
  const groups = new Map<string, RankReview[]>()
  for (const review of reviews) {
    const key = JSON.stringify([review.mode, review.reviewerMemberId, review.taskId ?? ''])
    const group = groups.get(key) ?? []
    group.push(review)
    groups.set(key, group)
  }
  return [...groups.values()].flatMap((group) => {
    if (!active.has(group[0].reviewerMemberId)) return []
    const remaining = group.filter((r) => active.has(r.targetMemberId) && r.targetMemberId !== r.reviewerMemberId)
    // 실제로 제외된 팀원이 있을 때만 순위를 당긴다.
    if (remaining.length === group.length) return remaining
    return [...remaining].sort((a, b) => a.rank - b.rank)
      .map((r, i) => ({ ...r, rank: i + 1, groupSize: remaining.length }))
  })
}
