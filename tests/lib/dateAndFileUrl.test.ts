// Shared helpers: formatDate and sameOriginApiUrl.
import { describe, expect, it } from 'vitest'
import { sameOriginApiUrl } from '@/lib/apiFileUrl'
import { formatDate } from '@/lib/date'

describe('formatDate', () => {
  it('writes dd/mm/yyyy, and "—" when empty or not a date', () => {
    expect(formatDate('2026-01-09T00:00:00')).toBe('09/01/2026')
    for (const v of [null, undefined, '', 'not a date']) expect(formatDate(v)).toBe('—')
  })
})

describe('sameOriginApiUrl', () => {
  it('keeps only the path of an API link, and leaves any other link alone', () => {
    expect(sameOriginApiUrl('https://erp.example/api/v1/files/1?exp=2&sig=a')).toBe('/api/v1/files/1?exp=2&sig=a')
    expect(sameOriginApiUrl('https://cdn.example/a.png')).toBe('https://cdn.example/a.png')
    expect(sameOriginApiUrl('blob:abc')).toBe('blob:abc')
    expect(sameOriginApiUrl(null)).toBeNull()
  })
})
