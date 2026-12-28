// Failure messages shared by the student pages, and the transfer warning.
import { describe, expect, it } from 'vitest'
import { AuthError } from '@/lib/api/client'
import { optionsLoadError, readableError, studentLoadErrorMessage, transferWarning } from '@/lib/loadError'

describe('failure reasons', () => {
  it("uses the server's words, and none when it only gave a code", () => {
    expect(readableError(new Error('Service is down'))).toBe('Service is down')
    expect(readableError(new AuthError('unknown'))).toBeNull()
    expect(readableError(undefined)).toBeNull()
  })

  it('says why a linked student did not load', () => {
    expect(studentLoadErrorMessage(new AuthError('forbidden', 'x'))).toMatch(/don’t have permission/)
    expect(studentLoadErrorMessage(new AuthError('not_found', 'x'))).toMatch(/couldn’t be found/)
    expect(studentLoadErrorMessage(new Error('Timed out'))).toBe('Timed out')
    expect(studentLoadErrorMessage(new AuthError('unknown'))).toMatch(/Go back and open it again/)
  })

  it('names the options that did not load, only when they failed', () => {
    expect(optionsLoadError('batches', false, null)).toBeNull()
    expect(optionsLoadError('batches', true, new Error('Denied'))).toBe('Couldn’t load batches: Denied')
    expect(optionsLoadError('batches', true, new AuthError('unknown'))).toBe('Couldn’t load batches.')
  })
})

describe('transferWarning', () => {
  it('keeps only a message that describes a problem', () => {
    for (const routine of [null, undefined, ' ', 'Batch transferred successfully.', 'Transfer completed.']) expect(transferWarning(routine)).toBeNull()
    const problem = 'Transfer saved successfully but finance recalculation failed. Manual reconciliation needed.'
    expect(transferWarning(problem)).toBe(problem)
  })
})
