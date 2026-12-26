import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  AddDriveMemberRequest,
  CreateVolumeRequest,
  DriveMemberRole,
  DriveSummary,
  UpdateDriveMemberRequest,
} from '@drivex/contract'
import {
  addDriveMember,
  createSharedDrive,
  createVolume,
  deleteSharedDrive,
  deleteVolume,
  emptyDriveTrash,
  fetchAdminVolumes,
  fetchDriveMembers,
  fetchDriveTrash,
  fetchDrives,
  removeDriveMember,
  renameDrive,
  scanVolume,
  updateDriveMember,
} from '~/lib/api'

function useInvalidateM7() {
  const queryClient = useQueryClient()
  return (driveId?: string) => {
    for (const key of ['drives', 'admin-volumes', 'nodes', 'trash', 'drive-trash', 'shared-with-me', 'search', 'recent', 'starred']) {
      void queryClient.invalidateQueries({ queryKey: [key] })
    }
    if (driveId) {
      void queryClient.invalidateQueries({ queryKey: ['drive-members', driveId] })
      void queryClient.invalidateQueries({ queryKey: ['drive-trash', driveId] })
    }
    void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
  }
}

export function useAdminVolumes(enabled: boolean) {
  return useQuery({
    queryKey: ['admin-volumes'] as const,
    queryFn: ({ signal }) => fetchAdminVolumes(signal),
    enabled,
  })
}

export function useCreateVolume() {
  const invalidate = useInvalidateM7()
  return useMutation({
    mutationFn: (body: CreateVolumeRequest) => createVolume(body),
    onSuccess: () => invalidate(),
  })
}

export function useScanVolume() {
  const invalidate = useInvalidateM7()
  return useMutation({
    mutationFn: (id: string) => scanVolume(id),
    onSuccess: () => invalidate(),
  })
}

export function useDeleteVolume() {
  const invalidate = useInvalidateM7()
  return useMutation({
    mutationFn: (id: string) => deleteVolume(id),
    onSuccess: () => invalidate(),
  })
}

export function useDrives() {
  return useQuery({
    queryKey: ['drives'] as const,
    queryFn: ({ signal }) => fetchDrives(signal),
  })
}

export function useCreateSharedDrive() {
  const invalidate = useInvalidateM7()
  return useMutation({
    mutationFn: (name: string) => createSharedDrive(name),
    onSuccess: (res) => invalidate(res.drive.id),
  })
}

export function useRenameDrive() {
  const invalidate = useInvalidateM7()
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => renameDrive(id, name),
    onSuccess: (_res, vars) => invalidate(vars.id),
  })
}

export function useDeleteSharedDrive() {
  const invalidate = useInvalidateM7()
  return useMutation({
    mutationFn: (id: string) => deleteSharedDrive(id),
    onSuccess: (_res, id) => invalidate(id),
  })
}

export function useDriveMembers(driveId: string | null, enabled = true) {
  return useQuery({
    queryKey: ['drive-members', driveId] as const,
    queryFn: ({ signal }) => fetchDriveMembers(driveId as string, signal),
    enabled: enabled && driveId !== null,
  })
}

export function useAddDriveMember(driveId: string) {
  const invalidate = useInvalidateM7()
  return useMutation({
    mutationFn: (body: AddDriveMemberRequest) => addDriveMember(driveId, body),
    onSuccess: () => invalidate(driveId),
  })
}

export function useUpdateDriveMember(driveId: string) {
  const invalidate = useInvalidateM7()
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: DriveMemberRole }) =>
      updateDriveMember(driveId, userId, { role }),
    onSuccess: () => invalidate(driveId),
  })
}

export function useRemoveDriveMember(driveId: string) {
  const invalidate = useInvalidateM7()
  return useMutation({
    mutationFn: (userId: string) => removeDriveMember(driveId, userId),
    onSuccess: () => invalidate(driveId),
  })
}

export function useDriveTrash(driveId: string | null, enabled = true) {
  return useQuery({
    queryKey: ['drive-trash', driveId] as const,
    queryFn: ({ signal }) => fetchDriveTrash(driveId as string, signal),
    enabled: enabled && driveId !== null,
  })
}

export function useEmptyDriveTrash(driveId: string) {
  const invalidate = useInvalidateM7()
  return useMutation({
    mutationFn: () => emptyDriveTrash(driveId),
    onSuccess: () => invalidate(driveId),
  })
}

export type { DriveSummary, UpdateDriveMemberRequest }
