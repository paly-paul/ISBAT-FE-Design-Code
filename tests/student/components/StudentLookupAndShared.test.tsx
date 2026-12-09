// Student Shared Components: StudentLookup, BaselinePanel, StudentAvatar.
import { fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUi } from '../../helpers/ui'

const searchResult: { data: { items: StudentDto[] } | undefined; isLoading: boolean } = {
  data: { items: [] },
  isLoading: false,
}
const searchCalls: Array<[Record<string, unknown>, boolean]> = []

vi.mock('@/hooks/student/useStudentSearch', () => ({
  useStudentSearchAdvanced: (input: Record<string, unknown>, enabled: boolean) => {
    searchCalls.push([input, enabled])
    return searchResult
  },
}))

vi.mock('@/components/PhotoLightbox', () => ({
  PhotoZoom: ({ src, name, subtitle, className, children }: { src: string; name: string; subtitle?: string | null; className?: string; children: React.ReactNode }) => (
    <div data-testid="photo-zoom" data-src={src} data-name={name} data-subtitle={subtitle ?? ''} className={className}>
      {children}
    </div>
  ),
}))

import { StudentLookup } from '@/components/student/StudentLookup'
import { BaselinePanel } from '@/components/student/BaselinePanel'
import { StudentAvatar } from '@/components/StudentAvatar'
import type { StudentDto } from '@/lib/api/student/student'

const sampleStudents: StudentDto[] = [
  {
    studentGuid: 's1',
    studentNum: 'ST-001',
    studentRegNo: '2026001',
    studentName: 'Kato Samuel',
    programName: 'BSc IT',
    batchCode: 'BIT-2026',
    semesterName: 'Sem 1',
  } as StudentDto,
  {
    studentGuid: 's2',
    studentNum: null,
    studentRegNo: '2026002',
    studentName: 'Namukasa Grace',
    programName: 'BBA',
    batchCode: 'BBA-2026',
    semesterName: 'Sem 2',
  } as unknown as StudentDto,
]

beforeEach(() => {
  searchCalls.length = 0
  searchResult.data = { items: sampleStudents }
  searchResult.isLoading = false
})

describe('StudentLookup', () => {
  it('shows hint while empty, routes numeric input to studentRegNo and text input to studentName, and loads the selected row', async () => {
    const onLoad = vi.fn()
    const onClear = vi.fn()
    const { user } = renderUi(
      <StudentLookup onLoad={onLoad} onClear={onClear} loaded={false} placeholder="Find student…" hint="Type name or reg no." />,
    )

    expect(screen.getByText('Type name or reg no.')).toBeInTheDocument()
    expect(searchCalls.at(-1)).toEqual([{ studentRegNo: null, studentName: null, pageNumber: 1, pageSize: 8 }, false])

    const input = screen.getByPlaceholderText('Find student…')
    await user.type(input, '2026001')
    expect(screen.queryByText('Type name or reg no.')).not.toBeInTheDocument()
    expect(searchCalls.at(-1)).toEqual([{ studentRegNo: '2026001', studentName: null, pageNumber: 1, pageSize: 8 }, true])

    await user.clear(input)
    await user.type(input, 'Kato')
    expect(searchCalls.at(-1)).toEqual([{ studentRegNo: null, studentName: 'Kato', pageNumber: 1, pageSize: 8 }, true])

    const firstRow = screen.getByRole('button', { name: /Kato Samuel/ })
    expect(screen.getByRole('button', { name: /Namukasa Grace/ })).toBeInTheDocument()
    await user.click(firstRow)
    expect(onLoad).toHaveBeenCalledWith(sampleStudents[0])
  })

  it('shows Clear only when loaded=true and resets the input and caller state on Clear', async () => {
    const onLoad = vi.fn()
    const onClear = vi.fn()
    const { user, rerender } = renderUi(
      <StudentLookup onLoad={onLoad} onClear={onClear} loaded={false} />,
    )
    expect(screen.queryByRole('button', { name: /Clear/ })).not.toBeInTheDocument()

    rerender(<StudentLookup onLoad={onLoad} onClear={onClear} loaded />)
    const input = screen.getByPlaceholderText(/Student ID, name, or registration number/) as HTMLInputElement
    await user.type(input, 'Grace')
    expect(input.value).toBe('Grace')

    await user.click(screen.getByRole('button', { name: /Clear/ }))
    expect(input.value).toBe('')
    expect(onClear).toHaveBeenCalledTimes(1)
  })
})

describe('BaselinePanel', () => {
  it('renders baseline heading, item labels, values, and accent styling', () => {
    renderUi(
      <BaselinePanel
        label="Active Baseline Profile"
        items={[
          { label: 'Reg No', value: '2026/BCS/001', accent: true },
          { label: 'Programme', value: 'BSc Computer Science' },
        ]}
      />,
    )
    expect(screen.getByText('Active Baseline Profile')).toBeInTheDocument()
    expect(screen.getByText('Reg No')).toBeInTheDocument()
    const regVal = screen.getByText('2026/BCS/001')
    expect(regVal.style.fontFamily).toBe('monospace')
    expect(screen.getByText('BSc Computer Science')).toBeInTheDocument()
  })
})

describe('StudentAvatar', () => {
  it('renders initials when no photoUrl is present, wraps valid photos in PhotoZoom when name is provided, and falls back to initials on image error', () => {
    const { container, rerender } = renderUi(
      <StudentAvatar photoUrl={null} initials="KS" className="pcx-avatar" />,
    )
    expect(container.querySelector('.pcx-avatar')?.textContent).toBe('KS')
    expect(container.querySelector('img')).toBeNull()

    rerender(
      <StudentAvatar photoUrl="https://api.example.com/api/v1/files/p1.jpg" initials="KS" className="pc-hero-avatar" name="Kato Samuel" subtitle="2026001" />,
    )
    const zoom = screen.getByTestId('photo-zoom')
    expect(zoom).toHaveAttribute('data-name', 'Kato Samuel')
    expect(zoom).toHaveAttribute('data-subtitle', '2026001')
    expect(zoom.getAttribute('data-src')).toBe('/api/v1/files/p1.jpg')

    const img = zoom.querySelector('img') as HTMLImageElement
    expect(img).toBeTruthy()
    fireEvent.error(img)
    expect(screen.queryByTestId('photo-zoom')).not.toBeInTheDocument()
    expect(container.querySelector('.pc-hero-avatar')?.textContent).toBe('KS')
  })
})
