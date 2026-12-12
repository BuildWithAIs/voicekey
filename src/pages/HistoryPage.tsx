import * as React from 'react'
import { Copy, Mic, Search, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { countCharacters } from '@electron/shared/constants'
import type { HistoryItem, HistoryPageResult } from '@electron/shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useStatFormatters } from '@/lib/useStatFormatters'
import { cn } from '@/lib/utils'
import { refreshHistory } from './history-refresh'

interface DayGroup {
  label: string
  weekday: string
  items: HistoryItem[]
}

const toDurationSeconds = (durationMs?: number) => Math.max(1, Math.round((durationMs ?? 0) / 1000))

const emptyPage: HistoryPageResult = { items: [], total: 0, totalAll: 0 }

export default function HistoryPage() {
  const { t } = useTranslation()
  const { locale, formatNumber } = useStatFormatters()
  const [searchQuery, setSearchQuery] = React.useState('')
  const [composing, setComposing] = React.useState(false)
  const [effectiveQuery, setEffectiveQuery] = React.useState('')
  const [sortOrder, setSortOrder] = React.useState<'newest' | 'oldest'>('newest')
  const [page, setPage] = React.useState(emptyPage)
  const { items, total, totalAll, nextCursor: cursor } = page
  const [loadedRequest, setLoadedRequest] = React.useState<string | null>(null)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [loadFailed, setLoadFailed] = React.useState(false)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [reloadVersion, setReloadVersion] = React.useState(0)
  const requestVersionRef = React.useRef(0)

  const formatters = React.useMemo(
    () => ({
      time: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }),
      weekday: new Intl.DateTimeFormat(locale, { weekday: 'short' }),
      shortDate: new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }),
      fullDate: new Intl.DateTimeFormat(locale, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
    }),
    [locale],
  )

  const formatTime = React.useCallback(
    (timestamp: number) => formatters.time.format(timestamp),
    [formatters],
  )

  const formatDateGroup = React.useCallback(
    (timestamp: number) => {
      const date = new Date(timestamp)
      const now = new Date()
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
      const itemDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
      if (itemDay === today) return t('history.today')
      const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime()
      if (itemDay === yesterday) return t('history.yesterday')
      return date.getFullYear() === now.getFullYear()
        ? formatters.shortDate.format(date)
        : formatters.fullDate.format(date)
    },
    [formatters, t],
  )

  React.useEffect(() => {
    if (composing) return
    const timer = window.setTimeout(() => setEffectiveQuery(searchQuery.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [composing, searchQuery])

  const requestKey = JSON.stringify([effectiveQuery, sortOrder, reloadVersion])
  const loading = loadedRequest !== requestKey
  React.useEffect(() => {
    const version = ++requestVersionRef.current
    void window.electronAPI
      .getHistory({ query: effectiveQuery, sort: sortOrder })
      .then((data) => {
        if (version !== requestVersionRef.current) return
        setLoadFailed(false)
        setPage(data)
        setSelectedId(null)
      })
      .catch(() => {
        if (version !== requestVersionRef.current) return
        setLoadFailed(true)
      })
      .finally(() => {
        if (version !== requestVersionRef.current) return
        setLoadingMore(false)
        setLoadedRequest(requestKey)
      })
    return () => {
      requestVersionRef.current += 1
    }
  }, [effectiveQuery, sortOrder, requestKey])

  React.useEffect(() => {
    if (loading || loadingMore || loadFailed) return
    const onFocus = async () => {
      const version = ++requestVersionRef.current
      try {
        const updated = await refreshHistory(
          { query: effectiveQuery, sort: sortOrder },
          page,
          window.electronAPI.getHistory,
        )
        if (version === requestVersionRef.current) setPage(updated)
      } catch {
        if (version === requestVersionRef.current) toast.error(t('history.loadFailed'))
      }
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [effectiveQuery, loadFailed, loading, loadingMore, page, sortOrder, t])

  const loadMore = React.useCallback(async () => {
    if (!cursor || loadingMore) return
    const version = ++requestVersionRef.current
    setLoadingMore(true)
    try {
      const data = await window.electronAPI.getHistory({
        query: effectiveQuery,
        sort: sortOrder,
        cursor,
      })
      if (version !== requestVersionRef.current) return
      setPage((current) => ({ ...data, items: [...current.items, ...data.items] }))
    } catch {
      if (version === requestVersionRef.current) toast.error(t('history.loadFailed'))
    } finally {
      if (version === requestVersionRef.current) setLoadingMore(false)
    }
  }, [cursor, effectiveQuery, loadingMore, sortOrder, t])

  const groupedItems = React.useMemo<DayGroup[]>(() => {
    const groups: DayGroup[] = []
    const index = new Map<string, DayGroup>()
    for (const item of items) {
      const label = formatDateGroup(item.timestamp)
      let group = index.get(label)
      if (!group) {
        group = { label, weekday: formatters.weekday.format(item.timestamp), items: [] }
        index.set(label, group)
        groups.push(group)
      }
      group.items.push(item)
    }
    return groups
  }, [items, formatDateGroup, formatters])

  const selected = React.useMemo(
    () => items.find((item) => item.id === selectedId) ?? items[0] ?? null,
    [items, selectedId],
  )

  const copyToClipboard = React.useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text)
        toast.success(t('history.copySuccess'))
      } catch {
        toast.error(t('history.copyFailed'))
      }
    },
    [t],
  )

  const deleteItem = React.useCallback(
    async (id: string) => {
      try {
        const version = requestVersionRef.current
        await window.electronAPI.deleteHistoryItem(id)
        // A pending query or an emptied page needs fresh totals and a cursor.
        if (version !== requestVersionRef.current || (items.length === 1 && cursor)) {
          setReloadVersion((value) => value + 1)
          return
        }
        requestVersionRef.current += 1
        setLoadingMore(false)
        setPage((prev) => ({
          ...prev,
          items: prev.items.filter((item) => item.id !== id),
          total: Math.max(0, prev.total - 1),
          totalAll: Math.max(0, prev.totalAll - 1),
        }))
        const index = items.findIndex((item) => item.id === id)
        const neighbor = items[index + 1] ?? items[index - 1]
        setSelectedId((prev) => (prev === id ? (neighbor?.id ?? null) : prev))
      } catch {
        toast.error(t('history.deleteFailed'))
      }
    },
    [cursor, items, t],
  )

  const clearAll = React.useCallback(async () => {
    if (!window.confirm(t('history.clearConfirm'))) return
    try {
      await window.electronAPI.clearHistory()
      requestVersionRef.current += 1
      setLoadingMore(false)
      setPage(emptyPage)
      setSelectedId(null)
      setSearchQuery('')
      setEffectiveQuery('')
      setReloadVersion((value) => value + 1)
    } catch {
      toast.error(t('history.clearFailed'))
    }
  }, [t])

  return (
    <div className="mx-auto max-w-[1040px] px-4 py-7 md:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-[26px] font-bold tracking-tight">{t('history.title')}</h1>
        {(totalAll > 0 || searchQuery) && (
          <div className="flex max-w-full items-center gap-2">
            <div className="relative w-60 min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label={t('history.searchPlaceholder')}
                placeholder={t('history.searchPlaceholder')}
                type="search"
                className="h-9 pl-9"
                value={searchQuery}
                onCompositionStart={() => setComposing(true)}
                onCompositionEnd={(e) => {
                  setSearchQuery(e.currentTarget.value)
                  setComposing(false)
                }}
                maxLength={200}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <Select value={sortOrder} onValueChange={(v) => setSortOrder(v as 'newest' | 'oldest')}>
              <SelectTrigger className="h-9 w-[124px]">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
                  <SelectValue placeholder={t('history.sortPlaceholder')} />
                </div>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">{t('history.sortNewest')}</SelectItem>
                <SelectItem value="oldest">{t('history.sortOldest')}</SelectItem>
              </SelectContent>
            </Select>
            {totalAll > 0 && (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={clearAll}
                disabled={loading || loadFailed}
                title={t('history.clearTitle')}
                className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <div role="status" className="flex h-64 items-center justify-center text-muted-foreground">
          {t('history.loading')}
        </div>
      ) : loadFailed ? (
        <div className="flex h-64 flex-col items-center justify-center gap-3">
          <p role="alert" className="text-muted-foreground">
            {t('history.loadFailed')}
          </p>
          <Button variant="outline" onClick={() => setReloadVersion((value) => value + 1)}>
            {t('history.retry')}
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-6 rounded-2xl border bg-card shadow-sm">
          <div className="flex flex-col items-center justify-center px-5 py-16 text-center">
            <div className="mb-5 grid h-[72px] w-[72px] place-items-center rounded-[22px] bg-accent text-accent-foreground">
              {totalAll === 0 ? <Mic className="h-8 w-8" /> : <Search className="h-8 w-8" />}
            </div>
            <h3 className="text-base font-semibold text-foreground">
              {totalAll === 0 ? t('history.emptyTitleNone') : t('history.emptyTitleNoMatch')}
            </h3>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_332px]">
          <div className="flex flex-col gap-5">
            {groupedItems.map((group) => (
              <div key={group.label}>
                <div className="mb-2.5 flex items-center gap-2.5">
                  <span className="font-display text-sm font-semibold text-foreground">
                    {group.label}
                  </span>
                  <span className="text-[11px] text-muted-foreground">{group.weekday}</span>
                </div>
                <div className="flex flex-col gap-2">
                  {group.items.map((item) => (
                    <HistoryRow
                      key={item.id}
                      item={item}
                      selected={selected?.id === item.id}
                      time={formatTime(item.timestamp)}
                      formatNumber={formatNumber}
                      onSelect={setSelectedId}
                      onCopy={copyToClipboard}
                      onDelete={deleteItem}
                    />
                  ))}
                </div>
              </div>
            ))}
            {cursor && (
              <div className="flex flex-col items-center gap-2 pb-4">
                <span className="text-xs text-muted-foreground">
                  {t('history.loadedCount', {
                    loaded: formatNumber(items.length),
                    total: formatNumber(total),
                  })}
                </span>
                <Button variant="outline" onClick={loadMore} disabled={loadingMore}>
                  {loadingMore ? t('history.loading') : t('history.loadMore')}
                </Button>
              </div>
            )}
          </div>

          {selected && (
            <DetailPane
              key={selected.id}
              item={selected}
              formatNumber={formatNumber}
              formatTime={formatTime}
              dateLabel={formatDateGroup(selected.timestamp)}
              weekday={formatters.weekday.format(selected.timestamp)}
              onCopy={copyToClipboard}
              onDelete={deleteItem}
            />
          )}
        </div>
      )}
    </div>
  )
}

interface HistoryRowProps {
  item: HistoryItem
  selected: boolean
  time: string
  formatNumber: (value: number) => string
  onSelect: (id: string) => void
  onCopy: (text: string) => void
  onDelete: (id: string) => void
}

const HistoryRow = React.memo(
  ({ item, selected, time, formatNumber, onSelect, onCopy, onDelete }: HistoryRowProps) => {
    const { t } = useTranslation()
    const seconds = toDurationSeconds(item.duration)
    const chars = countCharacters(item.text)

    return (
      <div
        data-history-row="true"
        className={cn(
          'vk-history-row group flex items-center gap-2 rounded-xl border px-4 transition-colors',
          selected ? 'border-primary/50 bg-accent/50' : 'bg-card hover:border-primary/30',
        )}
      >
        <button
          type="button"
          onClick={() => onSelect(item.id)}
          aria-pressed={selected}
          className="min-w-0 flex-1 cursor-pointer rounded-md py-3 text-left focus-visible:outline-ring"
        >
          <span
            className={cn(
              'text-sm leading-relaxed wrap-anywhere',
              selected
                ? 'vk-scroll block max-lg:select-text max-lg:max-h-[40vh] max-lg:overflow-y-auto max-lg:whitespace-pre-wrap lg:line-clamp-2'
                : 'line-clamp-2',
            )}
          >
            {item.text}
          </span>
          <span className="tnum mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>{time}</span>
            <span aria-hidden="true">·</span>
            <span>
              {t('time.seconds', { count: seconds, formattedCount: formatNumber(seconds) })}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {formatNumber(chars)} {t('home.charUnit')}
            </span>
            {selected && (
              <span className="lg:hidden">
                · {formatNumber(Math.round(chars / (seconds / 60)))} {t('history.detail.speed')}
              </span>
            )}
          </span>
        </button>
        <div
          className={cn(
            'flex shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100',
            selected && 'max-lg:self-start max-lg:pt-2 max-lg:opacity-100',
          )}
        >
          <Button
            variant="ghost"
            size="icon-sm"
            title={t('history.copyTitle')}
            onClick={() => onCopy(item.text)}
          >
            <Copy className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title={t('history.deleteTitle')}
            onClick={() => onDelete(item.id)}
            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    )
  },
)

HistoryRow.displayName = 'HistoryRow'

interface DetailPaneProps {
  item: HistoryItem
  formatNumber: (value: number) => string
  formatTime: (timestamp: number) => string
  dateLabel: string
  weekday: string
  onCopy: (text: string) => void
  onDelete: (id: string) => void
}

function DetailPane({
  item,
  formatNumber,
  formatTime,
  dateLabel,
  weekday,
  onCopy,
  onDelete,
}: DetailPaneProps) {
  const { t } = useTranslation()
  const seconds = toDurationSeconds(item.duration)
  const chars = countCharacters(item.text)
  const cpm = Math.round(chars / (seconds / 60))

  return (
    <div className="sticky top-0 hidden max-h-[min(600px,calc(100vh-104px))] flex-col lg:flex overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="flex items-center justify-between border-b px-5 py-3.5 text-sm">
        <span className="text-muted-foreground">
          {dateLabel} · {weekday}
        </span>
        <span className="tnum font-medium">{formatTime(item.timestamp)}</span>
      </div>
      <div className="vk-scroll overflow-y-auto px-5 py-4">
        <p className="text-sm leading-[1.8] whitespace-pre-wrap text-foreground wrap-anywhere">
          {item.text}
        </p>
      </div>
      <div className="flex justify-between gap-2 px-5 pb-4">
        {[
          { value: formatNumber(chars), label: t('history.detail.chars') },
          {
            value: t('time.seconds', { count: seconds, formattedCount: formatNumber(seconds) }),
            label: t('history.detail.duration'),
          },
          { value: formatNumber(cpm), label: t('history.detail.speed') },
        ].map((stat) => (
          <div
            key={stat.label}
            className="flex flex-wrap items-baseline gap-1 text-xs text-muted-foreground"
          >
            <span>{stat.label}</span>
            <span className="tnum font-medium text-foreground">{stat.value}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 border-t px-5 py-3.5">
        <Button className="flex-1" size="sm" onClick={() => onCopy(item.text)}>
          <Copy className="h-4 w-4" />
          {t('history.copyTitle')}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          title={t('history.deleteTitle')}
          onClick={() => onDelete(item.id)}
          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
