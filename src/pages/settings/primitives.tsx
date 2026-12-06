import { type ReactNode } from 'react'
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
      <AlertDescription className={isSuccess ? 'text-green-600 dark:text-green-500' : ''}>
        {status.message}
      </AlertDescription>
    </Alert>
  )
}

export function SectionCard({
  icon,
  title,
  desc,
  children,
}: {
  icon: ReactNode
  title: string
  desc?: string
  children: ReactNode
}) {
  return (
    <section className="rounded-2xl border bg-card p-5 shadow-sm">
      <div className="mb-5 flex items-center gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-accent text-accent-foreground">
          {icon}
        </span>
        <div>
          <h2 className="text-[15px] font-semibold text-foreground">{title}</h2>
          {desc ? <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p> : null}
        </div>
      </div>
      {children}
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
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <div className="text-[13px] font-semibold text-foreground">{title}</div>
        {desc ? (
          <div className="mt-0.5 max-w-[420px] text-xs leading-relaxed text-muted-foreground">
            {desc}
          </div>
        ) : null}
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        className="no-drag cursor-pointer disabled:cursor-not-allowed"
      />
    </div>
  )
}

export function Segmented({
  value,
  onChange,
  options,
}: {
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <div className="inline-flex rounded-lg border bg-secondary p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            'no-drag cursor-pointer rounded-md px-5 py-1.5 text-xs font-semibold transition-colors',
            value === option.value
              ? 'bg-card text-primary shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function HealthItem({ on, title, status }: { on: boolean; title: string; status: string }) {
  return (
    <div className="flex items-center gap-2.5 border-b py-2.5 last:border-b-0">
      <span
        className={cn(
          'h-2.5 w-2.5 shrink-0 rounded-full',
          on ? 'bg-green-500 ring-3 ring-green-500/20' : 'bg-muted-foreground/40',
        )}
      />
      <div>
        <div className="text-[12.5px] font-semibold text-foreground">{title}</div>
        <div className="text-[11px] text-muted-foreground">{status}</div>
      </div>
    </div>
  )
}
