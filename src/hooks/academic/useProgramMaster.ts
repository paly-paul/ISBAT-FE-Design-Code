import { useMutation, useQuery, useQueryClient, useInfiniteQuery, keepPreviousData } from '@tanstack/react-query'
import { POPUP_RECORD } from '@/hooks/useRecordPopups'
import {
  createProgramMaster,
  createProgramMasterStep1,
  deleteProgramMasterComplete,
  getProgramMasterByGuid,
  getProgramMasterFullDetails,
  getProgramMasters,
  getProgramMastersPage,
  getProgramDropdown,
  getApprovedProgramsByCampus,
  getProgramsByGuids,
  getProgramMastersByCampus,
  getProgramMastersByCampusPaged,
  updateProgramMasterComplete,
  updateProgramMasterStep1,
  ProgramMaster,
  ProgramMasterInput,
  ProgramMasterCreateInput,
  ProgramMasterCreated,
  ProgramMasterSemester,
  ProgramUnitInput,
  FeeStructureInput,
  FeeLineInput,
  ProgramMasterFullDetails,
  ProgramMasterUpdateInput,
  ProgramMasterUpdateStep1Input,
  ProgramUnitDetail,
  FeeLineDetail,
  FeeStructureDetail,
  ProgramUnitUpdateInput,
  FeeLineUpdateInput,
  FeeStructureUpdateInput,
  ProgramMasterListFilters,
} from '@/lib/api/academic/programMaster'
import { getNextPageParam } from '@/lib/pagination'

// Exported so other mutations that affect the Programme Master list from
// elsewhere — e.g. useUpdateProgramApproval, which approves/rejects a
// programme on a completely separate page — can invalidate this same query
// instead of leaving it stale until the next hard reload.
export const PROGRAM_MASTERS_KEY = ['programMasters']

// The Programme Approval queue's list. Declared here rather than in
// useProgramApproval.ts, which already imports from this file, because
// deleting a programme has to refresh that queue too.
export const PROGRAM_APPROVALS_KEY = ['programApprovals']

