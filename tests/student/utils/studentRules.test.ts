// Student Module: part 1 "Small calculations" — pure exported rules,
// normalizers, status checks, and search/filter builders.
import { describe, expect, it } from 'vitest'
import { getStudentsFilterCombinations, mergeStudentFilterOptions } from '@/hooks/student/useStudents'
import { isJobActive } from '@/lib/api/student/bulkEmail'
import { eventDateToYmd, ymdToEventDate } from '@/lib/api/student/eventManagement'
import { formatQuestionTypeCode, getQuestionTypeMeta, getSectionTitle } from '@/lib/api/student/exitSurveyMaster'
import { currentCardIssue } from '@/lib/api/student/idCards'
import { isMandatoryFeeCheck } from '@/lib/api/student/sponsor'
import { normalizeStudentDetail, StudentDetailDto } from '@/lib/api/student/student'
import { isOneSemesterDiscount, oneSemesterDiscountInForce } from '@/lib/api/student/studentDiscount'
import { statementSearchFilters } from '@/lib/api/student/studentStatement'

describe('normalizeStudentDetail', () => {
  it('backfills alternate GET /students/{guid} field names and requestedGuid', () => {
    const raw = {
      regNo: '011240104',
      programme: 'BSc. IT',
      semester: 'Year One - Semester One',
      batch: 'BIT-2024A',
    } as unknown as StudentDetailDto

    const normalized = normalizeStudentDetail(raw, 'stu-123')
    expect(normalized).toMatchObject({
      studentGuid: 'stu-123',
      studentRegNo: '011240104',
      programName: 'BSc. IT',
      semesterName: 'Year One - Semester One',
      batchCode: 'BIT-2024A',
      photoUrl: null,
    })
  })

  it('keeps primary field values when both primary and alternate keys exist', () => {
    const raw = {
      studentGuid: 'primary-guid',
      studentRegNo: 'REG-PRIMARY',
      regNo: 'REG-ALT',
      programName: 'BBA',
      programme: 'Alt Prog',
      semesterName: 'Sem 2',
      batchCode: 'B2',
      photoUrl: 'https://cdn.example/photo.jpg',
    } as unknown as StudentDetailDto

    const normalized = normalizeStudentDetail(raw, 'fallback-guid')
    expect(normalized.studentGuid).toBe('primary-guid')
    expect(normalized.studentRegNo).toBe('REG-PRIMARY')
    expect(normalized.programName).toBe('BBA')
    expect(normalized.photoUrl).toBe('https://cdn.example/photo.jpg')
  })
})

describe('isMandatoryFeeCheck', () => {
  it('handles both live string "Yes"/"No" responses and write-side 0/1 flags', () => {
    expect(isMandatoryFeeCheck('Yes')).toBe(true)
    expect(isMandatoryFeeCheck(' yes ')).toBe(true)
    expect(isMandatoryFeeCheck('No')).toBe(false)
    expect(isMandatoryFeeCheck('no')).toBe(false)
    expect(isMandatoryFeeCheck(1)).toBe(true)
    expect(isMandatoryFeeCheck(0)).toBe(false)
    expect(isMandatoryFeeCheck(true)).toBe(true)
    expect(isMandatoryFeeCheck(false)).toBe(false)
    expect(isMandatoryFeeCheck(null)).toBe(false)
  })
})

describe('discount one-semester rules', () => {
  const base = {
    discountEffectiveFromSemesterGuid: 'sem-1',
    discountCancelledAtSemesterGuid: 'sem-1',
  }

  it('recognizes Cancelled discounts ending in their starting semester (numeric and string)', () => {
    expect(isOneSemesterDiscount({ ...base, discountStatus: 2 })).toBe(true)
    expect(isOneSemesterDiscount({ ...base, discountStatus: 'Cancelled' })).toBe(true)
    expect(isOneSemesterDiscount({ ...base, discountStatus: 1 })).toBe(false)
    expect(isOneSemesterDiscount({ discountStatus: 'Cancelled', discountEffectiveFromSemesterGuid: 'sem-1', discountCancelledAtSemesterGuid: 'sem-2' })).toBe(false)
  })

  it('considers one-semester discount in force only in the effective semester (or when semester is unknown)', () => {
    const oneSem = { ...base, discountStatus: 2 }
    expect(oneSemesterDiscountInForce(oneSem, 'sem-1')).toBe(true)
    expect(oneSemesterDiscountInForce(oneSem, undefined)).toBe(true)
    expect(oneSemesterDiscountInForce(oneSem, 'sem-2')).toBe(false)
  })
})

describe('currentCardIssue', () => {
  it('returns null when missing or empty, and picks the latest issue date in either order', () => {
    expect(currentCardIssue(null)).toBeNull()
    expect(currentCardIssue({ studentGuid: 's1', studentRegNo: null, studentName: null, batchTimeInfo: null, cardHistory: [] })).toBeNull()
    const first = { cardIssueId: 'c1', issueCode: 'C1', issueDate: '2025-01-10T00:00:00', joiningDate: null, expiryDate: null, status: 1, isRenewal: false }
    const latest = { cardIssueId: 'c2', issueCode: 'C2', issueDate: '2026-01-10T00:00:00', joiningDate: null, expiryDate: null, status: 1, isRenewal: true }
    const card = { studentGuid: 's1', studentRegNo: null, studentName: null, batchTimeInfo: null }
    expect(currentCardIssue({ ...card, cardHistory: [first, latest] })).toEqual(latest)
    expect(currentCardIssue({ ...card, cardHistory: [latest, first] })).toEqual(latest)
    // An undated entry never wins over a dated one.
    expect(currentCardIssue({ ...card, cardHistory: [{ ...latest, issueDate: null }, first] })).toEqual(first)
  })
})

