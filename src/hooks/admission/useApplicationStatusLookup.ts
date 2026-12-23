import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  DEFAULT_APPLICATION_STATUS_PAGE_SIZE,
  getApplicationStatusLookup,
  MIN_APPLICATION_STATUS_SEARCH_LENGTH,
  type ApplicationLookupStatus,
  type ApplicationStatusLookupItem,
} from '@/lib/api/admission/applicationStatusLookup'

/**
 * Queries application status lookup once searchTerm has at least 3 trimmed characters.
 * Never fires on initial mount or when cleared below the minimum character threshold.
 */
export function useApplicationStatusLookup(
  searchTerm: string,
  pageNumber = 1,
  pageSize = DEFAULT_APPLICATION_STATUS_PAGE_SIZE,
) {
  const trimmed = searchTerm.trim()
  const canSearch = trimmed.length >= MIN_APPLICATION_STATUS_SEARCH_LENGTH

  return useQuery({
    queryKey: ['admission', 'application-status-lookup', trimmed, pageNumber, pageSize],
    queryFn: () => getApplicationStatusLookup({ searchTerm: trimmed, pageNumber, pageSize }),
    enabled: canSearch,
    placeholderData: canSearch ? keepPreviousData : undefined,
  })
}

export type { ApplicationLookupStatus, ApplicationStatusLookupItem }
