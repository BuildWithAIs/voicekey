import type { HistoryPageRequest, HistoryPageResult } from '@electron/shared/types'

// New dictations arrive at the newest end. Fetch only that end on focus so a
// long, paginated list doesn't need to be queried again on every app switch.
export async function refreshHistory(
  { query, sort }: HistoryPageRequest,
  loaded: HistoryPageResult,
  getPage: (request: HistoryPageRequest) => Promise<HistoryPageResult>,
): Promise<HistoryPageResult> {
  const recent = await getPage({ query, sort: 'newest' })
  const oldestFirst = sort === 'oldest'
  if (!recent.nextCursor) {
    return oldestFirst ? { ...recent, items: [...recent.items].reverse() } : recent
  }

  const { total, totalAll } = recent
  const added = total - loaded.total
  if (oldestFirst && loaded.nextCursor && added >= 0) {
    // New rows belong after the pages the user hasn't loaded yet.
    return { ...loaded, total, totalAll }
  }

  const previousHead = oldestFirst ? loaded.items.at(-1) : loaded.items[0]
  if (previousHead && recent.items[added]?.id === previousHead.id) {
    if (!added) return { ...loaded, total, totalAll }
    const additions = recent.items.slice(0, added)
    return {
      ...loaded,
      total,
      totalAll,
      items: oldestFirst
        ? [...loaded.items, ...additions.reverse()]
        : [...additions, ...loaded.items],
    }
  }

  // A full page of new entries or a changed database leaves no safe join.
  return oldestFirst ? getPage({ query, sort }) : recent
}
