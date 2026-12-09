import { app } from 'electron'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Worker, type TransferListItem } from 'node:worker_threads'
import { RECORDING } from '../shared/constants'
import type { LocalASRDownloadProgress, LocalASRStatus } from '../shared/types'
import { downloadASRAsset, type ASRAsset } from './asr-download'
import { getASRModelStorageDir, removeManagedASRInstallDir } from './asr-model-storage'
import { getASRIdleTimeout, getASRThreadCount, watchASRMemory } from './asr-runtime-policy'
import { detectPublicIpCountryCode, orderDownloadSourcesForCountry } from './download-region'
import { t } from './i18n'

type ProgressCallback = (progress: LocalASRDownloadProgress) => void
type WorkerResponse =
  | { id: number; ok: true; result?: unknown }
  | { id: number; ok: false; error: string }
type WorkerRequest = {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

export interface ASRRuntimeSpec {
  label: string
  installDirName: string
  devEnvVar: string
  modelName: string
  modelVersion: string
  healthCheckVersion: number
  primaryFile: string
  files: readonly ASRAsset[]
  downloadSizeBytes: number
  missingPrefix?: string
  orderUrlsByRegion?: boolean
  workerFileName: string
  createWorkerData: (numThreads: number, sherpaModulePath: string) => Record<string, unknown>
  onWorkerEvent?: (message: Record<string, unknown>) => void
  onWorkerFailure?: (error: Error) => void
  isIdleBlocked?: () => boolean
  onBeforeTerminate?: () => void
  releaseBeforeDelete: () => Promise<void>
}

const nodeRequire = createRequire(import.meta.url)

function fileHasSize(filePath: string, sizeBytes: number): boolean {
  try {
    return fs.statSync(filePath).size === sizeBytes
  } catch {
    return false
  }
}

export function createASRRuntimeController(spec: ASRRuntimeSpec) {
  let downloadController: AbortController | null = null
  let activeDownload: Promise<LocalASRStatus> | null = null
  let deletingAssets = false
  let currentProgress: LocalASRDownloadProgress | undefined
  let lastError: string | undefined
  let worker: Worker | null = null
  let idleTimer: NodeJS.Timeout | null = null
  let stopMemoryWatch: (() => void) | null = null
  let workerThreadCount = 0
  let runtimeReady = false
  let terminating: Promise<void> | null = null
  let nextRequestId = 1
  let cancelledBefore = 0
  const pendingRequests = new Map<number, WorkerRequest>()

  const getPaths = () => {
    const installDir = path.join(getASRModelStorageDir(), spec.installDirName)
    const modelDir = path.join(installDir, 'models', spec.modelVersion)
    return {
      installDir,
      modelDir,
      manifestPath: path.join(modelDir, 'model.json'),
      modelPath: path.join(modelDir, spec.primaryFile),
    }
  }

  const hasRequiredFiles = (dir: string): boolean =>
    spec.files.every((file) => fileHasSize(path.join(dir, file.name), file.sizeBytes))

  const isManifestReady = (manifestPath: string): boolean => {
    if (!fs.existsSync(manifestPath)) return false
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
      return (
        manifest.version === spec.healthCheckVersion && manifest.modelVersion === spec.modelVersion
      )
    } catch {
      return false
    }
  }

  const getReadyModelDir = (paths = getPaths()): string | null => {
    if (!app.isPackaged) {
      const candidates = [
        process.env[spec.devEnvVar],
        path.join(process.cwd(), 'resources', 'asr', spec.installDirName),
      ].filter((candidate): candidate is string => Boolean(candidate))
      const devDir = candidates.find(hasRequiredFiles)
      if (devDir) return devDir
    }
    return isManifestReady(paths.manifestPath) && hasRequiredFiles(paths.modelDir)
      ? paths.modelDir
      : null
  }

  const getMissingFiles = (paths: ReturnType<typeof getPaths>): string[] => {
    const prefix = spec.missingPrefix ?? ''
    const missing = spec.files
      .filter((file) => !fileHasSize(path.join(paths.modelDir, file.name), file.sizeBytes))
      .map((file) => `${prefix}${file.name}`)
    if (missing.length === 0 && !isManifestReady(paths.manifestPath)) {
      missing.push(`${prefix}model.json`)
    }
    return missing.length > 0 ? missing : ['model']
  }

  const getStatus = (): LocalASRStatus => {
    const paths = getPaths()
    const modelDir = getReadyModelDir(paths)
    return {
      supported: true,
      ready: Boolean(modelDir),
      downloading: Boolean(activeDownload),
      runtimeState: runtimeReady ? 'ready' : worker ? 'loading' : 'unloaded',
      modelName: spec.modelName,
      installDir: paths.installDir,
      hasFiles: fs.existsSync(paths.installDir),
      storageDir: getASRModelStorageDir(),
      modelPath: modelDir ? path.join(modelDir, spec.primaryFile) : paths.modelPath,
      missing: modelDir ? [] : getMissingFiles(paths),
      downloadSizeBytes: spec.downloadSizeBytes,
      progress: currentProgress,
      error: lastError,
    }
  }

  const requireReadyModelDir = (): string => {
    const modelDir = getReadyModelDir()
    if (!modelDir) throw new Error(`${spec.label} model is not downloaded yet`)
    return modelDir
  }

  const clearIdleTimer = (): void => {
    if (!idleTimer) return
    clearTimeout(idleTimer)
    idleTimer = null
  }

  const rejectAllRequests = (error: Error): void => {
    for (const request of pendingRequests.values()) {
      clearTimeout(request.timer)
      request.reject(error)
    }
    pendingRequests.clear()
  }

  const detachWorker = (target: Worker): boolean => {
    if (worker !== target) return false
    worker = null
    stopMemoryWatch?.()
    stopMemoryWatch = null
    runtimeReady = false
    clearIdleTimer()
    return true
  }

  const terminate = async (): Promise<void> => {
    clearIdleTimer()
    cancelledBefore = ++nextRequestId
    spec.onBeforeTerminate?.()
    if (terminating) return terminating
    const current = worker
    if (!current) return
    detachWorker(current)
    rejectAllRequests(new Error('ASR worker was stopped'))
    terminating = current
      .terminate()
      .then(() => undefined)
      .finally(() => {
        terminating = null
      })
    await terminating
  }

  const scheduleIdleTermination = (): void => {
    clearIdleTimer()
    if (!worker || spec.isIdleBlocked?.()) return
    const idleSince = Date.now()
    const check = () => {
      if (Date.now() - idleSince >= getASRIdleTimeout()) {
        idleTimer = null
        void terminate().catch((error: unknown) =>
          console.error('[ASR] Idle release failed:', error),
        )
        return
      }
      idleTimer = setTimeout(check, 30_000)
      idleTimer.unref()
    }
    idleTimer = setTimeout(check, 30_000)
    idleTimer.unref()
  }

  const getWorker = (): Worker => {
    if (worker) return worker
    const numThreads = getASRThreadCount()
    const workerUrl = pathToFileURL(
      path.join(path.dirname(fileURLToPath(import.meta.url)), spec.workerFileName),
    )
    const spawned = new Worker(workerUrl, {
      workerData: spec.createWorkerData(numThreads, nodeRequire.resolve('sherpa-onnx-node')),
    })
    worker = spawned
    workerThreadCount = numThreads
    stopMemoryWatch = watchASRMemory(() => {
      const error = new Error(t('errors.asrMemory'))
      rejectAllRequests(error)
      spec.onWorkerFailure?.(error)
      void terminate()
    })

    spawned.on('message', (message: WorkerResponse | Record<string, unknown>) => {
      if ('event' in message) {
        spec.onWorkerEvent?.(message)
        return
      }
      const response = message as WorkerResponse
      const request = pendingRequests.get(response.id)
      if (!request) return
      pendingRequests.delete(response.id)
      clearTimeout(request.timer)
      if (response.ok) {
        runtimeReady = true
        request.resolve(response.result)
      } else {
        request.reject(new Error(response.error))
      }
    })

    spawned.on('error', (error) => {
      if (!detachWorker(spawned)) return
      const workerError = error instanceof Error ? error : new Error(`${spec.label} worker failed`)
      rejectAllRequests(workerError)
      spec.onWorkerFailure?.(workerError)
    })

    spawned.on('exit', (code) => {
      if (!detachWorker(spawned)) return
      const exitError = new Error(`${spec.label} worker exited with code ${code}`)
      rejectAllRequests(exitError)
      spec.onWorkerFailure?.(exitError)
    })

    return spawned
  }

  const call = async <TResult>(
    command: Record<string, unknown>,
    timeoutMs: number = RECORDING.WORKER_TIMEOUT_MS,
    transferList?: readonly TransferListItem[],
  ): Promise<TResult> => {
    if (terminating) await terminating
    const activeWorker = getWorker()
    const id = nextRequestId++
    return new Promise<TResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        const request = pendingRequests.get(id)
        if (!request) return
        pendingRequests.delete(id)
        request.reject(new Error('ASR operation timed out'))
        void terminate()
      }, timeoutMs)

      pendingRequests.set(id, {
        timer,
        resolve: resolve as (value: unknown) => void,
        reject,
      })

      try {
        activeWorker.postMessage({ ...command, id }, transferList)
      } catch (error) {
        pendingRequests.delete(id)
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error(`Failed to post ${spec.label} request`))
      }
    })
  }

  const updateProgress = (receivedBytes: number, onProgress?: ProgressCallback): void => {
    currentProgress = {
      phase: 'model',
      receivedBytes,
      totalBytes: spec.downloadSizeBytes,
      percent: Math.min(100, Math.round((receivedBytes / spec.downloadSizeBytes) * 100)),
    }
    onProgress?.(currentProgress)
  }

  const downloadInternal = async (
    signal: AbortSignal,
    onProgress?: ProgressCallback,
  ): Promise<LocalASRStatus> => {
    const paths = getPaths()
    if (getReadyModelDir(paths)) {
      lastError = undefined
      return getStatus()
    }

    const stagingDir = `${paths.modelDir}.download`
    let downloadedBytes = 0

    try {
      await terminate()
      const countryCode = spec.orderUrlsByRegion ? await detectPublicIpCountryCode() : null
      updateProgress(0, onProgress)
      fs.mkdirSync(stagingDir, { recursive: true })

      for (const file of spec.files) {
        const asset = spec.orderUrlsByRegion
          ? { ...file, urls: orderDownloadSourcesForCountry(file.urls, countryCode) }
          : file
        const outputPath = path.join(stagingDir, file.name)
        const reusePath = path.join(paths.modelDir, file.name)
        const bytesBefore = downloadedBytes
        downloadedBytes += await downloadASRAsset(
          asset,
          outputPath,
          signal,
          (bytes) => updateProgress(bytesBefore + bytes, onProgress),
          () => {
            currentProgress = {
              ...(currentProgress ?? {
                phase: 'verify',
                receivedBytes: bytesBefore,
                totalBytes: spec.downloadSizeBytes,
              }),
              phase: 'verify',
              receivedBytes: currentProgress?.receivedBytes ?? bytesBefore,
            }
            onProgress?.(currentProgress)
          },
          reusePath,
        )
      }

      signal.throwIfAborted()
      currentProgress = {
        ...(currentProgress ?? {
          phase: 'initialize',
          receivedBytes: downloadedBytes,
          totalBytes: spec.downloadSizeBytes,
          percent: 100,
        }),
        phase: 'initialize',
      }
      onProgress?.(currentProgress)

      // Model verification expands the worker's WASM linear memory even after freeing
      // the temporary recognizer; terminating returns that memory to the OS.
      try {
        await call<void>({ command: 'verify', modelDir: stagingDir })
      } finally {
        await terminate()
      }

      signal.throwIfAborted()
      fs.writeFileSync(
        path.join(stagingDir, 'model.json'),
        JSON.stringify(
          {
            version: spec.healthCheckVersion,
            modelVersion: spec.modelVersion,
            files: spec.files.map(({ name, sizeBytes, sha256 }) => ({ name, sizeBytes, sha256 })),
            checkedAt: new Date().toISOString(),
          },
          null,
          2,
        ),
        'utf8',
      )

      fs.rmSync(paths.modelDir, { recursive: true, force: true })
      fs.mkdirSync(path.dirname(paths.modelDir), { recursive: true })
      fs.renameSync(stagingDir, paths.modelDir)

      lastError = undefined
      return getStatus()
    } catch (error) {
      lastError = signal.aborted
        ? undefined
        : error instanceof Error
          ? error.message
          : `${spec.label} download failed`
      throw error
    }
  }

  return {
    getStatus,
    requireReadyModelDir,
    isDeleting: () => deletingAssets,
    getGeneration: () => nextRequestId,
    isCancelled: (generation: number) => generation < cancelledBefore,
    isTerminating: () => Boolean(terminating),
    awaitTerminating: async () => {
      if (terminating) await terminating
    },
    needsThreadReset: () => Boolean(worker && workerThreadCount !== getASRThreadCount()),
    clearIdleTimer,
    scheduleIdleTermination,
    getWorker,
    call,
    terminate,
    download: async (onProgress?: ProgressCallback): Promise<LocalASRStatus> => {
      if (deletingAssets) {
        throw new Error(`Cannot download ${spec.label} model while deletion is in progress`)
      }
      if (activeDownload) return activeDownload
      const controller = new AbortController()
      downloadController = controller
      activeDownload = downloadInternal(controller.signal, onProgress).finally(() => {
        activeDownload = null
        downloadController = null
        currentProgress = undefined
      })
      await activeDownload
      return getStatus()
    },
    cancelDownload: async (): Promise<void> => {
      if (!activeDownload) return
      downloadController?.abort()
      await terminate()
      await activeDownload.catch(() => undefined)
    },
    deleteAssets: async (): Promise<LocalASRStatus> => {
      if (activeDownload) {
        throw new Error(`Cannot delete ${spec.label} model while it is downloading`)
      }
      if (deletingAssets) {
        throw new Error(`${spec.label} model deletion is already in progress`)
      }
      deletingAssets = true
      try {
        await spec.releaseBeforeDelete()
        removeManagedASRInstallDir(getPaths().installDir)
        currentProgress = undefined
        lastError = undefined
        return getStatus()
      } finally {
        deletingAssets = false
      }
    },
  }
}
