import { useMutation, useQuery, useQueries, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { createRepetitionTag, deleteRepetitionTag, getRepetitionTagById, getRepetitionTagDropdown, getRepetitionTags, getRepetitionTagsPaged, RepetitionTag, RepetitionTagInput, updateRepetitionTag } from '@/lib/api/academic/repetitionTag'

const REPETITION_TAGS_KEY = ['repetitionTags']

// enabled defaults to true so every existing call site keeps eagerly
// fetching exactly as before — only a caller that shouldn't hit the network
// until it's actually open (e.g. a modal) needs to pass enabled={isOpen}.
export function useRepetitionTags(enabled = true) {
  return useQuery({
    queryKey: REPETITION_TAGS_KEY,
    queryFn: () => getRepetitionTags(),
    // Never treat the cached list as stale on its own — only refetch when a
    // mutation (create/update/delete) explicitly invalidates this key, once
    // those are wired up.
    staleTime: Infinity,
    gcTime: Infinity,
    enabled,
  })
}

// Picker list (GET /course-unit-repetitions/dropdown) — loaded once, cached,
// and filtered in the browser by SearchSelect. Under REPETITION_TAGS_KEY so
// the master page's mutations refresh it.
export function useRepetitionTagDropdown(enabled = true) {
  return useQuery({
    queryKey: [...REPETITION_TAGS_KEY, 'dropdown'],
    queryFn: () => getRepetitionTagDropdown(),
    staleTime: Infinity,
    gcTime: Infinity,
    enabled,
  })
}

export function useCreateRepetitionTag() {
  return useMutation({
    mutationFn: (input: RepetitionTagInput) => createRepetitionTag(input),
  })
}

// Server-side search for Repetition Tag's search box — hits the same list
// endpoint with the backend's own ?search= param instead of filtering the
// already-fetched full list client-side. Kept as its own hook/query key so
// useRepetitionTags() above still stays the plain unfiltered, cached list —
// only enabled while the search box actually has a query in it, at which
// point the page falls back to that shared unfiltered list instead of
// issuing a redundant identical request. The lib layer re-filters
// client-side against whatever comes back too, so results stay correct even
// if the backend doesn't actually recognize ?search=.
export function useRepetitionTagSearch(search: string) {
  const q = search.trim()
  return useQuery({
    queryKey: [...REPETITION_TAGS_KEY, 'search', q],
    queryFn: () => getRepetitionTags(q),
    enabled: q.length > 0,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// Real server-side pagination (2026-09-09) for Repetition Tag's own table —
// see getRepetitionTagsPaged's own comment. keepPreviousData avoids the
// table flashing to a loading state on every page/search change; the old
// page's rows stay on screen (isFetching still flips true) until the new
// page resolves, same UX enquiry-list's own useEnquiries gets from
// react-query's default placeholderData behavior on a stable queryKey shape.
export function useRepetitionTagsPaged(page: number, pageSize: number, search: string, programLevelGuid = '', enabled = true) {
  return useQuery({
    queryKey: [...REPETITION_TAGS_KEY, 'paged', page, pageSize, search, programLevelGuid],
    queryFn: () => getRepetitionTagsPaged(page, pageSize, search, programLevelGuid),
    placeholderData: keepPreviousData,
    enabled,
  })
}

// Several Programme Levels picked: the endpoint takes one programLevelGuid,
// so fetch each level's tags (one request each), merge and page here. A tag
// belongs to exactly one level, so the lists never overlap. Sorted by
// description, then code, to match the unfiltered list.
const ALL_FOR_LEVEL = 1000

export function useRepetitionTagsForLevels(levelGuids: string[], page: number, pageSize: number, search: string, enabled: boolean) {
  const results = useQueries({
    queries: levelGuids.map(guid => ({
      queryKey: [...REPETITION_TAGS_KEY, 'paged', 1, ALL_FOR_LEVEL, search, guid],
      queryFn: () => getRepetitionTagsPaged(1, ALL_FOR_LEVEL, search, guid),
      enabled,
    })),
  })
  const ready = enabled && results.length > 0 && results.every(r => r.data)
  const all = ready
    ? results.flatMap(r => r.data!.items).sort((a, b) =>
        (a.tagName ?? '').localeCompare(b.tagName ?? '', undefined, { sensitivity: 'base' }) || a.tagCode.localeCompare(b.tagCode))
    : []
  const isError = results.some(r => r.isError)
  return {
    items: all.slice((page - 1) * pageSize, page * pageSize),
    totalCount: results.reduce((sum, r) => sum + (r.data?.totalCount ?? 0), 0),
    isLoading: !isError && !ready,
    isFetching: results.some(r => r.isFetching),
  }
}


// Fetches a single repetition tag for the Edit modal. Only enabled while
// the modal is actually open with a guid, so it doesn't fire on every
// render of the repetition tag table.
export function useRepetitionTag(guid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...REPETITION_TAGS_KEY, guid],
    queryFn: () => getRepetitionTagById(guid as string),
    enabled: enabled && !!guid,
  })
}

export function useUpdateRepetitionTag() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ guid, input }: { guid: string; input: RepetitionTagInput }) => updateRepetitionTag(guid, input),
    onSuccess: (_data, { guid }) => {
      queryClient.invalidateQueries({ queryKey: REPETITION_TAGS_KEY })
      queryClient.invalidateQueries({ queryKey: [...REPETITION_TAGS_KEY, guid] })
    },
  })
}

export function useDeleteRepetitionTag() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (guid: string) => deleteRepetitionTag(guid),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: REPETITION_TAGS_KEY }),
  })
}

export type { RepetitionTag, RepetitionTagInput }
