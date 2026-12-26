import { useQueryClient } from '@tanstack/react-query'
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  ApiClientError,
  UploadAbortedError,
  cancelUpload,
  completeUpload,
  createUploadSession,
  getUploadStatus,
  putUploadChunk,
} from '~/lib/api'

export type UploadStatusKind = 'queued' | 'uploading' | 'processing' | 'done' | 'error' | 'canceled'

export type UploadItem = {
  key: string
  name: string
  sizeBytes: number
  loadedBytes: number
  status: UploadStatusKind
  error: string | null
}

type Job = {
  key: string
  file: File
  name: string
  parentId: string
  uploadId: string | null
  xhr: XMLHttpRequest | null
  canceled: boolean
  phase: 'queued' | 'uploading' | 'processing'
  replaceNodeId: string | null
}

export type EnqueueEntry = { file: File; name: string; replaceNodeId?: string }

type UploadsValue = {
  items: UploadItem[]
  enqueue: (entries: EnqueueEntry[], parentId: string) => void
  cancel: (key: string) => void
  retry: (key: string) => void
  dismiss: (key: string) => void
  clearFinished: () => void
}

const UploadsContext = createContext<UploadsValue | null>(null)

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

let keyCounter = 0

export function UploadProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [items, setItems] = useState<UploadItem[]>([])
  const jobsRef = useRef(new Map<string, Job>())

  const patchItem = useCallback((key: string, patch: Partial<UploadItem>) => {
    setItems((current) =>
      current.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    )
  }, [])

  const invalidate = useCallback(() => {
    for (const key of ['nodes', 'trash', 'starred', 'recent', 'search', 'storage', 'versions', 'activity', 'auth']) {
      void queryClient.invalidateQueries({ queryKey: [key] })
    }
  }, [queryClient])

  const runJob = useCallback(
    async (job: Job) => {
      const { key } = job
      job.canceled = false
      job.phase = 'uploading'
      patchItem(key, { status: 'uploading', error: null, loadedBytes: 0 })
      try {
        const created = await createUploadSession({
          parentId: job.parentId,
          name: job.name,
          sizeBytes: job.file.size,
          mime: job.file.type || undefined,
          ...(job.replaceNodeId ? { replaceNodeId: job.replaceNodeId } : {}),
        })
        job.uploadId = created.upload.id
        if (job.canceled) {
          void cancelUpload(created.upload.id).catch(() => {})
          throw new UploadAbortedError()
        }
        let received = created.upload.receivedBytes
        const chunkSize = created.upload.chunkSize
        patchItem(key, { loadedBytes: received })

        let failures = 0
        while (received < job.file.size) {
          if (job.canceled) throw new UploadAbortedError()
          const end = Math.min(received + chunkSize, job.file.size)
          const blob = job.file.slice(received, end)
          const uploadId = job.uploadId
          try {
            const res = await putUploadChunk(
              uploadId,
              blob,
              `bytes ${received}-${end - 1}/${job.file.size}`,
              {
                onProgress: (loaded) => patchItem(key, { loadedBytes: received + loaded }),
                onXhr: (xhr) => {
                  job.xhr = xhr
                },
              },
            )
            job.xhr = null
            received = res.upload.receivedBytes
            failures = 0
            patchItem(key, { loadedBytes: received })
          } catch (err) {
            job.xhr = null
            if (err instanceof UploadAbortedError) throw err
            failures += 1
            if (failures > 4) throw err
            patchItem(key, { error: 'Connection interrupted — retrying…' })
            await sleep(600 * failures)
            if (job.canceled) throw new UploadAbortedError()
            const status = await getUploadStatus(uploadId)
            received = status.upload.receivedBytes
            patchItem(key, { loadedBytes: received, error: null })
          }
        }

        job.phase = 'processing'
        patchItem(key, { status: 'processing', loadedBytes: job.file.size, error: null })
        await completeUpload(job.uploadId)
        patchItem(key, { status: 'done', loadedBytes: job.file.size, error: null })
        invalidate()
      } catch (err) {
        if (err instanceof UploadAbortedError || job.canceled) {
          patchItem(key, { status: 'canceled', error: null })
          return
        }
        const message =
          err instanceof ApiClientError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Upload failed.'
        patchItem(key, { status: 'error', error: message })
      }
    },
    [invalidate, patchItem],
  )

  const enqueue = useCallback(
    (entries: EnqueueEntry[], parentId: string) => {
      if (entries.length === 0) return
      const newItems: UploadItem[] = []
      const newJobs: Job[] = []
      for (const entry of entries) {
        keyCounter += 1
        const key = `upload-${keyCounter}`
        const job: Job = {
          key,
          file: entry.file,
          name: entry.name,
          parentId,
          uploadId: null,
          xhr: null,
          canceled: false,
          phase: 'queued',
          replaceNodeId: entry.replaceNodeId ?? null,
        }
        jobsRef.current.set(key, job)
        newJobs.push(job)
        newItems.push({
          key,
          name: entry.name,
          sizeBytes: entry.file.size,
          loadedBytes: 0,
          status: 'queued',
          error: null,
        })
      }
      setItems((current) => [...current, ...newItems])
      for (const job of newJobs) void runJob(job)
    },
    [runJob],
  )

  const cancel = useCallback((key: string) => {
    const job = jobsRef.current.get(key)
    if (!job || job.phase === 'processing') return
    job.canceled = true
    if (job.xhr) {
      const xhr = job.xhr
      job.xhr = null
      xhr.abort()
    }
    if (job.uploadId) void cancelUpload(job.uploadId).catch(() => {})
  }, [])

  const retry = useCallback(
    (key: string) => {
      const job = jobsRef.current.get(key)
      if (!job || job.phase === 'processing' || job.phase === 'uploading') return
      job.uploadId = null
      job.xhr = null
      void runJob(job)
    },
    [runJob],
  )

  const dismiss = useCallback((key: string) => {
    const job = jobsRef.current.get(key)
    if (job && (job.phase === 'uploading' || job.phase === 'processing')) return
    jobsRef.current.delete(key)
    setItems((current) => current.filter((item) => item.key !== key))
  }, [])

  const clearFinished = useCallback(() => {
    setItems((current) =>
      current.filter((item) => {
        const active =
          item.status === 'queued' || item.status === 'uploading' || item.status === 'processing'
        if (!active) jobsRef.current.delete(item.key)
        return active
      }),
    )
  }, [])

  const value = useMemo<UploadsValue>(
    () => ({ items, enqueue, cancel, retry, dismiss, clearFinished }),
    [items, enqueue, cancel, retry, dismiss, clearFinished],
  )

  return <UploadsContext.Provider value={value}>{children}</UploadsContext.Provider>
}

export function useUploads(): UploadsValue {
  const value = useContext(UploadsContext)
  if (!value) throw new Error('useUploads must be used inside UploadProvider')
  return value
}
