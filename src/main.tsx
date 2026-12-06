import React from 'react'
import ReactDOM from 'react-dom/client'
import { Toaster } from '@/components/ui/sonner'
import { initRendererLogger } from '@/lib/logger'
import App from './App.tsx'
import i18n, { initI18n } from './i18n'
import './index.css'

initRendererLogger()

const rootEl = document.getElementById('root')
if (!rootEl) throw new Error('Root element #root not found')
const root = ReactDOM.createRoot(rootEl)

initI18n()
  .catch((error) => {
    console.error('[i18n] Failed to initialize, falling back to defaults.', error)
  })
  .finally(() => {
    root.render(
      <React.StrictMode>
        <App />
        <Toaster />
      </React.StrictMode>,
    )

    if (window.electronAPI?.onAppLanguageChanged) {
      window.electronAPI.onAppLanguageChanged((snapshot) => {
        void i18n.changeLanguage(snapshot.resolved)
        if (typeof document !== 'undefined') {
          document.documentElement.lang = snapshot.resolved
        }
      })
    }
  })