describe('statementSearchFilters', () => {
  it('routes emails, Ugandan phone formats, registration numbers, and names to the matching filter key', () => {
    expect(statementSearchFilters('   ')).toEqual({})
    expect(statementSearchFilters(' aisha@isbat.ac.ug ')).toEqual({ email: 'aisha@isbat.ac.ug' })
    expect(statementSearchFilters('+256 772-123456')).toEqual({ phone: '+256772123456' })
    expect(statementSearchFilters('256701112233')).toEqual({ phone: '256701112233' })
    expect(statementSearchFilters('0772123456')).toEqual({ phone: '0772123456' })
    expect(statementSearchFilters('778643270')).toEqual({ phone: '778643270' })
    expect(statementSearchFilters('011240104')).toEqual({ studentRegNo: '011240104' })
    expect(statementSearchFilters('Aisha Nakamya')).toEqual({ studentName: 'Aisha Nakamya' })
  })
})

describe('event date, bulk job, and exit survey helpers', () => {
  it('converts between ISO datetimes and yyyy-mm-dd cleanly', () => {
    expect(eventDateToYmd(null)).toBe('')
    expect(eventDateToYmd('2026-09-01T00:00:00Z')).toBe('2026-09-01')
    expect(ymdToEventDate('2026-09-01')).toBe('2026-09-01T00:00:00Z')
  })

  it('distinguishes active vs terminal bulk email job states', () => {
    expect(isJobActive('Draft')).toBe(true)
    expect(isJobActive('Resolving')).toBe(true)
    expect(isJobActive('Processing')).toBe(true)
    expect(isJobActive('Completed')).toBe(false)
    expect(isJobActive('PartiallyFailed')).toBe(false)
    expect(isJobActive('Failed')).toBe(false)
    expect(isJobActive(null)).toBe(false)
  })

  it('resolves exit survey decimal question codes and section titles', () => {
    expect(getQuestionTypeMeta(1.0)?.kind).toBe('Grid')
    expect(getQuestionTypeMeta(92.1)?.code).toBe('92.1')
    expect(formatQuestionTypeCode(1)).toBe('1.0')
    expect(formatQuestionTypeCode(44)).toBe('44.0')
    expect(getSectionTitle(92)).toContain('9.2')
    expect(getSectionTitle(999)).toBe('Section 999')
  })
})

describe('Student Master multi-filter combination & option merging helpers', () => {
  const emptyCols = { programGuid: [], semCode: [], batchGuid: [], joinedIntakeGuid: [], academicIntakeGuid: [], regStatus: [] }

  it('expands program x semCode when programmes are picked, and resolves semCode via semesterRowsByCode when none is picked', () => {
    const byCode = new Map([
      ['1', [{ semesterGuid: 'sem-a-1' }, { semesterGuid: 'sem-b-1' }]],
      ['2', [{ semesterGuid: 'sem-a-2' }]],
    ])

    const withProg = getStudentsFilterCombinations(
      { ...emptyCols, programGuid: ['p1', 'p2'], semCode: ['1'], academicIntakeGuid: ['in-1'] },
      byCode,
      'Aisha',
    )
    expect(withProg).toEqual([
      { academicIntakeGuid: 'in-1', programGuid: 'p1', semCode: '1', batchGuid: undefined, joinedIntakeGuid: undefined, regStatus: undefined, searchTerm: 'Aisha' },
      { academicIntakeGuid: 'in-1', programGuid: 'p2', semCode: '1', batchGuid: undefined, joinedIntakeGuid: undefined, regStatus: undefined, searchTerm: 'Aisha' },
    ])

    const withoutProg = getStudentsFilterCombinations({ ...emptyCols, semCode: ['1', '3'] }, byCode)
    expect(withoutProg).toEqual([
      { academicIntakeGuid: undefined, semesterGuid: 'sem-a-1', batchGuid: undefined, joinedIntakeGuid: undefined, regStatus: undefined, searchTerm: undefined },
      { academicIntakeGuid: undefined, semesterGuid: 'sem-b-1', batchGuid: undefined, joinedIntakeGuid: undefined, regStatus: undefined, searchTerm: undefined },
    ])
  })

  it('deduplicates, falls back blank labels, and sorts merged filter options', () => {
    const emptyPage = { items: [], totalCount: 0, pageNumber: 1, pageSize: 10 }
    const merged = mergeStudentFilterOptions([
      undefined,
      {
        students: emptyPage,
        programs: [{ guid: 'p2', label: 'Nursing' }, { guid: 'p1', label: 'BBA' }],
        semesters: [{ guid: 's1', semCode: 2, label: 'Semester 2' }],
        semCodes: [1, 2],
        batches: [{ guid: 'b1', label: '   ' }],
        joinedIntakes: [{ guid: 'j1', label: 'Fall 2026' }, { guid: 'j2', label: 'Spring 2024' }],
      },
      {
        students: emptyPage,
        programs: [{ guid: 'p1', label: 'Duplicate BBA' }],
        semesters: [],
        semCodes: [],
        batches: [],
        joinedIntakes: [{ guid: 'j2', label: 'Duplicate Spring' }],
      },
    ])

    expect(merged.programs).toEqual([
      { value: 'p1', label: 'BBA' },
      { value: 'p2', label: 'Nursing' },
    ])
    expect(merged.semesters).toEqual([
      { value: '1', label: 'Semester 1' },
      { value: '2', label: 'Semester 2' },
    ])
    expect(merged.batches).toEqual([{ value: 'b1', label: 'b1' }])
    expect(merged.joinedIntakes).toEqual([
      { value: 'j2', label: 'Spring 2024' },
      { value: 'j1', label: 'Fall 2026' },
    ])
  })
})
