// Shared by the Programme Master tests: one programme with two semesters, two
// course units and a fee structure, and the lists its forms load.
import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { params } from '../core/helpers'

export type User = ReturnType<typeof userEvent.setup>
export const prog = (n: number, more: object = {}) => ({
  programGuid: `p${n}`, programCode: `BIT${n}`, programName: `Info Tech ${n}`, pgmStatus: true, noIa: false, programGroupGuid: 'g1', programGroupName: 'Computing', unitCount: 2,
  programLevelGuid: 'l1', programLevelName: 'Bachelor', yearCount: 1, semCount: 2, facultyGuid: 'f1', facultyName: 'Science', dateAcc: '2026-01-05T00:00:00' as string | null, accLetter: null,
  appFee: 50 as number | null, lateFee: 20 as number | null, currencyGuid: 'c1', intakeGuid: 'i1', streamGuids: ['s1', 's2'], semesters: [], ...more })
export const line = (ledgerNum: number, amount: number, more: object = {}) => ({ semCode: 1, semesterGuid: 'x1', programGuid: 'p1', ledgerGuid: 'le1', ledgerName: 'Tuition', currencyGuid: 'c1', currencyName: 'Shilling', ledgerNum, amount, ...more })
export const fee = (n: number, more: object = {}) => ({ feeHdGuid: `h${n}`, feeCode: `FEE${n}`, feeDesc: `Fees ${n}`, programGuid: 'p1', status: true, localOrForeign: false, calcType: 1, amtPer: 5, lef: null, cef: null, ace: null, lec: 7, cec: null, acec: null, intakeGuid: 'i1', programFees: [], ...more })
export const fullOf = (n: number, more: object = {}) => ({
  ...prog(n), schoolName: 'Science', campusName: 'Main', streamNames: ['Networks', 'AI'],
  semesters: [{ semesterGuid: 'x1', semCode: 1, semName: 'Year One - Semester One' }, { semesterGuid: 'x2', semCode: 2, semName: 'Year One - Semester Two' }],
  programUnits: [
    { semCode: 1, courseUnitGuid: 'u1', courseUnitCode: 'CU1', courseUnitName: 'Unit 1', streamGuid: 's2', streamName: 'AI', unitTypeGuid: 't1', unitTypeName: 'Compulsory', unitCatGuid: 'cs', unitCatName: 'Specialization', flag: 1 },
    { semCode: 1, courseUnitGuid: 'u2', courseUnitCode: 'CU2', courseUnitName: 'Unit 2', streamGuid: null, streamName: null, unitTypeGuid: null, unitTypeName: null, unitCatGuid: 'cc', unitCatName: 'Core', flag: 1 },
  ],
  feeStructures: [{ ...fee(1), feeLines: [line(1, 100), line(2, 50)] }], ...more })

// The lists behind the forms' dropdowns; undefined for any other address.
export function lists(url: string): unknown {
  if (url.includes('/program-groups/dropdown')) return [{ guid: 'g1', name: 'Computing' }, { guid: 'g2', name: 'Business' }]
  if (url.includes('/program-levels/dropdown')) return [{ guid: 'l1', name: 'Bachelor', yearCount: 1, semCount: 2, minCreditLoad: 60, appFee: 50, lateFee: 0, currencyGuid: 'c1' }, { guid: 'l2', name: 'Diploma' }]
  if (url.includes('/faculties/dropdown')) return [{ facultyGuid: 'f1', facultyCode: 'SCI', facultyName: 'Science', campusName: 'Main' }, { facultyGuid: 'f2', facultyCode: 'ART', facultyName: 'Arts', campusName: null }]
  if (url.includes('/currencies/dropdown')) return [{ currencyGuid: 'c1', currencyCode: 'UGX', currencyName: 'Shilling' }, { currencyGuid: 'c2', currencyCode: 'USD', currencyName: 'Dollar' }, { currencyGuid: 'c3', currencyCode: 'EUR', currencyName: 'Euro' }]
  if (url.includes('/intakes/dropdown')) return [{ intakeGuid: 'i1', intakeCode: 20261, description: 'Spring 2026', currentIntake: true }, { intakeGuid: 'i2', intakeCode: 20262, description: 'Fall 2026', currentIntake: false }]
  if (url.includes('/specializations/dropdown')) return [{ guid: 's1', name: 'Networks' }, { guid: 's2', name: 'AI' }]
  if (/unit-types\/dropdown/.test(url)) return [{ guid: 't1', name: 'Compulsory' }]
  if (/unit-categories\/dropdown/.test(url)) return [{ guid: 'cs', name: 'Specialization' }, { guid: 'cc', name: 'Core' }]
  if (url.includes('/ledgers/dropdown')) return [{ ledgerGuid: 'le1', ledgerName: 'Tuition' }, { ledgerGuid: 'le2', ledgerName: 'Library' }]
  if (url.includes('/program-master/dropdown')) return [{ programGuid: 'p1', programCode: 'BIT1', programName: 'Info Tech 1' }, { programGuid: 'p2', programCode: 'BBA', programName: 'Business' }]
  if (url.includes('/semesters/dropdownforprogram')) return url.includes('p2') ? [{ semesterGuid: 'y1', semCode: 1, semName: 'Year One - Semester One' }] : fullOf(1).semesters
  if (url.includes('/courseunits?')) return { items: [3, 4].map(n => ({ courseUnitGuid: `u${n}`, courseUnitCode: `CU${n}`, courseUnitName: `Unit ${n}`, maxCredits: 3 })), totalCount: 2 }
  return undefined
}
export function paged<T>(all: T[], url: string) {
  const p = Number(params(url).pageNumber)
  return { items: all.slice((p - 1) * 10, p * 10), totalCount: all.length }
}

export const footer = (name: RegExp | string) => within(document.querySelector('.modal-footer') as HTMLElement).getByRole('button', { name })
export const feeRows = () => [...document.querySelectorAll('input[placeholder="0"]')].filter(i => i.closest('.fsm-item-row, [style*="18px 32px"]')).map(i => i.closest('.fsm-item-row, [style*="18px 32px"]') as HTMLElement)
export const amountIn = (row: HTMLElement) => row.querySelector('input[placeholder="0"]') as HTMLInputElement
// Picks an option of a dropdown inside `where` (the nth dropdown there).
export async function pickIn(user: User, where: HTMLElement, option: string, nth = 0) {
  await user.click(where.querySelectorAll('.ss-trigger')[nth] as HTMLElement)
  await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle(option))
}
export const setIn = (el: Element, value: string) => fireEvent.change(el, { target: { value } })
export const codeBox = () => screen.getByPlaceholderText('e.g. BCA-2031') as HTMLInputElement
export const nameBox = () => screen.getByPlaceholderText('e.g. Bachelor of Computer Applications 2031') as HTMLInputElement
export const descBox = () => screen.getByPlaceholderText('e.g. Local undergraduate fee structure') as HTMLInputElement
export const feeCodeBox = () => document.querySelector('input.font-mono.uppercase') as HTMLInputElement
