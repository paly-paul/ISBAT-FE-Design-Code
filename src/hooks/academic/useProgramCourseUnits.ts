import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { POPUP_RECORD } from '@/hooks/useRecordPopups'
import {
  addProgramCourseUnitsBulk,
  getProgramCourseUnits,
  getProgramCourseUnitsDropdown,
  updateProgramCourseUnits,
  ProgramCourseUnitBulkInput,
  ProgramCourseUnitBulkItem,
  ProgramCourseUnitBulkResult,
  ProgramCourseUnitDto,
  ProgramCourseUnitDropdownItem,
  ProgramCourseUnitsUpdateInput,
} from '@/lib/api/academic/programCourseUnits'

const PROGRAM_COURSE_UNITS_KEY = ['programCourseUnits']

// Scoped to one program — only enabled once it's known (Edit mode). Drives
// ProgrammeModal Step 2's real semester list instead of a hardcoded count.
export function useProgramCourseUnits(programGuid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...PROGRAM_COURSE_UNITS_KEY, programGuid],
    queryFn: () => getProgramCourseUnits(programGuid as string),
    meta: POPUP_RECORD,
    enabled: enabled && !!programGuid,
  })
}

// Open dropdown for any signed-in user — returns course units assigned to a program
export function useProgramCourseUnitsDropdown(programGuid: string | null, enabled = true) {
  return useQuery({
    queryKey: [...PROGRAM_COURSE_UNITS_KEY, 'dropdown', programGuid],
    queryFn: () => getProgramCourseUnitsDropdown(programGuid as string),
    enabled: enabled && !!programGuid,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// Step 2 of ProgrammeModal's Add-mode wizard — see
// post-program-course-units.md. Invalidates this program's own
// useProgramCourseUnits query (harmless no-op in Add mode, where nothing has
// queried it yet) rather than the whole list, since the endpoint is scoped
// to a single program.
export function useAddProgramCourseUnitsBulk() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ProgramCourseUnitBulkInput) => addProgramCourseUnitsBulk(input),
    onSuccess: (_data, { programGuid }) => queryClient.invalidateQueries({ queryKey: [...PROGRAM_COURSE_UNITS_KEY, programGuid] }),
  })
}

// Step 2 of ProgrammeModal's Edit-mode — PUT /api/v1/academic/program-course-units/{programGuid}
export function useUpdateProgramCourseUnits() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ programGuid, input }: { programGuid: string; input: ProgramCourseUnitsUpdateInput }) =>
      updateProgramCourseUnits(programGuid, input),
    onSuccess: (_data, { programGuid }) => {
      queryClient.invalidateQueries({ queryKey: [...PROGRAM_COURSE_UNITS_KEY, programGuid] })
      queryClient.invalidateQueries({ queryKey: ['programMasters'] })
    },
  })
}

export type { ProgramCourseUnitDto, ProgramCourseUnitDropdownItem, ProgramCourseUnitBulkInput, ProgramCourseUnitBulkItem, ProgramCourseUnitBulkResult, ProgramCourseUnitsUpdateInput }
