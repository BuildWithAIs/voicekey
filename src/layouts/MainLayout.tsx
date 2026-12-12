import { ReactNode } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  History,
  Home,
  Moon,
  Settings,
  Sparkle,
  Star,
  Sun,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useTheme } from '@/lib/useTheme'

interface MainLayoutProps {
  children: ReactNode
  currentRoute: string
}

/** 可重新着色的品牌 V 标记。 */
function VMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5.4 5 L12 18.4 L18.6 5"
        stroke="currentColor"
        strokeWidth={4.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export default function MainLayout({ children, currentRoute }: MainLayoutProps) {
  const { t } = useTranslation()
  const { theme, setTheme } = useTheme()

  const navigate = (path: string) => {
    window.location.hash = path
  }
  const isMac = window.electronAPI.platform === 'darwin'

  async function openRepository() {
    try {
      await window.electronAPI.openRepository()
    } catch {
      toast.error(t('nav.repositoryFailed'))
    }
  }

  const navItems = [
    { path: '/home', label: t('nav.home'), icon: Home },
    { path: '/settings', label: t('nav.settings'), icon: Settings },
    { path: '/history', label: t('nav.history'), icon: History },
    { path: '/dictionary', label: t('nav.dictionary'), icon: BookOpen },
  ]

  return (
    <div className="flex h-screen flex-col bg-sidebar">
      {/* 顶部拖拽区域（macOS 交通灯留白） */}
      {isMac ? <div className="drag-region h-12 shrink-0 bg-sidebar" /> : null}

      <div className="flex flex-1 overflow-hidden">
        {/* 左侧栏 */}
        <aside className="flex w-[232px] flex-col bg-sidebar px-3.5 pb-4">
          {/* 品牌 */}
          <div className="no-drag flex items-center gap-2.5 px-2 pb-4 pt-1">
            <span className="vk-brand-gradient grid h-9 w-9 place-items-center rounded-[11px] text-white shadow-[0_8px_18px_-8px_color-mix(in_oklch,var(--primary)_55%,transparent)]">
              <VMark className="h-5 w-5" />
            </span>
            <span className="font-display text-base font-bold tracking-tight text-sidebar-foreground">
              {t('app.name')}
            </span>
          </div>

          {/* 导航 */}
          <nav className="flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive = currentRoute === item.path
              return (
                <button
                  key={item.path}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => navigate(item.path)}
                  className={cn(
                    'no-drag relative flex cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2 text-[13.5px] font-medium transition-colors',
                    isActive
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                      : 'text-sidebar-foreground/70 hover:bg-accent hover:text-sidebar-foreground',
                  )}
                >
                  {isActive && (
                    <span className="absolute -left-3.5 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-primary" />
                  )}
                  <Icon className="h-[18px] w-[18px] opacity-90" />
                  {item.label}
                </button>
              )
            })}
          </nav>

          <div className="flex-1" />

          <Button
            type="button"
            variant="ghost"
            title={t('nav.openRepository')}
            className="vk-repo-link no-drag mt-3 cursor-pointer justify-start gap-3 rounded-[10px] text-[13px] text-sidebar-foreground/75"
            onClick={openRepository}
          >
            <span className="relative text-primary" aria-hidden="true">
              <Star className="vk-repo-star size-[18px]" />
              <Sparkle className="vk-repo-glint absolute -right-1.5 -top-1 size-2 fill-current" />
              <Sparkle className="vk-repo-glint absolute -bottom-0.5 -left-1 size-1.5 fill-current" />
            </span>
            {t('nav.starOnGitHub')}
            <ArrowUpRight className="ml-auto size-3.5 opacity-70" aria-hidden="true" />
          </Button>

          <div className="mt-3 flex px-2">
            <div className="no-drag flex items-center gap-0.5 rounded-full border bg-secondary p-0.5">
              <button
                onClick={() => setTheme('light')}
                title={t('theme.light')}
                className={cn(
                  'grid h-[22px] w-[26px] cursor-pointer place-items-center rounded-full transition-colors',
                  theme === 'light'
                    ? 'bg-card text-primary shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Sun className="h-[14px] w-[14px]" />
              </button>
              <button
                onClick={() => setTheme('dark')}
                title={t('theme.dark')}
                className={cn(
                  'grid h-[22px] w-[26px] cursor-pointer place-items-center rounded-full transition-colors',
                  theme === 'dark'
                    ? 'bg-card text-primary shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Moon className="h-[14px] w-[14px]" />
              </button>
            </div>
          </div>
        </aside>

        {/* 右侧内容 */}
        <main className="min-w-0 flex-1 p-3 pl-0">
          <div className="h-full overflow-hidden rounded-2xl border bg-background">
            <div className="vk-scroll h-full overflow-auto">{children}</div>
          </div>
        </main>
      </div>
    </div>
  )
}
