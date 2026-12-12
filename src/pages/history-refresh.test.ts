import { describe, expect, it, vi } from 'vitest'
import type { HistoryPageResult } from '@electron/shared/types'
import { refreshHistory } from './history-refresh'

const cursor = { sequence: 1, timestamp: 1 }
const newest = { query: '项目', sort: 'newest' } as const
const oldest = { ...newest, sort: 'oldest' } as const

function page(ids: number[], total = ids.length): HistoryPageResult {
  return {
    items: ids.map((timestamp) => ({ id: String(timestamp), timestamp, text: '项目' })),
    total,
    totalAll: total + 3,
    nextCursor:
      ids.length < total ? { sequence: ids.at(-1) ?? 0, timestamp: ids.at(-1) ?? 0 } : undefined,
  }
}

describe('history window focus', () => {
  it('prepends new matches without losing older pages or their cursor', async () => {
    const loaded = page([4, 3, 2, 1], 6)
    const fetch = vi.fn(async () => page([5, 4], 7))
    const result = await refreshHistory(newest, loaded, fetch)
    expect(result).toEqual(page([5, 4, 3, 2, 1], 7))
    expect(result.nextCursor).toEqual(cursor)
    expect(fetch).toHaveBeenCalledExactlyOnceWith(newest)
  })

  it('preserves an oldest-first page until the new records belong on it', async () => {
    const fetch = async () => page([4, 3], 4)
    expect(await refreshHistory(oldest, page([1, 2], 3), fetch)).toEqual(page([1, 2], 4))
    expect(await refreshHistory(oldest, page([1, 2, 3]), fetch)).toEqual(page([1, 2, 3, 4]))
  })

  it('refreshes empty results and honors the current order after deletions', async () => {
    const fetch = async () => page([3, 2])
    expect(await refreshHistory(newest, page([]), fetch)).toEqual(page([3, 2]))
    expect(await refreshHistory(oldest, page([1, 2, 3]), fetch)).toEqual(page([2, 3]))
  })

  it('falls back to a contiguous first page if the newest page no longer overlaps', async () => {
    const fetch = async () => page([6, 5], 6)
    expect(await refreshHistory(newest, page([4, 3, 2, 1]), fetch)).toEqual(page([6, 5], 6))
  })
})
