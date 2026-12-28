// The shared "code — name" label for programmes and course units
// (src/lib/codeName.ts), used by tables in every module.
import { describe, expect, it } from 'vitest'
import { codeName } from '@/lib/codeName'

describe('codeName', () => {
  it('joins the code and the name', () => {
    expect(codeName('BBA22', 'Business Administration')).toBe('BBA22 — Business Administration')
  })
  it('shows the half it has when the other is missing or blank', () => {
    expect(codeName('BBA22', null)).toBe('BBA22')
    expect(codeName('BBA22', '  ')).toBe('BBA22')
    expect(codeName(undefined, 'Business Administration')).toBe('Business Administration')
  })
  it('is empty when both are missing, so the page picks its own blank', () => {
    expect(codeName(null, undefined)).toBe('')
    expect(codeName(' ', '')).toBe('')
  })
  it('shows a name that only repeats the code once', () => {
    expect(codeName('BBA22', ' BBA22 ')).toBe('BBA22')
  })
})
