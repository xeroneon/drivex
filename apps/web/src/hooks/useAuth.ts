import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { MeData } from '@drivex/contract'
import { apiLogout, fetchMe } from '~/lib/api'

export const AUTH_QUERY_KEY = ['auth', 'me'] as const

/** Signed-in user + drives, or `null` when the session is missing/expired. */
export function useMe() {
  return useQuery({
    queryKey: AUTH_QUERY_KEY,
    queryFn: ({ signal }) => fetchMe(signal),
    retry: false,
    staleTime: 30_000,
  })
}

export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => apiLogout(),
    onSuccess: () => {
      queryClient.setQueryData(AUTH_QUERY_KEY, null)
    },
  })
}

export type { MeData }
