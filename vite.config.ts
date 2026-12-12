import { defineConfig } from 'vite'
import path from 'node:path'
import electron from 'vite-plugin-electron/simple'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import pkg from './package.json' with { type: 'json' }

export default defineConfig(({ mode }) => {
  const isDev = mode === 'development'

  return {
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    plugins: [
      react(),
      tailwindcss(),
      electron({
        main: {
          entry: {
            main: 'electron/main/main.ts',
            'local-asr-worker': 'electron/main/local-asr-worker.ts',
            'qwen3-asr-worker': 'electron/main/qwen3-asr-worker.ts',
            'streaming-asr-worker': 'electron/main/streaming-asr-worker.ts',
          },
          vite: {
            build: {
              outDir: 'dist-electron',
              // Production main builds run before preload builds, so clear stale worker entries here.
              // Watch mode must preserve preload.cjs while either Electron build is refreshed.
              emptyOutDir: !isDev,
              rolldownOptions: {
                output: {
                  format: 'esm',
                  entryFileNames: '[name].mjs',
                },
                external: [
                  '@nut-tree-fork/libnut-darwin',
                  '@nut-tree-fork/libnut-linux',
                  '@nut-tree-fork/libnut-win32',
                  'uiohook-napi',
                  '@ffmpeg-installer/ffmpeg',
                  'sherpa-onnx-node',
                ],
              },
            },
          },
        },
        preload: {
          input: path.join(import.meta.dirname, 'electron/preload/preload.ts'),
          vite: {
            build: {
              outDir: 'dist-electron',
              sourcemap: isDev,
              emptyOutDir: false,
              rolldownOptions: {
                output: {
                  format: 'cjs',
                  entryFileNames: 'preload.cjs',
                },
              },
            },
          },
        },
        renderer: {},
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
        '@electron': path.resolve(import.meta.dirname, './electron'),
      },
    },
  }
})