// Single-programme fetch, for when a real programGuid (e.g. prefilled from
// another record, like Application Filing's locked Programme field) isn't
// found in useProgramMasters()' own list — CONFIRMED live: a real
// application-payments row's programGuid ("Aaron Tendo Magala",
// f44b4f73-213b-43c7-9136-700940a9208f) resolved a real Fee Structure
// (filtered client-side by that same programGuid) but had no matching entry
// in useProgramMasters(), so the Programme dropdown rendered as unselected
// — this fills that gap by fetching the one missing record directly instead
// of guessing why the list omitted it (pagination cap, filtering, etc. —
// unconfirmed).
export function useProgramMasterByGuid(programGuid: string, enabled: boolean) {
  return useQuery({
    queryKey: [...PROGRAM_MASTERS_KEY, 'by-guid', programGuid],
    queryFn: () => getProgramMasterByGuid(programGuid),
    enabled: enabled && !!programGuid,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// Code and name for a set of programmes in one request, for labelling a page
// of rows that carry only programGuid (e.g. the Fee Structure table).
export function useProgramsByGuids(guids: string[]) {
  const unique = Array.from(new Set(guids.filter(Boolean))).sort()
  const { data } = useQuery({
    queryKey: [...PROGRAM_MASTERS_KEY, 'names-by-guids', unique],
    queryFn: () => getProgramsByGuids(unique),
    enabled: unique.length > 0,
    staleTime: Infinity,
    gcTime: Infinity,
  })
  return new Map((data ?? []).map(p => [p.programGuid, p]))
}

export function useProgramMasters(enabled = true) {
  return useQuery({
    queryKey: PROGRAM_MASTERS_KEY,
    queryFn: () => getProgramMasters(),
    enabled,
    // Never treat the cached list as stale on its own — only refetch when a
    // mutation (create) explicitly invalidates this key below, instead of on
    // every remount/window focus.
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// Server-side search for Programme Master's search box — hits the same list
// endpoint with the backend's own ?search= param instead of filtering the
// already-fetched full list client-side. Kept as its own hook/query key so
// useProgramMasters() above still stays the plain unfiltered, cached list —
// only enabled while the search box actually has a query in it, at which
// point the page falls back to that shared unfiltered list instead of
// issuing a redundant identical request.
export function useProgramMasterSearch(search: string) {
  const q = search.trim()
  return useQuery({
    queryKey: [...PROGRAM_MASTERS_KEY, 'search', q],
    queryFn: () => getProgramMasters(q),
    enabled: q.length > 0,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// Real server-side pagination (2026-09-10) for Programme Master's own
// table — replaces the useProgramMasters()/useProgramMasterSearch() pair
// (a full 1000-row fetch + a separate page-1-only search query) with one
// hook, same consolidation useBatches/useLecturerSkills already went
// through. Reuses getProgramMastersPage, confirmed to genuinely support
// page/pageSize/search together (built for ProgramSearchPicker's own
// infinite scroll). useProgramMasters() above stays untouched — programme-
// master's own name-resolution consumers elsewhere (ProgrammeModal,
// ViewProgrammeModal, course-allocation, etc.) still need the full list.
export function useProgramMastersPaged(page: number, pageSize: number, search: string, filters: ProgramMasterListFilters = {}) {
  return useQuery({
    queryKey: [...PROGRAM_MASTERS_KEY, 'paged', page, pageSize, search, filters.programLevelGuid ?? '', filters.programGroupGuid ?? '', filters.facultyGuid ?? '', filters.pgmStatus ?? ''],
    queryFn: () => getProgramMastersPage(page, pageSize, search, filters),
    placeholderData: keepPreviousData,
  })
}

// Search-as-you-type/scroll picker (2026-09-09), backing ProgramSearchPicker
// — same useInfiniteQuery + fetch-next-on-scroll pattern
// useSearchCourseUnitsInfinite (useCourseUnits.ts) uses. Replaces the
// Course Units page's own "All Programmes" filter, which used a plain
// SearchSelect over useProgramMasters()' capped 1000-row snapshot. Confirmed
// the endpoint genuinely supports page/pageSize/search together, unlike
// getProgramMasters()'s own hardcoded pageSize=1000 — see getProgramMastersPage.
export function useSearchProgramMastersInfinite(search: string, pageSize: number, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...PROGRAM_MASTERS_KEY, 'search-infinite', search, pageSize],
    queryFn: ({ pageParam }) => getProgramMastersPage(pageParam, pageSize, search),
    initialPageParam: 1,
    getNextPageParam,
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// Per Application_Payment_Change_Requests_Final_Updated.md #7 — backs the
// Application Payment page's Interested Programme dropdown, scoped to
// whichever Campus is currently selected. Only enabled once a campus is
// picked, same convention as other cascading dropdowns in this app.
export function useProgramMastersByCampus(campusGuid: string, enabled: boolean) {
  return useQuery({
    queryKey: [...PROGRAM_MASTERS_KEY, 'byCampus', campusGuid],
    queryFn: () => getProgramMastersByCampus(campusGuid),
    enabled: enabled && !!campusGuid,
  })
}

// Approved programmes of one campus (GET /dropdown?campusGuid=). Unpaged, so
// a plain query; the key includes campus + search, so changing the campus
// reloads the list. Disabled until a campus is picked.
export function useApprovedProgramsByCampus(campusGuid: string, search: string, enabled: boolean) {
  return useQuery({
    queryKey: [...PROGRAM_MASTERS_KEY, 'dropdown-approved', campusGuid, search],
    queryFn: () => getApprovedProgramsByCampus(campusGuid, search),
    enabled: enabled && !!campusGuid,
    placeholderData: keepPreviousData,
  })
}

export function useSearchProgramMastersByCampusInfinite(campusGuid: string, search: string, pageSize: number, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...PROGRAM_MASTERS_KEY, 'byCampusInfinite', campusGuid, search, pageSize],
    queryFn: ({ pageParam }) => getProgramMastersByCampusPaged(campusGuid, pageParam, pageSize, search),
    initialPageParam: 1,
    getNextPageParam,
    enabled: enabled && !!campusGuid,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// Full program master by GUID (single record query)
export function useProgramMaster(programGuid?: string, enabled = true) {
  return useQuery({
    queryKey: [...PROGRAM_MASTERS_KEY, 'detail', programGuid ?? ''],
    queryFn: () => (programGuid ? getProgramMasterByGuid(programGuid) : Promise.reject(new Error('No guid'))),
    enabled: enabled && !!programGuid,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// Program dropdown query — hits /api/v1/academic/program-master/dropdown.
// campusGuid keeps only that campus's programmes, for a Programme filter that
// follows a Campus filter. Unlike useApprovedProgramsByCampus, it never shows
// the previous campus's list while the new one loads.
export function useProgramDropdown(facultyGuid?: string, enabled = true, campusGuid = '') {
  return useQuery({
    queryKey: [...PROGRAM_MASTERS_KEY, 'dropdown', facultyGuid ?? '', campusGuid],
    queryFn: () => campusGuid ? getApprovedProgramsByCampus(campusGuid) : getProgramDropdown(facultyGuid),
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

export function useCreateProgramMaster() {
  return useMutation({
    mutationFn: (input: ProgramMasterInput) => createProgramMaster(input),
  })
}

// Step 1 of ProgrammeModal's Add-mode wizard — see post-program-master.md.
// Deliberately a separate mutation from useCreateProgramMaster above, not a
// variant of it: that one calls the combined save-complete endpoint in a
// single shot; this one creates only the bare programme record so Steps
// 2/3 can follow with their own calls using the semesterGuids it returns.
export function useCreateProgramMasterStep1() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ProgramMasterCreateInput) => createProgramMasterStep1(input),
    // A new programme waits on the Programme Approval page.
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: PROGRAM_APPROVALS_KEY }) },
  })
}

// Fetches the full course-unit/fee-structure breakdown for the Edit modal.
// Only enabled while the modal is actually open in edit mode with a guid,
// same fetch-by-guid convention as the other real Edit modals in this app.
export function useProgramMasterFullDetails(programGuid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...PROGRAM_MASTERS_KEY, 'fullDetails', programGuid],
    queryFn: () => getProgramMasterFullDetails(programGuid as string),
    meta: POPUP_RECORD,
    enabled: enabled && !!programGuid,
  })
}

export function useUpdateProgramMasterComplete() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ programGuid, input }: { programGuid: string; input: ProgramMasterUpdateInput }) => updateProgramMasterComplete(programGuid, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PROGRAM_MASTERS_KEY }),
  })
}

export function useUpdateProgramMasterStep1() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ programGuid, input }: { programGuid: string; input: ProgramMasterUpdateStep1Input }) =>
      updateProgramMasterStep1(programGuid, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PROGRAM_MASTERS_KEY }),
  })
}

export function useDeleteProgramMasterComplete() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (programGuid: string) => deleteProgramMasterComplete(programGuid),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PROGRAM_MASTERS_KEY })
      queryClient.invalidateQueries({ queryKey: PROGRAM_APPROVALS_KEY })
    },
  })
}

export type {
  ProgramMaster,
  ProgramMasterInput,
  ProgramMasterCreateInput,
  ProgramMasterCreated,
  ProgramMasterSemester,
  ProgramUnitInput,
  FeeStructureInput,
  FeeLineInput,
  ProgramMasterFullDetails,
  ProgramMasterUpdateInput,
  ProgramMasterUpdateStep1Input,
  ProgramUnitDetail,
  FeeLineDetail,
  FeeStructureDetail,
  ProgramUnitUpdateInput,
  FeeLineUpdateInput,
  FeeStructureUpdateInput,
}

