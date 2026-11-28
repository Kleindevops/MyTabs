import { get, set, del } from 'idb-keyval'
import type { AppSettings } from './types'

const ONEDRIVE_HANDLE_KEY = 'mytabs_onedrive_dir_handle'
export const DEFAULT_BACKUP_FILENAME = 'mytabs_backup.json'

class OperationTimeoutError extends Error {
  code: string
  constructor(message: string, code = 'TIMEOUT') {
    super(message)
    this.name = 'OperationTimeoutError'
    this.code = code
  }
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string,
  code = 'TIMEOUT'
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new OperationTimeoutError(message, code))
    }, ms)
    promise.then(
      (val) => {
        clearTimeout(timer)
        resolve(val)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      }
    )
  })
}

let activeWritePromise: Promise<void> | null = null
let cachedDirHandle: FileSystemDirectoryHandle | null = null

export function getEffectiveFileName(fileName?: string): string {
  const name = fileName?.trim()
  if (!name) return DEFAULT_BACKUP_FILENAME
  return name.endsWith('.json') ? name : `${name}.json`
}

export interface BackupFileInfo {
  exists: boolean
  fileName: string
  lastModified?: number
  size?: number
  bookmarkCount?: number
  categoryCount?: number
  vaultNoteCount?: number
  data?: AppSettings
  error?: string
}

export async function inspectBackupFile(
  dirHandle: FileSystemDirectoryHandle,
  fileName: string
): Promise<BackupFileInfo> {
  const effectiveName = getEffectiveFileName(fileName)
  try {
    const fileHandle = await withTimeout(
      (dirHandle as any).getFileHandle(effectiveName, { create: false }) as Promise<FileSystemFileHandle>,
      8000,
      '读取备份文件句柄超时'
    )
    const file = await withTimeout(fileHandle.getFile(), 8000, '读取备份文件元信息超时')
    const text = await withTimeout(file.text(), 8000, '读取备份文件内容超时')
    let data: AppSettings | undefined
    try {
      data = JSON.parse(text)
    } catch {
      // JSON parse error
    }

    return {
      exists: true,
      fileName: effectiveName,
      lastModified: file.lastModified,
      size: file.size,
      bookmarkCount: Array.isArray(data?.bookmarks) ? data.bookmarks.length : undefined,
      categoryCount: Array.isArray(data?.categories) ? data.categories.length : undefined,
      vaultNoteCount: Array.isArray(data?.vaultNotes) ? data.vaultNotes.length : undefined,
      data
    }
  } catch (err: any) {
    if (err.name === 'NotFoundError') {
      return { exists: false, fileName: effectiveName }
    }
    return { exists: false, fileName: effectiveName, error: err.message }
  }
}

export async function pickOneDriveDirectory(
  targetFileName?: string
): Promise<{ success: boolean; dirName?: string; fileInfo?: BackupFileInfo; error?: string }> {
  try {
    if (!('showDirectoryPicker' in window)) {
      return { success: false, error: '您的浏览器不支持文件系统访问 API' }
    }

    const dirHandle = await (window as any).showDirectoryPicker({
      id: 'mytabs_sync_dir',
      mode: 'readwrite',
      startIn: 'documents'
    })

    // Verify write permission
    const options = { mode: 'readwrite' }
    if ((await dirHandle.queryPermission(options)) !== 'granted') {
      const status = await dirHandle.requestPermission(options)
      if (status !== 'granted') {
        return { success: false, error: '未授予目录读写权限' }
      }
    }

    cachedDirHandle = dirHandle
    await set(ONEDRIVE_HANDLE_KEY, dirHandle)

    // Inspect if backup file exists in the directory
    const effectiveName = getEffectiveFileName(targetFileName)
    const fileInfo = await inspectBackupFile(dirHandle, effectiveName)

    return { success: true, dirName: dirHandle.name, fileInfo }
  } catch (err: any) {
    if (err.name === 'AbortError') {
      return { success: false, error: '用户取消了选择' }
    }
    return { success: false, error: err.message || '选择文件夹失败' }
  }
}

