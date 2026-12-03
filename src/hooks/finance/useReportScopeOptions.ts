import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getCampusDropdown } from '@/lib/api/academic/campus'
import { getApprovedProgramsByCampus, getProgramMastersByCampus } from '@/lib/api/academic/programMaster'
import { getSemestersForProgram } from '@/lib/api/academic/semester'
import { getBatchDropdownForSemesters } from '@/lib/api/academic/batch'
import { getSponsorCategoriesDropdown } from '@/lib/api/student/sponsor'

// Limits on the Semesters and Batches filters of the Transaction and
// Outstanding reports (400 validation_error past these).
export const REPORT_MAX_SEMESTERS = 20
export const REPORT_MAX_BATCHES = 50

// Campus → Programme → Semesters → Batches, plus Sponsor, for both reports.
// Campus and Sponsor load on page open; each other list waits for its parent.
//
// `programDropdown`: Programme options from GET /program-master/dropdown
// ?campusGuid= (login only, approved programmes only) instead of
// /program-master/by-campus/{campusGuid}, which also needs
// academic.program.get — a finance-only user got a 403 there and an empty
// Programme / Semester / Batch cascade. Used by the Finance Dashboard student
// lists and the Outstanding Report; both return programGuid/Code/Name.
//
// `sponsors`: false skips the Sponsor list for callers with no Sponsor filter
// (the Finance Dashboard student lists). Sponsor options come from
// /sponsor-categories/dropdown (login only): the paged list needs the Sponsor
// Category master's permission and 403'd for finance-only users.
export function useReportScopeOptions(
  campusGuid: string,
  programGuid: string,
  semesterGuids: string[],
  { programDropdown = false, sponsors = true }: { programDropdown?: boolean; sponsors?: boolean } = {},
) {
  const campusesQuery = useQuery({ queryKey: ['academic', 'campus', 'dropdown'], queryFn: getCampusDropdown })
  const sponsorsQuery = useQuery({ queryKey: ['students', 'sponsor-categories', 'dropdown', 'report'], queryFn: () => getSponsorCategoriesDropdown(), enabled: sponsors })
  const programsQuery = useQuery<{ programGuid: string; programCode: string; programName: string }[]>({
    queryKey: ['academic', 'program-master', programDropdown ? 'dropdown-by-campus' : 'by-campus', campusGuid],
    queryFn: () => (programDropdown ? getApprovedProgramsByCampus(campusGuid) : getProgramMastersByCampus(campusGuid)),
    enabled: !!campusGuid,
  })
  const semestersQuery = useQuery({
    queryKey: ['academic', 'semesters', 'for-program', programGuid],
    queryFn: () => getSemestersForProgram(programGuid),
    enabled: !!programGuid,
  })
  // Sorted in the key so ticking the same semesters in another order reuses the list.
  const batchesQuery = useQuery({
    queryKey: ['academic', 'batches', 'dropdown', programGuid, [...semesterGuids].sort()],
    queryFn: () => getBatchDropdownForSemesters(programGuid, semesterGuids),
    enabled: !!programGuid && semesterGuids.length > 0,
  })

  const campusOptions = useMemo(() => (campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })), [campusesQuery.data])
  const programOptions = useMemo(() => (programsQuery.data ?? []).map(p => ({ value: p.programGuid, label: `${p.programName} (${p.programCode})` })), [programsQuery.data])
  const semesterOptions = useMemo(() => (semestersQuery.data ?? []).map(s => ({ value: s.semesterGuid, label: s.semName })), [semestersQuery.data])
  const batchOptions = useMemo(() => (batchesQuery.data ?? []).map(b => ({ value: b.batchGuid, label: b.batchCode })), [batchesQuery.data])
  const sponsorOptions = useMemo(() => (sponsorsQuery.data ?? []).map(s => ({ value: s.sponsorCategoryGuid, label: s.category })), [sponsorsQuery.data])

  return { campusesQuery, sponsorsQuery, programsQuery, semestersQuery, batchesQuery, campusOptions, programOptions, semesterOptions, batchOptions, sponsorOptions }
}
