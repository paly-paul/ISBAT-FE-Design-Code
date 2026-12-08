// On-Desk Enquiry: part 1 "Small calculations"
// (docs/admission-unit-tests/1-enquiry/ON_DESK_ENQUIRY_UNIT_TESTS.md).
// formatEnquiryPhone and the email check are tested in api/enquiry.test.ts and
// components/EnquiryEmailField.test.tsx. The 50-character name limit and the
// phone's 7–15 digits are page rules, tested in pages/OnDeskEnquiryPage.test.tsx.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isWithinRecentWindow, monthsAgoYmd, yearsAgoYmd } from '@/lib/date'
import { isValidEnquiryName } from '@/lib/errorMessages'
import { EMPTY_SPONSOR, sponsorPayload, validateSponsor } from '@/components/EnquirySponsorFields'

afterEach(() => vi.useRealTimers())
const on = (iso: string) => { vi.useFakeTimers(); vi.setSystemTime(new Date(iso)) }

describe('date limits', () => {
  it('latest date of birth is today minus 10 years', () => {
    on('2026-12-08T10:00:00')
    expect(yearsAgoYmd(10)).toBe('2016-12-08')
  })

  it('a 29 February birthday cutoff falls back to 28 February', () => {
    on('2028-02-29T10:00:00')
    expect(yearsAgoYmd(10)).toBe('2018-02-28')
  })

  it('earliest enquiry date is today minus 3 months, clamped to a shorter month', () => {
    on('2026-12-08T10:00:00')
    expect(monthsAgoYmd(3)).toBe('2026-09-08')
    on('2026-05-31T10:00:00')
    expect(monthsAgoYmd(3)).toBe('2026-02-28')
  })

  it('an enquiry date must be within the last 3 months and not in the future', () => {
    on('2026-12-08T10:00:00')
    expect(isWithinRecentWindow('2026-12-08')).toBe(true)
    expect(isWithinRecentWindow('2026-09-08')).toBe(true)
    expect(isWithinRecentWindow('2026-09-07')).toBe(false)
    expect(isWithinRecentWindow('2026-12-09')).toBe(false)
  })
})

describe('name check (isValidEnquiryName)', () => {
  it('passes letters (accented too) and spaces', () => {
    for (const n of ['Brian', 'Mary Anne', 'Zoë', 'Ze\u0301na']) expect(isValidEnquiryName(n)).toBe(true)
  })
  it('fails digits and symbols', () => {
    for (const n of ['Brian2', "O'Brien", 'Mary-Anne', 'J.', 'Ann!']) expect(isValidEnquiryName(n)).toBe(false)
  })
})

describe('sponsor checks (validateSponsor / sponsorPayload)', () => {
  it('leaves an empty sponsor section alone', () => {
    expect(validateSponsor(EMPTY_SPONSOR)).toEqual({})
    expect(sponsorPayload({ ...EMPTY_SPONSOR, spPhoneCountryGuid: 'ug' })).toEqual({ spName: null, spPhone: null, spPhoneCountryGuid: null, spEmail: null, spCountryGuid: null })
  })
  it('needs 7 or more phone digits', () => {
    expect(validateSponsor({ ...EMPTY_SPONSOR, spPhone: '123456', spPhoneCountryGuid: 'ug' })).toEqual({ spPhone: 'Sponsor phone must be 7 to 15 digits' })
    expect(validateSponsor({ ...EMPTY_SPONSOR, spPhone: '1234567', spPhoneCountryGuid: 'ug' })).toEqual({})
  })
  it('needs a country code with the phone', () => {
    expect(validateSponsor({ ...EMPTY_SPONSOR, spPhone: '1234567' })).toEqual({ spPhone: 'Select the sponsor phone’s country code' })
  })
  it('checks the sponsor email', () => {
    for (const bad of ['name@', 'name.com', 'a b@x.com']) expect(validateSponsor({ ...EMPTY_SPONSOR, spEmail: bad })).toEqual({ spEmail: 'Enter a valid sponsor email' })
    expect(validateSponsor({ ...EMPTY_SPONSOR, spEmail: 'sp@x.com' })).toEqual({})
  })
})
