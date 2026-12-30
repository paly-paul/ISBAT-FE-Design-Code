import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ apiGet: vi.fn(), apiPostWithMessage: vi.fn() }))
vi.mock('@/lib/api/client', async orig => ({ ...(await orig<typeof import('@/lib/api/client')>()), ...m }))
import { exportStudentListReport, getStudentListPreview } from '@/lib/api/student/studentListReport'

beforeEach(() => vi.clearAllMocks())

it('sends the academic intake as academicIntakeGuid in the preview and the export', async () => {
  m.apiGet.mockResolvedValue(null)
  m.apiPostWithMessage.mockResolvedValue({ data: { reportJobGuid: 'j', status: 'Pending' }, message: null })
  await getStudentListPreview({ academicIntakeGuid: 'in-1' }, 1)
  await exportStudentListReport({ academicIntakeGuid: 'in-1' })
  expect(m.apiGet.mock.calls[0][0]).toBe('/api/v1/students/reports/student-list/preview?pageNumber=1&pageSize=15&academicIntakeGuid=in-1')
  const body = m.apiPostWithMessage.mock.calls[0][1]
  expect(body.academicIntakeGuid).toBe('in-1')
  expect(body).not.toHaveProperty('academicIntake')
})
