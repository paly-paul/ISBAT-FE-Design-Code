import { useMutation, useQuery, useQueryClient, useInfiniteQuery, useQueries } from '@tanstack/react-query'
import { Faculty, FacultyInput, createFaculty, deleteFaculty, getFacultiesPaged, getFacultyById, getFacultyDropdown, getMySchoolsDropdown, updateFaculty } from '@/lib/api/academic/faculty'
import { getNextPageParam } from '@/lib/pagination'

export const FACULTIES_KEY = ['faculties']

// Faculties scoped to a campus (or all, when campusGuid is empty) — the
// lightweight dropdown endpoint, used by cascading filter panels.
// includeDetails adds each faculty's campus (Programme Master's form) —
// cached separately from the plain list.
export function useFacultyDropdown(campusGuid: string | null, enabled = true, includeDetails = false) {
  return useQuery({
    queryKey: [...FACULTIES_KEY, 'dropdown', campusGuid ?? '', includeDetails ? 'details' : 'plain'],
    queryFn: () => getFacultyDropdown(campusGuid ?? undefined, includeDetails),
    staleTime: Infinity,
    gcTime: Infinity,
    enabled })
}

// Schools the signed-in user is dean of; empty for everyone else.
export function useMySchoolsDropdown() {
  return useQuery({
    queryKey: [...FACULTIES_KEY, 'dropdown', 'my-schools'],
    queryFn: getMySchoolsDropdown,
  })
}

// Search-as-you-type/scroll picker (2026-09-10), backing FacultySearchPicker
// — same useInfiniteQuery + fetch-next-on-scroll pattern
// useSearchProgramMastersInfinite/useSearchIntakesInfinite use. Replaces
// ProgrammeModal/ViewProgrammeModal's own Faculty dropdown, which used to
// read off useFaculties(isOpen)'s capped 1000-row snapshot. Confirmed live
// that GET /api/v1/academic/faculties genuinely supports page/pageSize/search
// together — see getFacultiesPaged.
export function useSearchFacultiesInfinite(search: string, pageSize: number, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...FACULTIES_KEY, 'search-infinite', search, pageSize],
    queryFn: ({ pageParam }) => getFacultiesPaged(pageParam, pageSize, search),
    initialPageParam: 1,
    getNextPageParam,
    enabled,
    staleTime: Infinity,
    gcTime: Infinity })
}

// Batched-by-guid lookup — same convention as useCourseUnitsByGuids/
// useIntakesByGuids, used to resolve the display label ("code — name") for a
// bounded set of specific facultyGuids (e.g. the one currently selected in a
// modal) without holding the whole faculty list in memory.
export function useFacultiesByGuids(guids: string[]) {
  const unique = Array.from(new Set(guids.filter(Boolean)))
  const results = useQueries({
    queries: unique.map(guid => ({
      queryKey: [...FACULTIES_KEY, guid],
      queryFn: () => getFacultyById(guid),
      staleTime: Infinity,
      gcTime: Infinity })) })
  const byGuid = new Map<string, Faculty>()
  results.forEach((r, i) => { if (r.data) byGuid.set(unique[i], r.data) })
  return byGuid
}

export function useCreateFaculty() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: FacultyInput) => createFaculty(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: FACULTIES_KEY }) })
}

export function useUpdateFaculty() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: FacultyInput }) => updateFaculty(id, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: FACULTIES_KEY }) })
}

export function useDeleteFaculty() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteFaculty(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: FACULTIES_KEY }) })
}

export type { Faculty, FacultyInput }
