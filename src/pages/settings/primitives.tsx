import { useId, type ReactNode } from 'react'
import { CheckCircle2, XCircle } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

export type TestStatus = {
  type: 'success' | 'error'
  message: string
} | null

export type SaveStatus = {
  state: 'saving' | 'success' | 'error' | 'invalid'
  message: string
} | null

export function InlineFeedback({
  status,
  className = '',
  testId,
}: {
  status: TestStatus | SaveStatus
  className?: string
  testId?: string
}) {
  if (!status) return null

  const isSaveStatus = 'state' in status
  const isSuccess = isSaveStatus ? status.state === 'success' : status.type === 'success'
  const isSaving = isSaveStatus ? status.state === 'saving' : false
  const isError = isSaveStatus
    ? status.state === 'error' || status.state === 'invalid'
    : status.type === 'error'

  return (
    <Alert variant={isError ? 'destructive' : 'default'} className={className} data-testid={testId}>
      {isSaving ? (
        <div className="mt-0.5 h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : isSuccess ? (
        <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-500" />
      ) : (
        <XCircle className="h-4 w-4" />
      )}
      <AlertDescription
        className={cn(
          'min-w-0 wrap-anywhere',
          isSuccess && 'text-emerald-700 dark:text-emerald-400',
        )}
      >
        {status.message}
      </AlertDescription>
    </Alert>
  )
}

export function SectionCard({
  icon,
  title,
  desc,
  aside,
  children,
  className,
}: {
  icon?: ReactNode
  title: string
  desc?: string
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[16px] font-semibold">
          {icon}
          {title}
        </h2>
        {aside}
      </div>
      <div className={cn('rounded-xl border bg-card p-4 min-[820px]:px-5', className)}>
        {desc && <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">{desc}</p>}
        {children}
      </div>
    </section>
  )
}

export function ToggleRow({
  title,
  desc,
  checked,
  onChange,
  disabled = false,
}: {
  title: string
  desc?: string
  checked: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <label className={cn('text-sm font-medium', !disabled && 'cursor-pointer')} htmlFor={id}>
          {title}
        </label>
        {desc ? (
          <div id={`${id}-desc`} className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            {desc}
          </div>
        ) : null}
      </div>
      <Switch
        id={id}
        aria-describedby={desc ? `${id}-desc` : undefined}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        className="no-drag cursor-pointer disabled:cursor-not-allowed"
      />
    </div>
  )
}
