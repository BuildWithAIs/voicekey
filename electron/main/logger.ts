import { app } from 'electron'
import log from 'electron-log'
import fs from 'node:fs'
import path from 'node:path'
import {
  LOG_DATA_MAX_LENGTH,
  LOG_FILE_MAX_SIZE_BYTES,
  LOG_MESSAGE_MAX_LENGTH,
  LOG_RETENTION_DAYS,
  LOG_STACK_HEAD_LINES,
  LOG_STACK_TAIL_LINES,
} from '../shared/constants'
import type { LogEntryPayload } from '../shared/types'

const LOG_FILE_NAME = 'voice-key.log'
const LOG_FILE_PREFIX = 'voice-key'

let initialized = false

export const getLogDirectory = () => app.getPath('logs')
const getLogFilePath = () => path.join(getLogDirectory(), LOG_FILE_NAME)

const clampText = (value: string, maxLength: number) => {
  if (value.length <= maxLength) return value
  const lines = value.split('\n')
  if (lines.length > LOG_STACK_HEAD_LINES + LOG_STACK_TAIL_LINES) {
    const head = lines.slice(0, LOG_STACK_HEAD_LINES).join('\n')
    const tail = lines.slice(-LOG_STACK_TAIL_LINES).join('\n')
    const omitted = lines.length - (LOG_STACK_HEAD_LINES + LOG_STACK_TAIL_LINES)
    return `${head}\n... (${omitted} lines omitted) ...\n${tail}`
  }
  return `${value.slice(0, maxLength)}...`
}

const sanitize = (value: string) => value.replace(/\r/g, '\\r').replace(/\n/g, '\\n')

const safeStringify = (data: unknown): string => {
  if (data === undefined) return ''
  if (typeof data === 'string') return sanitize(data)
  if (data instanceof Error) {
    return sanitize(`${data.name}: ${data.message}${data.stack ? `\n${data.stack}` : ''}`)
  }
  try {
    return sanitize(JSON.stringify(data))
  } catch {
    return '[unserializable]'
  }
}

const formatArgs = (args: unknown[]) =>
  clampText(args.map((arg) => safeStringify(arg)).join(' '), LOG_MESSAGE_MAX_LENGTH)

const cleanupOldLogs = async () => {
  const dir = getLogDirectory()
  if (!fs.existsSync(dir)) return
  const cutoff = Date.now() - LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000
  const currentLogFile = getLogFilePath()

  for (const entry of fs.readdirSync(dir)) {
    if (!entry.startsWith(LOG_FILE_PREFIX)) continue
    const filePath = path.join(dir, entry)
    if (filePath === currentLogFile) continue
    try {
      const stats = await fs.promises.stat(filePath)
      if (!stats.isFile() || stats.mtimeMs >= cutoff) continue
      await fs.promises.unlink(filePath).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'EBUSY') throw error
      })
    } catch (error) {
      log.scope('main').warn('[Logger] Failed to cleanup log file', {
        filePath,
        error: safeStringify(error),
      })
    }
  }
}

const attachConsole = (scopedLog: ReturnType<typeof log.scope>) => {
  const bindings: Array<
    ['log' | 'info' | 'warn' | 'error' | 'debug', 'info' | 'warn' | 'error' | 'debug']
  > = [
    ['log', 'info'],
    ['info', 'info'],
    ['warn', 'warn'],
    ['error', 'error'],
    ['debug', 'debug'],
  ]
  for (const [method, level] of bindings) {
    const original = console[method].bind(console)
    console[method] = (...args: unknown[]) => {
      scopedLog[level](formatArgs(args))
      original(...args)
    }
  }
}

export const initializeLogger = () => {
  if (initialized) return log
  fs.mkdirSync(getLogDirectory(), { recursive: true })

  log.transports.file.resolvePathFn = getLogFilePath
  log.transports.file.maxSize = LOG_FILE_MAX_SIZE_BYTES
  log.transports.file.level = process.env.VITE_DEV_SERVER_URL ? 'debug' : 'info'
  log.transports.file.format = '{y}-{m}-{d} {h}:{i}:{s}.{ms} [{level}] [{scope}] {text}'
  log.transports.console.level = false
  log.transports.file.archiveLogFn = (oldLogFile) => {
    const filePath = oldLogFile.path
    const ext = path.extname(filePath)
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
    fs.renameSync(
      filePath,
      path.join(path.dirname(filePath), `${path.basename(filePath, ext)}-${timestamp}${ext}`),
    )
  }

  let errorCount = 0
  log.catchErrors({
    showDialog: false,
    onError: () => {
      errorCount += 1
      return errorCount <= 10
    },
  })
  void cleanupOldLogs()

  const scoped = log.scope('main')
  attachConsole(scoped)
  scoped.info('[Logger] Initialized', {
    logFile: getLogFilePath(),
    retentionDays: LOG_RETENTION_DAYS,
    maxFileSizeBytes: LOG_FILE_MAX_SIZE_BYTES,
  })

  initialized = true
  return log
}

export const writeLog = ({ level, message, scope, data }: LogEntryPayload) => {
  const target = log.scope(scope ?? 'main')
  const extra = data === undefined ? '' : clampText(safeStringify(data), LOG_DATA_MAX_LENGTH)
  const clampedMessage = clampText(message, LOG_MESSAGE_MAX_LENGTH)
  const text = extra ? `${clampedMessage} ${extra}` : clampedMessage
  target[level](text)
}

export const readLogTail = (maxBytes: number) => {
  const filePath = getLogFilePath()
  try {
    if (!fs.existsSync(filePath)) return ''
    const { size } = fs.statSync(filePath)
    if (size === 0) return ''
    const readSize = Math.min(size, maxBytes)
    const buffer = Buffer.alloc(readSize)
    const fd = fs.openSync(filePath, 'r')
    try {
      fs.readSync(fd, buffer, 0, readSize, size - readSize)
    } finally {
      fs.closeSync(fd)
    }
    const text = buffer.toString('utf8')
    return text.includes('\uFFFD') ? text.replace(/\uFFFD/g, '?') : text
  } catch (error) {
    log.scope('main').error('[Logger] Failed to read log tail', safeStringify(error))
    return ''
  }
}