export async function getOneDriveDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  if (cachedDirHandle) return cachedDirHandle
  try {
    const handle = await withTimeout(
      get<FileSystemDirectoryHandle>(ONEDRIVE_HANDLE_KEY),
      4000,
      '读取本地目录句柄超时'
    )
    if (handle) cachedDirHandle = handle
    return handle || null
  } catch {
    return null
  }
}

export async function getOneDriveHandleStatus(): Promise<{
  hasHandle: boolean
  permission: 'granted' | 'prompt' | 'denied' | 'missing'
  dirName?: string
}> {
  try {
    const handle = await getOneDriveDirectoryHandle()
    if (!handle) {
      return { hasHandle: false, permission: 'missing' }
    }
    const status = await withTimeout(
      (handle as any).queryPermission({ mode: 'readwrite' }) as Promise<PermissionState>,
      3000,
      '检查目录权限超时'
    )
    return {
      hasHandle: true,
      permission: status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'prompt',
      dirName: handle.name
    }
  } catch {
    return { hasHandle: false, permission: 'missing' }
  }
}

export async function writeBackupToOneDrive(
  settings: AppSettings,
  customFileName?: string,
  allowInteractivePermission: boolean = true
): Promise<{ success: boolean; error?: string; needsRebind?: boolean; timestamp?: number }> {
  // Prevent concurrent writes (e.g. background auto-sync colliding with manual backup)
  if (activeWritePromise) {
    if (!allowInteractivePermission) {
      return { success: false, error: '已有备份任务正在执行' }
    }
    try {
      await withTimeout(activeWritePromise, 5000, '等待上一次备份完成超时')
    } catch {
      // Proceed even if previous background write timed out
    }
  }

  let releaseLock!: () => void
  const lockPromise = new Promise<void>((resolve) => {
    releaseLock = resolve
  })
  activeWritePromise = lockPromise

  let writable: FileSystemWritableFileStream | null = null
  try {
    const dirHandle = await withTimeout(
      getOneDriveDirectoryHandle(),
      5000,
      '读取本地目录授权句柄超时'
    )
    if (!dirHandle) {
      return {
        success: false,
        needsRebind: true,
        error: '当前浏览器未找到已授权的同步目录（可能是导入了配置或更换了环境），请先点击「选择存储文件夹」重新授权'
      }
    }

    let status: PermissionState | 'timeout' = 'prompt'
    try {
      status = await withTimeout(
        (dirHandle as any).queryPermission({ mode: 'readwrite' }) as Promise<PermissionState>,
        3000,
        '检查目录写入权限超时',
        'PERMISSION_TIMEOUT'
      )
    } catch (permErr: any) {
      if (permErr instanceof OperationTimeoutError && permErr.code === 'PERMISSION_TIMEOUT') {
        status = 'timeout'
      } else {
        throw permErr
      }
    }

    if (status === 'timeout') {
      if (!allowInteractivePermission) {
        return {
          success: false,
          needsRebind: true,
          error: '目录权限检查超时，请点击「重新授权目录」'
        }
      }
      // Fall through to attempt direct file write; if browser blocks or times out, catch will trigger needsRebind
    } else if (status !== 'granted') {
      if (!allowInteractivePermission) {
        return { success: false, error: '后台自动同步等待目录写入授权' }
      }
      const reqStatus = await withTimeout(
        (dirHandle as any).requestPermission({ mode: 'readwrite' }) as Promise<PermissionState>,
        15000,
        '目录写入授权超时（浏览器未响应授权弹窗），请点击「重新授权目录」或改用下方导出 JSON',
        'PERMISSION_TIMEOUT'
      )
      if (reqStatus !== 'granted') {
        return { success: false, needsRebind: true, error: '未授予写入权限，请重新点击授权或更换文件夹' }
      }
    }

    const effectiveName = getEffectiveFileName(customFileName || settings.oneDrive?.backupFileName)
    const fileHandle = await withTimeout(
      (dirHandle as any).getFileHandle(effectiveName, { create: true }) as Promise<FileSystemFileHandle>,
      8000,
      '打开或创建备份文件超时'
    )
    writable = await withTimeout(
      fileHandle.createWritable() as Promise<FileSystemWritableFileStream>,
      10000,
      '获取文件写入流超时（可能被 OneDrive 或其他程序锁定）'
    )

    // Stamp current sync time into the payload so backups carry metadata
    const timestamp = Date.now()
    const payload = {
      ...settings,
      vaultNotes: Array.isArray(settings.vaultNotes) ? settings.vaultNotes : [],
      oneDrive: {
        ...settings.oneDrive,
        lastSyncTime: timestamp
      }
    }

    const content = JSON.stringify(payload, null, 2)
    await withTimeout(writable.write(content), 10000, '写入备份数据超时')
    await withTimeout(writable.close(), 12000, '保存关闭备份文件超时（文件可能正被同步盘占用，请稍后重试）')
    writable = null

    return { success: true, timestamp }
  } catch (err: any) {
    if (writable) {
      await writable.abort().catch(() => {})
    }
    const isNotFound = err?.name === 'NotFoundError'
    const isNotAllowed = err?.name === 'NotAllowedError' || err?.name === 'SecurityError'
    const isPermTimeout = err instanceof OperationTimeoutError && err.code === 'PERMISSION_TIMEOUT'
    return {
      success: false,
      needsRebind: isNotFound || isNotAllowed || isPermTimeout,
      error: isNotFound
        ? '同步文件夹已被移动或删除，请重新选择文件夹'
        : (err?.message || '写入备份文件失败')
    }
  } finally {
    if (activeWritePromise === lockPromise) {
      activeWritePromise = null
    }
    releaseLock()
  }
}

