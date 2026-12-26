import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { CreateTemplateRequest, TemplateKind } from '@drivex/contract'
import {
  createComment,
  createTemplate,
  deleteCommentThread,
  fetchComments,
  fetchNodeDetail,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  replyComment,
  resolveCommentThread,
} from '~/lib/api'

export function useComments(nodeId: string | null) {
  return useQuery({
    queryKey: ['comments', nodeId] as const,
    queryFn: ({ signal }) => fetchComments(nodeId as string, signal),
    enabled: nodeId !== null,
  })
}

export function useNodeDetail(nodeId: string | null, enabled = true) {
  return useQuery({
    queryKey: ['node-detail', nodeId] as const,
    queryFn: ({ signal }) => fetchNodeDetail(nodeId as string, signal),
    enabled: enabled && nodeId !== null,
  })
}

export function useCreateComment(nodeId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: string) => createComment(nodeId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['comments', nodeId] })
      void qc.invalidateQueries({ queryKey: ['activity', nodeId] })
    },
  })
}

export function useReplyComment(nodeId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ threadId, body }: { threadId: string; body: string }) => replyComment(threadId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['comments', nodeId] })
      void qc.invalidateQueries({ queryKey: ['activity', nodeId] })
    },
  })
}

export function useResolveThread(nodeId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ threadId, resolved }: { threadId: string; resolved: boolean }) =>
      resolveCommentThread(threadId, resolved),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['comments', nodeId] })
      void qc.invalidateQueries({ queryKey: ['activity', nodeId] })
    },
  })
}

export function useDeleteThread(nodeId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (threadId: string) => deleteCommentThread(threadId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['comments', nodeId] })
      void qc.invalidateQueries({ queryKey: ['activity', nodeId] })
    },
  })
}

export function useCreateTemplate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateTemplateRequest) => createTemplate(body),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['nodes', res.node.parentId] })
    },
  })
}

export function templateKindFor(kind: TemplateKind): { title: string; ext: string } {
  if (kind === 'doc') return { title: 'Untitled document', ext: 'docx' }
  if (kind === 'sheet') return { title: 'Untitled spreadsheet', ext: 'xlsx' }
  return { title: 'Untitled presentation', ext: 'pptx' }
}

export function useNotifications() {
  return useQuery({
    queryKey: ['notifications'] as const,
    queryFn: ({ signal }) => fetchNotifications(signal),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  })
}

export function useMarkNotificationRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
}
