import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { UpdateServerSettingsRequest } from '@drivex/contract'
import { adminUpdateSettings, fetchAdminSettings } from '~/lib/api'

export function useAdminSettings(enabled: boolean) {
  return useQuery({
    queryKey: ['admin-settings'] as const,
    queryFn: ({ signal }) => fetchAdminSettings(signal),
    enabled,
  })
}

export function useUpdateAdminSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (patch: UpdateServerSettingsRequest) => adminUpdateSettings(patch),
    onSuccess: () => {
      for (const key of ['admin-settings', 'admin-audit', 'admin-users']) {
        void queryClient.invalidateQueries({ queryKey: [key] })
      }
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
    },
  })
}