export async function readBackupFromOneDrive(
  customFileName?: string
): Promise<{ success: boolean; data?: AppSettings; lastModified?: number; needsRebind?: boolean; error?: string }> {
  try {
    const dirHandle = await getOneDriveDirectoryHandle()
    if (!dirHandle) {
      return {
        success: false,
        needsRebind: true,
        error: '当前浏览器未找到已授权的同步目录，请先点击「选择存储文件夹」'
      }
    }

    const status = await (dirHandle as any).queryPermission({ mode: 'readwrite' })
    if (status !== 'granted') {
      const reqStatus = await (dirHandle as any).requestPermission({ mode: 'readwrite' })
      if (reqStatus !== 'granted') {
        return { success: false, error: '未授予目录读取权限，请重新授权' }
      }
    }

    const effectiveName = getEffectiveFileName(customFileName)
    const fileInfo = await inspectBackupFile(dirHandle, effectiveName)
    if (!fileInfo.exists || !fileInfo.data) {
      return { success: false, error: fileInfo.error || `未在目录中找到备份文件 ${effectiveName}` }
    }

    return {
      success: true,
      data: fileInfo.data,
      lastModified: fileInfo.lastModified
    }
  } catch (err: any) {
    return { success: false, error: err?.message || '读取备份文件失败' }
  }
}

export async function checkExternalUpdate(
  lastSyncTime?: number,
  customFileName?: string
): Promise<{ hasUpdate: boolean; remoteModified?: number; bookmarkCount?: number }> {
  try {
    const dirHandle = await getOneDriveDirectoryHandle()
    if (!dirHandle) return { hasUpdate: false }

    const effectiveName = getEffectiveFileName(customFileName)
    const fileInfo = await inspectBackupFile(dirHandle, effectiveName)
    if (!fileInfo.exists || !fileInfo.lastModified) {
      return { hasUpdate: false }
    }

    // If file on disk is at least 2 seconds newer than our last sync time
    if (fileInfo.lastModified > (lastSyncTime || 0) + 2000) {
      return {
        hasUpdate: true,
        remoteModified: fileInfo.lastModified,
        bookmarkCount: fileInfo.bookmarkCount
      }
    }
    return { hasUpdate: false }
  } catch {
    return { hasUpdate: false }
  }
}

export async function removeOneDriveBinding(): Promise<void> {
  cachedDirHandle = null
  await del(ONEDRIVE_HANDLE_KEY)
}
