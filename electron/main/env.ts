import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

let mainDist = ''
let rendererDist = ''
let vitePublic = ''
let initialized = false

export const VITE_DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL']

export function initEnv(): void {
  if (initialized) return
  const appRoot = path.join(__dirname, '..')
  mainDist = path.join(appRoot, 'dist-electron')
  rendererDist = path.join(appRoot, 'dist')
  vitePublic = VITE_DEV_SERVER_URL ? path.join(appRoot, 'public') : rendererDist
  process.env.VITE_PUBLIC = vitePublic
  initialized = true
  console.log('[Env] Initialized:', {
    MAIN_DIST: mainDist,
    RENDERER_DIST: rendererDist,
    VITE_PUBLIC: vitePublic,
    VITE_DEV_SERVER_URL: VITE_DEV_SERVER_URL || '(production)',
  })
}

function ensureInitialized(): void {
  if (!initialized) {
    throw new Error('[Env] Environment not initialized. Call initEnv() first in main.ts')
  }
}

export function getMainDist(): string {
  ensureInitialized()
  return mainDist
}

export function getRendererDist(): string {
  ensureInitialized()
  return rendererDist
}

export function getVitePublic(): string {
  ensureInitialized()
  return vitePublic
}
