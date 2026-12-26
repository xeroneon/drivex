import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { SortField, SortOrder, UpdateNodeRequest } from '@drivex/contract'
import { createFolder, fetchChildren, fetchTrash, restoreNode, trashNode, updateNode } from '~/lib/api'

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

/** Invalidate every file listing, the trash view and the storage meter. */
export function useInvalidateFiles() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['nodes'] })
    void queryClient.invalidateQueries({ queryKey: ['trash'] })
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
