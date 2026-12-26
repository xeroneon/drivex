import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { CreateApiTokenRequest } from '@drivex/contract'
import { createApiToken, fetchApiTokens, revokeApiToken } from '~/lib/api'

export const API_TOKENS_KEY = ['api-tokens'] as const

export function useApiTokens() {
  return useQuery({
    queryKey: API_TOKENS_KEY,
    queryFn: ({ signal }) => fetchApiTokens(signal),
  })
}

export function useCreateApiToken() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateApiTokenRequest) => createApiToken(body),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: API_TOKENS_KEY }),
  })
}

export function useRevokeApiToken() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => revokeApiToken(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: API_TOKENS_KEY }),
  })
}
