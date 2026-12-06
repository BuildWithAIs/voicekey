/// <reference types="vite-plugin-electron/electron-env" />

declare namespace NodeJS {
  interface ProcessEnv {
    /** /dist/ or /public/ */
    VITE_PUBLIC: string
  }
}
