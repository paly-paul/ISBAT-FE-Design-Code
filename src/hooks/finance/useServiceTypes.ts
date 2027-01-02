import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AuthError } from '@/lib/api/client'
import { ServiceType, ServiceTypeInput, createServiceType, deleteServiceType, updateServiceType } from '@/lib/api/finance/serviceType'

export const SERVICE_TYPES_KEY = ['service-types']

// 404: someone else deleted it, so the list on screen is out of date
// (service-types-page.md asks for a reload).
export function isServiceTypeGone(error: Error): boolean {
  return error instanceof AuthError && error.code === 'not_found'
}

export function useCreateServiceType() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ServiceTypeInput) => createServiceType(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: SERVICE_TYPES_KEY }),
  })
}

export function useUpdateServiceType() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ guid, input }: { guid: string; input: ServiceTypeInput }) => updateServiceType(guid, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: SERVICE_TYPES_KEY }),
    onError: (error: Error) => { if (isServiceTypeGone(error)) queryClient.invalidateQueries({ queryKey: SERVICE_TYPES_KEY }) },
  })
}

export function useDeleteServiceType() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (guid: string) => deleteServiceType(guid),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: SERVICE_TYPES_KEY }),
    onError: (error: Error) => { if (isServiceTypeGone(error)) queryClient.invalidateQueries({ queryKey: SERVICE_TYPES_KEY }) },
  })
}

export type { ServiceType, ServiceTypeInput }
