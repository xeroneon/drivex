import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  AddGrantRequest,
  AdminCreateUserRequest,
  AdminUpdateUserRequest,
  LinkShareRequest,
} from '@drivex/contract'
import {
  addGrant,
  adminCreateUser,
  adminResetPassword,
  adminUpdateUser,
  fetchAdminUsers,
  fetchGrants,
  fetchGroups,
  fetchSharedWithMe,
  removeGrant,
  revokeLink,
  shareLink,
} from '~/lib/api'

export function useSharedWithMe() {
  return useQuery({
    queryKey: ['shared-with-me'] as const,
    queryFn: ({ signal }) => fetchSharedWithMe(signal),
  })
}

export function useNodeGrants(nodeId: string | null) {
  return useQuery({
    queryKey: ['grants', nodeId] as const,
    queryFn: ({ signal }) => fetchGrants(nodeId as string, signal),
    enabled: nodeId !== null,
  })
}

export function useGroups() {
  return useQuery({
    queryKey: ['groups'] as const,
    queryFn: ({ signal }) => fetchGroups(signal),
  })
}

export function useAdminUsers(enabled: boolean) {
  return useQuery({
    queryKey: ['admin-users'] as const,
    queryFn: ({ signal }) => fetchAdminUsers(signal),
    enabled,
  })
}

function useInvalidateSharing() {
  const queryClient = useQueryClient()
  return (nodeId?: string) => {
    for (const key of ['grants', 'shared-with-me', 'nodes', 'search', 'starred', 'recent', 'admin-users']) {
      void queryClient.invalidateQueries({ queryKey: [key] })
    }
    if (nodeId) void queryClient.invalidateQueries({ queryKey: ['grants', nodeId] })
    void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
  }
}

export function useAddGrant(nodeId: string) {
  const invalidate = useInvalidateSharing()
  return useMutation({
    mutationFn: (body: AddGrantRequest) => addGrant(nodeId, body),
    onSuccess: () => invalidate(nodeId),
  })
}

export function useRemoveGrant(nodeId: string) {
  const invalidate = useInvalidateSharing()
  return useMutation({
    mutationFn: (grantId: string) => removeGrant(nodeId, grantId),
    onSuccess: () => invalidate(nodeId),
  })
}

export function useShareLink(nodeId: string) {
  const invalidate = useInvalidateSharing()
  return useMutation({
    mutationFn: (body: LinkShareRequest) => shareLink(nodeId, body),
    onSuccess: () => invalidate(nodeId),
  })
}

export function useRevokeLink(nodeId: string) {
  const invalidate = useInvalidateSharing()
  return useMutation({
    mutationFn: () => revokeLink(nodeId),
    onSuccess: () => invalidate(nodeId),
  })
}

export function useAdminCreateUser() {
  const invalidate = useInvalidateSharing()
  return useMutation({
    mutationFn: (body: AdminCreateUserRequest) => adminCreateUser(body),
    onSuccess: () => invalidate(),
  })
}

export function useAdminUpdateUser() {
  const invalidate = useInvalidateSharing()
  return useMutation({
    mutationFn: (vars: { id: string; patch: AdminUpdateUserRequest }) =>
      adminUpdateUser(vars.id, vars.patch),
    onSuccess: () => invalidate(),
  })
}

export function useAdminResetPassword() {
  const invalidate = useInvalidateSharing()
  return useMutation({
    mutationFn: (vars: { id: string; password: string; revokeSessions?: boolean }) =>
      adminResetPassword(vars.id, {
        password: vars.password,
        ...(vars.revokeSessions !== undefined ? { revokeSessions: vars.revokeSessions } : {}),
      }),
    onSuccess: () => invalidate(),
  })
}
