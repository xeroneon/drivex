import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { CopyNodeRequest, SortField, SortOrder, UpdateNodeRequest } from '@drivex/contract'
import {
  copyNode,
  createFolder,
  deleteNodeForever,
  emptyTrash,
  fetchActivity,
  fetchChildren,
  fetchRecent,
  fetchStarred,
  fetchStorageOverview,
  fetchTrash,
  fetchVersions,
  restoreNode,
  restoreVersion,
  searchNodes,
  setNodeStar,
  trashNode,
  updateNode,
} from '~/lib/api'

export function useChildren(nodeId: string, sort: SortField, order: SortOrder) {
  return useQuery({
    queryKey: ['nodes', nodeId, sort, order] as const,
    queryFn: ({ signal }) => fetchChildren(nodeId, { sort, order }, signal),
  })
}

export function useTrash() {
  return useQuery({
    queryKey: ['trash'] as const,
    queryFn: ({ signal }) => fetchTrash(signal),
  })
}

export function useStarred() {
  return useQuery({
    queryKey: ['starred'] as const,
    queryFn: ({ signal }) => fetchStarred(signal),
  })
}

export function useRecent() {
  return useQuery({
    queryKey: ['recent'] as const,
    queryFn: ({ signal }) => fetchRecent(signal),
  })
}

export function useSearch(query: string) {
  return useQuery({
    queryKey: ['search', query] as const,
    queryFn: ({ signal }) => searchNodes(query, signal),
    enabled: query.trim().length > 0,
    placeholderData: (previous) => previous,
  })
}

export function useStorageOverview(enabled = true) {
  return useQuery({
    queryKey: ['storage'] as const,
    queryFn: ({ signal }) => fetchStorageOverview(signal),
    enabled,
  })
}

export function useVersions(nodeId: string | null) {
  return useQuery({
    queryKey: ['versions', nodeId] as const,
    queryFn: ({ signal }) => fetchVersions(nodeId as string, signal),
    enabled: nodeId !== null,
  })
}

export function useActivity(nodeId: string | null) {
  return useQuery({
    queryKey: ['activity', nodeId] as const,
    queryFn: ({ signal }) => fetchActivity(nodeId as string, signal),
    enabled: nodeId !== null,
  })
}

/** Invalidate every file listing, discovery view, the trash view and the storage meter. */
export function useInvalidateFiles() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['nodes'] })
    void queryClient.invalidateQueries({ queryKey: ['trash'] })
    void queryClient.invalidateQueries({ queryKey: ['starred'] })
    void queryClient.invalidateQueries({ queryKey: ['recent'] })
    void queryClient.invalidateQueries({ queryKey: ['search'] })
    void queryClient.invalidateQueries({ queryKey: ['storage'] })
    void queryClient.invalidateQueries({ queryKey: ['versions'] })
    void queryClient.invalidateQueries({ queryKey: ['activity'] })
    void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
  }
}

export function useCreateFolder() {
  const invalidate = useInvalidateFiles()
  return useMutation({
    mutationFn: (vars: { parentId: string; name: string }) => createFolder(vars.parentId, vars.name),
    onSuccess: invalidate,
  })
}

export function useUpdateNode() {
  const invalidate = useInvalidateFiles()
  return useMutation({
    mutationFn: (vars: { id: string; patch: UpdateNodeRequest }) => updateNode(vars.id, vars.patch),
    onSuccess: invalidate,
  })
}

export function useTrashNode() {
  const invalidate = useInvalidateFiles()
  return useMutation({
    mutationFn: (id: string) => trashNode(id),
    onSuccess: invalidate,
  })
}

export function useRestoreNode() {
  const invalidate = useInvalidateFiles()
  return useMutation({
    mutationFn: (id: string) => restoreNode(id),
    onSuccess: invalidate,
  })
}

export function useStarNode() {
  const invalidate = useInvalidateFiles()
  return useMutation({
    mutationFn: (vars: { id: string; starred: boolean }) => setNodeStar(vars.id, vars.starred),
    onSuccess: invalidate,
  })
}

export function useCopyNode() {
  const invalidate = useInvalidateFiles()
  return useMutation({
    mutationFn: (vars: { id: string; body?: CopyNodeRequest }) => copyNode(vars.id, vars.body),
    onSuccess: invalidate,
  })
}

export function useDeleteForever() {
  const invalidate = useInvalidateFiles()
  return useMutation({
    mutationFn: (id: string) => deleteNodeForever(id),
    onSuccess: invalidate,
  })
}

export function useEmptyTrash() {
  const invalidate = useInvalidateFiles()
  return useMutation({
    mutationFn: () => emptyTrash(),
    onSuccess: invalidate,
  })
}

export function useRestoreVersion() {
  const invalidate = useInvalidateFiles()
  return useMutation({
    mutationFn: (vars: { id: string; version: number }) =>
      restoreVersion(vars.id, vars.version),
    onSuccess: invalidate,
  })
}
