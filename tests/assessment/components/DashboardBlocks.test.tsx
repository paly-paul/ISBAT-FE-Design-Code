import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  buildUniqueCourseUnitOptions,
  DashboardSchedulesPanel,
  DashboardStatCard,
  DashboardTabBar,
  formatScheduleTimeRange,
  formatShortDate,
  formatUeSectionLabel,
  getDashboardExamTypeBadge,
  getMonthTile,
  getWindowCountdownLabel,
  parseIsoParts,
  PendingLecturersPanel,
  PendingQuestionsBreakdown,
} from '@/components/assessment/DashboardBlocks'

describe('DashboardBlocks — Utility functions', () => {
  it('parses ISO dates and returns null for empty or invalid strings', () => {
    expect(parseIsoParts('2026-01-06T09:30:00')).toEqual({
      year: 2026,
      month: 1,
      day: 6,
      hour: 9,
      minute: 30,
    })
    expect(parseIsoParts(null)).toBeNull()
    expect(parseIsoParts('not-a-date')).toBeNull()
  })

  it('formats short dates and falls back to em-dash on empty input', () => {
    expect(formatShortDate('2026-01-06T00:00:00')).toBe('6 Jan 2026')
    expect(formatShortDate(null)).toBe('—')
    expect(formatShortDate('')).toBe('—')
  })

  it('extracts calendar month tiles with safe fallback', () => {
    expect(getMonthTile('2026-11-12T09:00:00')).toEqual({ month: 'NOV', day: '12' })
    expect(getMonthTile(null)).toEqual({ month: 'DATE', day: '—' })
  })

  it('formats same-day, multi-day, start-only, and null schedule time ranges', () => {
    expect(formatScheduleTimeRange('2026-11-12T09:00:00', '2026-11-12T12:00:00')).toBe('09:00–12:00')
    expect(formatScheduleTimeRange('2026-11-12T09:00:00', null)).toBe('09:00')
    expect(formatScheduleTimeRange('2026-11-12T09:00:00', '2026-11-13T17:00:00')).toBe('12 Nov 09:00 – 13 Nov 17:00')
    expect(formatScheduleTimeRange(null, null)).toBe('—')
  })

  it('computes non-negative resit window countdown labels', () => {
    expect(getWindowCountdownLabel('2020-01-01T00:00:00')).toBe('Window closed')
    expect(getWindowCountdownLabel(null)).toBeNull()

    const today = new Date()
    const ymd = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T00:00:00`
    expect(getWindowCountdownLabel(ymd(today))).toBe('Closes today')

    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
    expect(getWindowCountdownLabel(ymd(tomorrow))).toBe('1 day left')

    const inFiveDays = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 5)
    expect(getWindowCountdownLabel(ymd(inFiveDays))).toBe('5 days left')
  })

  it('maps exam type numbers and optional numbers into badges', () => {
    expect(getDashboardExamTypeBadge(1, 1).label).toBe('Class test 1')
    expect(getDashboardExamTypeBadge(1, null).label).toBe('Class test')
    expect(getDashboardExamTypeBadge(2, 2).label).toBe('Coursework 2')
    expect(getDashboardExamTypeBadge(5, null).label).toBe('University exam')
    expect(getDashboardExamTypeBadge(99).label).toBe('Exam')
  })

  it('builds deduplicated sorted course unit options', () => {
    const opts = buildUniqueCourseUnitOptions([
      { courseUnitGuid: 'g2', courseUnitCode: 'BIT201', courseUnitName: 'Databases' },
      { courseUnitGuid: 'g1', courseUnitCode: 'BIT101', courseUnitName: 'Networks' },
      { courseUnitGuid: 'g1', courseUnitCode: 'BIT101', courseUnitName: 'Networks' },
      { courseUnitGuid: null, courseUnitCode: 'IGNORED', courseUnitName: 'No GUID' },
    ])
    expect(opts).toEqual([
      { value: 'g1', label: 'BIT101 · Networks' },
      { value: 'g2', label: 'BIT201 · Databases' },
    ])
  })
})

describe('DashboardBlocks — Shared UI components', () => {
  it('renders DashboardTabBar with badge counts and switches active tab', () => {
    const onChange = vi.fn()
    render(
      <DashboardTabBar
        ariaLabel="Dashboard sections"
        activeTab="overview"
        onChange={onChange}
        tabs={[
          { id: 'overview', label: 'Overview', icon: 'lni-dashboard' },
          { id: 'pending', label: 'Pending actions', icon: 'lni-alarm-clock', count: 3 },
        ]}
      />,
    )

    expect(screen.getByText('3')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Pending actions/i }))
    expect(onChange).toHaveBeenCalledWith('pending')
  })

  it('renders DashboardStatCard loading placeholder and value', () => {
    const { rerender } = render(
      <DashboardStatCard
        title="UE papers awaiting vetting"
        value="62"
        hint="Submitted and awaiting vetting"
        iconClass="lni-timer"
        iconBgClass="bg-emerald-50"
        isLoading
      />,
    )
    expect(screen.getByText('...')).toBeInTheDocument()

    rerender(
      <DashboardStatCard
        variant="left"
        leftAccentClass="bg-emerald-500"
        title="UE papers awaiting vetting"
        value="62"
        hint="Submitted and awaiting vetting"
        iconClass="lni-timer"
        iconBgClass="bg-emerald-50"
        isLoading={false}
      />,
    )
    expect(screen.getByText('62')).toBeInTheDocument()
  })

  it('distinguishes empty [] from null Retry alerts and filters by visibleType in PendingQuestionsBreakdown', () => {
    const onRetry = vi.fn()
    const { rerender } = render(
      <PendingQuestionsBreakdown
        classTestQuestionsPending={null}
        courseworkQuestionsPending={[]}
        universityExamQuestionsPending={[
          {
            courseUnitGuid: 'u1',
            courseUnitCode: 'BIT101',
            courseUnitName: 'Networks',
            part: 0,
            levels: [
              { level: 1, uploadedCount: 4, requiredCount: 10 },
              { level: 2, uploadedCount: 6, requiredCount: 6 },
              { level: 3, uploadedCount: 0, requiredCount: 2 },
            ],
          },
        ]}
        onRetry={onRetry}
      />,
    )

    expect(screen.getByText('Could not check class test questions')).toBeInTheDocument()
    expect(screen.getByText('Nothing pending')).toBeInTheDocument()
    expect(screen.getByText('Theory')).toBeInTheDocument()
    expect(screen.getByText('Section A 4/10')).toBeInTheDocument()
    expect(screen.getByText('Section B 6/6')).toBeInTheDocument()
    expect(screen.getByText('Section C 0/2')).toBeInTheDocument()
    expect(formatUeSectionLabel(4)).toBe('Section 4')

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledTimes(1)

    rerender(
      <PendingQuestionsBreakdown
        classTestQuestionsPending={[]}
        courseworkQuestionsPending={[]}
        universityExamQuestionsPending={[]}
        visibleType={1}
        onRetry={onRetry}
      />,
    )
    expect(screen.getByText('Class test questions pending')).toBeInTheDocument()
    expect(screen.queryByText('Coursework questions pending')).not.toBeInTheDocument()
    expect(screen.queryByText('University exam questions pending')).not.toBeInTheDocument()
  })

  it('renders DashboardSchedulesPanel with Published/Not published badges and null dates safely', () => {
    const onClearFilters = vi.fn()
    render(
      <DashboardSchedulesPanel
        rows={[
          {
            scheduleGuid: 's1',
            examType: 5,
            number: null,
            courseUnitCode: 'BIT101',
            courseUnitName: 'Networks',
            startDateTime: '2026-11-12T09:00:00',
            endDateTime: '2026-11-12T12:00:00',
            publishStatus: 1,
          },
          {
            scheduleGuid: 's2',
            examType: 2,
            number: null,
            courseUnitCode: null,
            courseUnitName: null,
            startDateTime: null,
            endDateTime: null,
            publishStatus: 0,
          },
        ]}
        courseUnitOptions={[{ value: 'u1', label: 'BIT101 · Networks' }]}
        courseUnitGuid=""
        examType={5}
        publishStatus={undefined}
        onCourseUnitChange={() => {}}
        onExamTypeChange={() => {}}
        onPublishStatusChange={() => {}}
        onClearFilters={onClearFilters}
        isLoading={false}
        isFetching={false}
        emptyTitle="No schedules"
        emptySubtitle="None"
      />,
    )

    expect(screen.getByText('Published')).toBeInTheDocument()
    expect(screen.getByText('Not published')).toBeInTheDocument()
    expect(screen.getByText('BIT101')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Clear filters/i }))
    expect(onClearFilters).toHaveBeenCalledTimes(1)
  })

  it('renders PendingLecturersPanel matching HTML mock: tools, grey bars, green/amber chips, empty states, errors, legend, and pagination', () => {
    const onRetry = vi.fn()
    const onClearAllFilters = vi.fn()
    const onPageChange = vi.fn()

    const { rerender } = render(
      <PendingLecturersPanel
        items={[
          {
            lecturerGuid: 'lec-1',
            lecturerName: 'HERBERT BULEGA',
            units: [
              {
                courseUnitGuid: 'u1',
                courseUnitCode: 'DSE2117',
                courseUnitName: 'Programming - Lab2',
                classTest: { uploadedCount: 30, requiredCount: 60 },
                coursework: { uploadedCount: 2, requiredCount: 2 },
                universityExam: [
                  {
                    part: 0,
                    levels: [
                      { level: 1, uploadedCount: 20, requiredCount: 10 },
                      { level: 2, uploadedCount: 0, requiredCount: 6 },
                    ],
                  },
                  {
                    part: 1,
                    levels: [{ level: 1, uploadedCount: 0, requiredCount: 2 }],
                  },
                ],
              },
            ],
          },
        ]}
        totalCount={25}
        pendingUnitCount={36}
        page={1}
        pageSize={10}
        searchInput=""
        typeFilter={undefined}
        hasActiveFilter={false}
        isLoading={false}
        isFetching={false}
        isError={false}
        error={null}
        onSearchInputChange={() => {}}
        onClearSearchImmediate={() => {}}
        onTypeFilterChange={() => {}}
        onClearAllFilters={onClearAllFilters}
        onPageChange={onPageChange}
        onRetry={onRetry}
      />,
    )

    expect(screen.getByPlaceholderText('Search lecturer or course unit')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/25 lecturers/)).toBeInTheDocument()
    expect(screen.getByText('Uploaded / required')).toBeInTheDocument()
    expect(screen.getByText('enough')).toBeInTheDocument()
    expect(screen.getByText('still needed')).toBeInTheDocument()

    const bar = screen.getByRole('button', { name: /HERBERT BULEGA/i })
    expect(screen.queryByText('DSE2117')).not.toBeInTheDocument()

    // Expanding shows units without calling any extra fetch/retry handler
    fireEvent.click(bar)
    expect(onRetry).not.toHaveBeenCalled()
    expect(screen.getByText('DSE2117')).toBeInTheDocument()
    expect(screen.getAllByText('Class test')).toHaveLength(3)
    expect(screen.getByText('30/60')).toHaveClass('bg-[#fef3c7]')
    expect(screen.getAllByText('Coursework')).toHaveLength(3)
    expect(screen.getByText('2/2')).toHaveClass('bg-[#dcfce7]')
    expect(screen.getByText('Theory')).toBeInTheDocument()
    expect(screen.getByText('Section A 20/10')).toHaveClass('bg-[#dcfce7]')
    expect(screen.getByText('Section B 0/6')).toHaveClass('bg-[#fef3c7]')
    expect(screen.getByText('Practical')).toBeInTheDocument()
    expect(screen.getByText('Section A 0/2')).toHaveClass('bg-[#fef3c7]')

    // Shared Pagination renders page summary, Go to input, and Next button (ceil(25 / 10) = 3)
    expect(screen.getByText(/Page 1 of 3\s*·\s*25 lecturers/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Next/i }))
    expect(onPageChange).toHaveBeenCalledWith(2)

    // Unfiltered empty state
    rerender(
      <PendingLecturersPanel
        items={[]}
        totalCount={0}
        pendingUnitCount={0}
        page={1}
        pageSize={10}
        searchInput=""
        typeFilter={undefined}
        hasActiveFilter={false}
        isLoading={false}
        isFetching={false}
        isError={false}
        error={null}
        onSearchInputChange={() => {}}
        onClearSearchImmediate={() => {}}
        onTypeFilterChange={() => {}}
        onClearAllFilters={onClearAllFilters}
        onPageChange={onPageChange}
        onRetry={onRetry}
      />,
    )
    expect(screen.getByText('All lecturers')).toBeInTheDocument()
    expect(screen.getByText('Nothing pending')).toBeInTheDocument()

    // Filtered empty state
    rerender(
      <PendingLecturersPanel
        items={[]}
        totalCount={0}
        pendingUnitCount={0}
        page={1}
        pageSize={10}
        searchInput="unknown"
        typeFilter={1}
        hasActiveFilter
        isLoading={false}
        isFetching={false}
        isError={false}
        error={null}
        onSearchInputChange={() => {}}
        onClearSearchImmediate={() => {}}
        onTypeFilterChange={() => {}}
        onClearAllFilters={onClearAllFilters}
        onPageChange={onPageChange}
        onRetry={onRetry}
      />,
    )
    expect(screen.getByText('No lecturers match')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(onClearAllFilters).toHaveBeenCalledTimes(1)

    // Error state with Try again button
    rerender(
      <PendingLecturersPanel
        items={[]}
        totalCount={0}
        pendingUnitCount={0}
        page={1}
        pageSize={10}
        searchInput=""
        typeFilter={undefined}
        hasActiveFilter={false}
        isLoading={false}
        isFetching={false}
        isError
        error={new Error('Could not check the questions. Please try again.')}
        onSearchInputChange={() => {}}
        onClearSearchImmediate={() => {}}
        onTypeFilterChange={() => {}}
        onClearAllFilters={onClearAllFilters}
        onPageChange={onPageChange}
        onRetry={onRetry}
      />,
    )
    expect(screen.getByText('Could not check the questions. Please try again.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Try again/i }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
