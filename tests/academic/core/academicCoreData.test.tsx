// Academic Core, parts 4 and 5: what the pages' own tests don't already pin down.
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { withQueryClient } from '../../helpers/ui'
import { appClient, fail } from './helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiPatch: vi.fn(), apiDelete: vi.fn() }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
import { getBatches, getBatchFilterOptions, getStudentCountsByBatch } from '@/lib/api/academic/batch'
import { getIntakeFinancialYears, getIntakesDropdown, getIntakesPaged } from '@/lib/api/academic/intake'
import { getAllSessions, getSessions } from '@/lib/api/academic/sessionManagement'
import { getStructureCourseUnits, getStructureLecturers, getStructurePrograms } from '@/lib/api/academic/structureExplorer'
import { useBatch } from '@/hooks/academic/useBatches'
import { useCurrentAdmissionIntake, useDeleteIntake, useIntake, useUpdateIntake } from '@/hooks/academic/useIntakes'
import { useMoveAllSessions } from '@/hooks/academic/useSessionManagement'
import { codeName } from '@/lib/codeName'
import { formatDayMonYyyy } from '@/lib/date'

beforeEach(() => { vi.resetAllMocks() })

describe('requests', () => {
  it('leave out empty filters', async () => {
    api.apiGet.mockResolvedValue(null)
    await getIntakesPaged(2, 10, ' fall ', { currentIntake: true, financialYear: 2026 })
    await getIntakesPaged(1, 10, '')
    await getBatches(1, 10, 'bit', { intakeGuid: 'i', campusGuid: null }, { semCodes: [1, 2], pHeadGuids: [], noProgramHead: true, active: 0 })
    await getBatchFilterOptions('', {}, {})
    await getSessions({ intakeGuid: 'i', campusGuid: '', pageNumber: 1, pageSize: 50 })
    await getStructureLecturers(2, '')
    expect(api.apiGet.mock.calls.map(c => c[0])).toEqual([
      '/api/v1/academic/intakes?page=2&pageSize=10&search=fall&currentIntake=true&financialYear=2026',
      '/api/v1/academic/intakes?page=1&pageSize=10',
      '/api/v1/academic/batches?search=bit&intakeGuid=i&semCodes=1&semCodes=2&noProgramHead=true&active=0&pageNumber=1&pageSize=10',
      '/api/v1/academic/batches/filter-options?',
      '/api/v1/academic/session-management?intakeGuid=i&pageNumber=1&pageSize=50',
      '/api/v1/academic/structure/lecturers?term=2',
    ])
  })
  it('an empty answer is an empty list, not a crash', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    api.apiGet.mockResolvedValue(null); api.apiPost.mockResolvedValue(null)
    expect((await getIntakesPaged()).items).toEqual([])
    expect(await getIntakesDropdown()).toEqual([])
    expect(await getIntakeFinancialYears()).toEqual([])
    expect((await getBatches()).items).toEqual([])
    expect((await getBatchFilterOptions()).batchCodes).toEqual([])
    expect(await getStudentCountsByBatch(['b'])).toEqual({})
    expect(await getAllSessions({ intakeGuid: 'i' })).toEqual([])
    expect(await getStructurePrograms('x')).toEqual([])
    expect((await getStructureCourseUnits(1, 10, 'x')).items).toEqual([])
  })
})

describe('hooks', () => {
  it('an intake or batch loads only once its pop-up is open', async () => {
    api.apiGet.mockResolvedValue({})
    const wrapper = withQueryClient(appClient())
    renderHook(() => { useIntake('i1', false); useBatch('b1', false); useIntake(null, true) }, { wrapper })
    expect(api.apiGet).not.toHaveBeenCalled()
    renderHook(() => { useIntake('i1', true); useBatch('b1', true) }, { wrapper })
    await waitFor(() => expect(api.apiGet.mock.calls.map(c => c[0])).toEqual(['/api/v1/academic/intakes/i1', '/api/v1/academic/batches/b1']))
  })
  it('no current admission intake is nothing, not an error', async () => {
    api.apiGet.mockResolvedValue([{ intakeGuid: 'i1', currentIntake: true, currentAdmissionIntake: false }])
    const { result } = renderHook(() => useCurrentAdmissionIntake(), { wrapper: withQueryClient(appClient()) })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toBeNull()
  })
  it('a save refreshes the intakes; a failed one passes the error back and refreshes nothing', async () => {
    const client = appClient()
    client.setQueryData(['intakes', 'paged'], 1)
    const stale = () => client.getQueryState(['intakes', 'paged'])?.isInvalidated
    const { result } = renderHook(() => ({ remove: useDeleteIntake(), update: useUpdateIntake() }), { wrapper: withQueryClient(client) })
    api.apiDelete.mockImplementation(() => fail('In use'))
    await expect(result.current.remove.mutateAsync('i1')).rejects.toThrow('In use')
    expect(stale()).toBe(false)
    api.apiPut.mockResolvedValue({})
    await result.current.update.mutateAsync({ intakeGuid: 'i1', input: {} as never })
    expect(stale()).toBe(true)
  })
  it('a bulk movement refreshes the sessions and the batches', async () => {
    const client = appClient()
    client.setQueryData(['session-management', 'list', 'x'], 1); client.setQueryData(['batches', 'x'], 1)
    api.apiPost.mockResolvedValue({})
    const { result } = renderHook(() => useMoveAllSessions(), { wrapper: withQueryClient(client) })
    await result.current.mutateAsync('i1')
    expect(client.getQueryState(['session-management', 'list', 'x'])?.isInvalidated).toBe(true)
    expect(client.getQueryState(['batches', 'x'])?.isInvalidated).toBe(true)
  })
})

describe('small calculations', () => {
  it('dates and programme names', () => {
    expect(formatDayMonYyyy('2024-02-12T00:00:00')).toBe('12 Feb 2024')
    expect(formatDayMonYyyy(null)).toBe('—')
    expect(formatDayMonYyyy('soon')).toBe('soon')
    expect(codeName('BIT', 'Info Tech')).toBe('BIT — Info Tech')
    expect(codeName('BIT', null)).toBe('BIT')
  })
})
