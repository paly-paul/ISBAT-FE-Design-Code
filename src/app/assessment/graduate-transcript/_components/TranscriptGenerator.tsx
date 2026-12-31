'use client'

import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { codeName } from '@/lib/codeName'
import { SearchSelect } from '@/components/SearchSelect'
import { ScrollTable } from '@/components/ScrollTable'
import { Pagination } from '@/components/Pagination'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { PageHelpButton } from '@/components/HelpPanel'
import {
  useDownloadGraduateTranscriptPdf,
  useGenerateGraduateTranscripts,
  useGraduateTranscriptCollectionList,
  useGraduateTranscriptPending,
  useGraduateTranscriptPendingMulti,
} from '@/hooks/assessment/useGraduateTranscript'
import { saveBlob } from '@/lib/xlsx'

// Shared by Graduate Transcript (graduate-transcript-page.md) and HEC
// Graduate Transcript (hec-graduate-transcript-page.md): same pending grid and
// batched, idempotent generate; only the intake / program group lists differ.
// The page passes those lists in.

export interface Option { value: string; label: string }

const MONTHS: Option[] = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  .map((label, i) => ({ value: String(i + 1), label }))
const YEARS: Option[] = Array.from({ length: 10 }, (_, i) => {
  const y = String(new Date().getFullYear() - 2 + i)
  return { value: y, label: y }
})

interface Props {
  title: string
  subtitle: string
  intakeOptions: Option[]
  intakesLoading: boolean
  programOptions: Option[]
  programsLoading: boolean
  programLabel?: string
  // Pre-select this intake (general page: the current one; HEC page: none).
  defaultIntakeGuid?: string
  isHecPending?: boolean
  pendingEmptyTitle?: string
  notice?: React.ReactNode
}

export function TranscriptGenerator(props: Props) {
  return (
    <Suspense fallback={null}>
      <TranscriptGeneratorContent {...props} />
    </Suspense>
  )
}

function TranscriptGeneratorContent({ title, subtitle, intakeOptions, intakesLoading, programOptions, programsLoading, programLabel = 'Programme', defaultIntakeGuid, isHecPending = false, pendingEmptyTitle, notice }: Props) {
  const permissions = usePagePermissions()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const urlTab = searchParams?.get('tab') === 'generated' ? 'generated' : 'pending'
  const urlMonth = Number(searchParams?.get('month') || '')
  const urlYear = Number(searchParams?.get('year') || '')

  const [intakeGuid, setIntakeGuid] = useState('')
  const [programFilters, setProgramFilters] = useState<string[]>([])
  const [openCol, setOpenCol] = useState<'program' | null>(null)
  const [examMonth, setExamMonth] = useState('')
  const [examYear, setExamYear] = useState('')
  const [activeTab, setActiveTab] = useState<'pending' | 'generated'>(() => urlTab)
  const [pendingPage, setPendingPage] = useState(1)
  const PENDING_PAGE_SIZE = 10
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [certMonth, setCertMonth] = useState<string>(() => (urlMonth >= 1 && urlMonth <= 12 ? String(urlMonth) : ''))
  const [certYear, setCertYear] = useState<string>(() => (urlYear >= 2000 ? String(urlYear) : ''))
  const [highlightedGuids, setHighlightedGuids] = useState<string[]>([])
  const [certPage, setCertPage] = useState(1)

  const syncUrlState = (nextTab: 'pending' | 'generated', nextMonth: string, nextYear: string) => {
    const qs = new URLSearchParams()
    if (nextTab === 'generated') {
      qs.set('tab', 'generated')
      if (nextMonth) qs.set('month', nextMonth)
      if (nextYear) qs.set('year', nextYear)
    }
    const query = qs.toString()
    const nextUrl = query ? `${pathname}?${query}` : pathname
    if (typeof window !== 'undefined') {
      window.history.replaceState(window.history.state, '', nextUrl)
    }
  }
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const notify = (kind: 'success' | 'error', title: string, subtitle?: string) => {
    if (kind === 'success') setSuccessPopup({ title, subtitle })
    else setFailurePopup({ title, subtitle })
  }

  const effectiveIntake = intakeGuid || defaultIntakeGuid || ''
  const singleProgram = programFilters.length === 1 ? programFilters[0] : ''
  const isMultiProgram = programFilters.length > 1
  const singlePendingQuery = useGraduateTranscriptPending(
    effectiveIntake || null,
    singleProgram || null,
    !isMultiProgram,
    isHecPending,
    pendingPage,
    PENDING_PAGE_SIZE,
  )
  const multiPendingQuery = useGraduateTranscriptPendingMulti(
    effectiveIntake || null,
    programFilters,
    isMultiProgram,
    isHecPending,
    pendingPage,
    PENDING_PAGE_SIZE,
  )
  const pendingQuery = isMultiProgram ? multiPendingQuery : singlePendingQuery
  const pagedPending = pendingQuery.data?.items ?? []
  const pendingTotalCount = pendingQuery.data?.totalCount ?? 0
  const pendingTotalPages = Math.max(1, Math.ceil(pendingTotalCount / PENDING_PAGE_SIZE))
  const safePendingPage = Math.min(pendingPage, pendingTotalPages)
  const generateMut = useGenerateGraduateTranscripts()

  const allSelected = pagedPending.length > 0 && pagedPending.every(s => selected.has(s.studentGuid))
  function toggleAll() {
    setSelected(prev => {
      const next = new Set(prev)
      if (allSelected) {
        pagedPending.forEach(s => next.delete(s.studentGuid))
      } else {
        pagedPending.forEach(s => next.add(s.studentGuid))
      }
      return next
    })
  }
  function toggleOne(guid: string) {
    setSelected(prev => { const next = new Set(prev); if (next.has(guid)) next.delete(guid); else next.add(guid); return next })
  }

  function handleGenerate() {
    if (!effectiveIntake || selected.size === 0) return
    if (!examMonth || !examYear) {
      setFailurePopup({ title: 'Selection Required', subtitle: 'Select the exam month and year to generate certificates.' })
      return
    }
    generateMut.mutate({
      academicIntakeGuid: effectiveIntake,
      examMonth: Number(examMonth),
      examYear: Number(examYear),
      studentGuids: Array.from(selected),
    }, {
      // Summary popup, not a per-student result list. The pending grid reloads
      // (the hook invalidates it), so generated students drop out.
      onSuccess: res => {
        setSuccessPopup({
          title: 'Certificates Generated!',
          subtitle: `${res.requested} requested · ${res.created} certificate${res.created === 1 ? '' : 's'} generated · ${res.refreshed} refreshed.`,
        })
        setCertMonth(examMonth)
        setCertYear(examYear)
        setHighlightedGuids(Array.isArray(res.transcriptGuids) ? res.transcriptGuids : [])
        setCertPage(1)
        setSelected(new Set())
        setActiveTab('generated')
        syncUrlState('generated', examMonth, examYear)
      },
      onError: (err: unknown) => setFailurePopup({
        title: 'Generation Failed',
        subtitle: (err as { message?: string } | null)?.message || 'Failed to generate certificates. Please try again.',
      }),
    })
  }

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">{title}</div>
          <div className="pg-sub">{subtitle}</div>
        </div>
        <div className="pg-actions flex items-center gap-2 flex-wrap">
          {permissions.get && (
            <Link href="/assessment/graduate-transcript/print" className="btn btn-neu">
              <i className="lni lni-printer"></i> Search &amp; Print
            </Link>
          )}
          {permissions.generate && activeTab === 'pending' && (
          <button className="btn btn-primary" onClick={handleGenerate} disabled={!effectiveIntake || selected.size === 0 || generateMut.isPending}>
            {generateMut.isPending ? <i className="lni lni-spinner-solid animate-spin"></i> : <i className="lni lni-certificate"></i>} Generate selected ({selected.size})
          </button>
          )}
          <PageHelpButton />
        </div>
      </div>

      {notice}

      {/* Tabs to switch clearly between Pending Generation and Generated Certificates */}
      <div className="flex items-center gap-2 mb-4 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => { setActiveTab('pending'); syncUrlState('pending', certMonth, certYear) }}
          className={`btn btn-sm ${activeTab === 'pending' ? 'btn-primary' : 'btn-neu'}`}
        >
          <i className="lni lni-users"></i>
          <span>Pending Generation</span>
          <span className={`ml-1 px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
            activeTab === 'pending' ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-700'
          }`}>
            {pendingTotalCount.toLocaleString()}
          </span>
        </button>
        <button
          type="button"
          onClick={() => { setActiveTab('generated'); syncUrlState('generated', certMonth, certYear) }}
          className={`btn btn-sm ${activeTab === 'generated' ? 'btn-primary' : 'btn-neu'}`}
        >
          <i className="lni lni-download"></i>
          <span>Generated Certificates (Download PDF)</span>
          {highlightedGuids.length > 0 && (
            <span className={`ml-1 px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
              activeTab === 'generated' ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-700'
            }`}>
              {highlightedGuids.length} new
            </span>
          )}
        </button>
      </div>

      {activeTab === 'pending' && (
      <div className="card mb-5">
        <div className="p-4 border-b border-slate-100 grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="fg mb-0">
            <label className="lbl">Academic Intake <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={intakesLoading ? 'Loading…' : 'Select intake'}
              value={effectiveIntake}
              onChange={v => { setIntakeGuid(v); setPendingPage(1); setSelected(new Set()) }}
              disabled={intakesLoading}
              options={intakeOptions}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">{programLabel}</label>
            <SearchSelect
              placeholder={isMultiProgram ? `${programFilters.length} selected` : 'All'}
              value={singleProgram}
              onChange={v => { setProgramFilters(v ? [v] : []); setPendingPage(1); setSelected(new Set()) }}
              disabled={programsLoading}
              options={[{ value: '', label: 'All' }, ...programOptions]}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Exam Month <span className="text-red-500">*</span></label>
            <SearchSelect placeholder="Select month" value={examMonth} onChange={setExamMonth} options={MONTHS} />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Exam Year <span className="text-red-500">*</span></label>
            <SearchSelect placeholder="Select year" value={examYear} onChange={setExamYear} options={YEARS} />
          </div>
        </div>

        <ScrollTable
          filters={{ program: programFilters }}
          onResetFilters={() => { setProgramFilters([]); setPendingPage(1); setSelected(new Set()) }}
        >
          <table>
            <thead>
              <tr>
                <th className="w-12 text-center">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} disabled={!pagedPending.length} aria-label="Select all" />
                </th>
                <th>Student No</th>
                <th>Student Name</th>
                <GuidColumnFilter
                  label={programLabel}
                  options={programOptions}
                  isOpen={openCol === 'program'}
                  activeFilter={programFilters}
                  onToggle={e => { e.stopPropagation(); setOpenCol(c => c === 'program' ? null : 'program') }}
                  onSelect={vals => { setProgramFilters(vals); setPendingPage(1); setSelected(new Set()); setOpenCol(null) }}
                  onClear={() => { setProgramFilters([]); setPendingPage(1); setSelected(new Set()); setOpenCol(null) }}
                  onClose={() => setOpenCol(null)}
                  isLoading={programsLoading}
                />
              </tr>
            </thead>
            <tbody>
              {!effectiveIntake ? (
                <EmptyState colSpan={4} title="Select an academic intake to view students pending a certificate." />
              ) : pendingQuery.isLoading ? (
                <TableLoadingState colSpan={4} title="Loading pending students..." />
              ) : pendingQuery.isError ? (
                <tr><td colSpan={4} className="text-center py-8 text-sm">
                  <span style={{ color: 'var(--red)' }}>{(pendingQuery.error as { message?: string } | null)?.message || 'Could not load pending students.'}</span>{' '}
                  <button className="btn btn-neu btn-sm ml-2" onClick={() => pendingQuery.refetch()}><i className="lni lni-reload"></i> Retry</button>
                </td></tr>
              ) : pagedPending.length === 0 ? (
                <EmptyState colSpan={4} title={pendingEmptyTitle || 'No students are pending a certificate for this selection.'} />
              ) : (
                pagedPending.map(s => (
                  <tr key={s.studentGuid} className={selected.has(s.studentGuid) ? 'bg-indigo-50/30' : ''}>
                    <td className="text-center">
                      <input type="checkbox" checked={selected.has(s.studentGuid)} onChange={() => toggleOne(s.studentGuid)} aria-label={`Select ${s.studentName ?? s.studentNumber}`} />
                    </td>
                    <td className="font-mono text-slate-700">{s.studentNumber ?? '—'}</td>
                    <td className="font-medium text-slate-800">{s.studentName ?? '—'}</td>
                    <td className="text-sm text-slate-500">{codeName(s.programCode, s.programName) || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ScrollTable>
        <Pagination
          page={safePendingPage}
          totalPages={pendingTotalPages}
          totalCount={pendingTotalCount}
          itemLabel="students"
          onPageChange={setPendingPage}
        />
      </div>
      )}

      <div className={activeTab === 'generated' ? '' : 'hidden'}>
        <GeneratedCertificates
          onNotify={notify}
          canDownload={Boolean(permissions.download ?? permissions.get ?? true)}
          certMonth={certMonth}
          certYear={certYear}
          onBatchFilterChange={(m, y) => {
            setCertMonth(m)
            setCertYear(y)
            setCertPage(1)
            syncUrlState('generated', m, y)
          }}
          highlightedGuids={highlightedGuids}
          page={certPage}
          onPageChange={setCertPage}
        />
      </div>

      {successPopup && (
        <SuccessPopupModal
          title={successPopup.title}
          subtitle={successPopup.subtitle}
          onClose={() => setSuccessPopup(null)}
        />
      )}
      {failurePopup && (
        <FailurePopupModal
          title={failurePopup.title}
          subtitle={failurePopup.subtitle}
          onClose={() => setFailurePopup(null)}
        />
      )}
    </div>
  )
}

// Uses the paged /collection/list endpoint (supporting optional examMonth,
// examYear, and searchTerm) so generated certificates show immediately without
// requiring a 3+ character search, and newly generated rows are highlighted.
function GeneratedCertificates({
  onNotify,
  canDownload,
  certMonth,
  certYear,
  onBatchFilterChange,
  highlightedGuids,
  page,
  onPageChange,
}: {
  onNotify: (kind: 'success' | 'error', title: string, subtitle?: string) => void
  canDownload: boolean
  certMonth: string
  certYear: string
  onBatchFilterChange: (month: string, year: string) => void
  highlightedGuids: string[]
  page: number
  onPageChange: (page: number) => void
}) {
  const PAGE_SIZE = 10
  const [input, setInput] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => {
    const t = setTimeout(() => {
      const next = input.trim()
      if (next === term) return
      setTerm(next)
      onPageChange(1)
    }, 400)
    return () => clearTimeout(t)
  }, [input, term, onPageChange])

  const parsedMonth = certMonth ? Number(certMonth) : undefined
  const parsedYear = certYear ? Number(certYear) : undefined

  const listQuery = useGraduateTranscriptCollectionList({
    page,
    pageSize: PAGE_SIZE,
    searchTerm: term || undefined,
    examMonth: parsedMonth,
    examYear: parsedYear,
  })
  const results = listQuery.data?.items ?? []
  const totalCount = listQuery.data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  const safePage = Math.min(listQuery.data?.pageNumber ?? page, totalPages)
  const highlightedSet = new Set(highlightedGuids)

  const pdfMut = useDownloadGraduateTranscriptPdf()
  const [downloading, setDownloading] = useState<string | null>(null)

  function download(transcriptGuid: string, name: string | null) {
    setDownloading(transcriptGuid)
    pdfMut.mutate(transcriptGuid, {
      onSuccess: ({ blob, filename }) => saveBlob(blob, filename ?? `Graduate_Transcript_${name ?? transcriptGuid}.pdf`),
      onError: err => onNotify('error', 'Download Failed', (err as { message?: string } | null)?.message || 'Could not download the certificate.'),
      onSettled: () => setDownloading(null),
    })
  }

  const batchLabel = [
    parsedMonth ? (MONTHS[parsedMonth - 1]?.label ?? String(parsedMonth)) : null,
    parsedYear ? String(parsedYear) : null,
  ].filter(Boolean).join(' ') || null

  return (
    <div className="card">
      <div className="card-hdr flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="card-title"><span className="ctitle-icon"><i className="lni lni-download"></i></span> Generated certificates</div>
          {totalCount > 0 && <span className="badge badge-grey text-xs tabular-nums">{totalCount.toLocaleString()}</span>}
          {batchLabel && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              Batch: {batchLabel}
              <button
                type="button"
                aria-label="Clear batch filter"
                className="hover:text-emerald-950 font-bold leading-none"
                onClick={() => onBatchFilterChange('', '')}
              >
                &times;
              </button>
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="w-36">
            <SearchSelect
              placeholder="All Months"
              value={certMonth}
              onChange={m => onBatchFilterChange(m, certYear)}
              options={[{ value: '', label: 'All Months' }, ...MONTHS]}
            />
          </div>
          <div className="w-28">
            <SearchSelect
              placeholder="All Years"
              value={certYear}
              onChange={y => onBatchFilterChange(certMonth, y)}
              options={[{ value: '', label: 'All Years' }, ...YEARS]}
            />
          </div>
          <div className="inp-wrap w-64">
            <i className="lni lni-search-alt inp-icon"></i>
            <input className="ctrl" placeholder="Search student number or name..." maxLength={100} value={input} onChange={e => setInput(e.target.value)} />
          </div>
        </div>
      </div>
      <ScrollTable>
        <table>
          <thead>
            <tr>
              <th style={{ width: 150 }}></th>
              <th>Student No</th>
              <th>Student Name</th>
              <th>Programme</th>
            </tr>
          </thead>
          <tbody style={{ opacity: listQuery.isFetching && !listQuery.isLoading ? 0.6 : 1 }}>
            {listQuery.isLoading ? (
              <TableLoadingState colSpan={4} title="Loading generated certificates…" />
            ) : listQuery.isError ? (
              <tr><td colSpan={4} className="text-center py-6 text-sm" style={{ color: 'var(--red)' }}>
                {(listQuery.error as { message?: string } | null)?.message || 'Could not load generated certificates.'}
              </td></tr>
            ) : results.length === 0 ? (
              <EmptyState
                colSpan={4}
                title={term || batchLabel ? 'No generated certificate matches the current filter.' : 'No generated certificates found.'}
                hasFilters={Boolean(term || batchLabel)}
                onClearFilters={() => { setInput(''); setTerm(''); onBatchFilterChange('', '') }}
              />
            ) : (
              results.map(r => {
                const isJustGenerated = highlightedSet.has(r.transcriptGuid)
                return (
                <tr key={r.transcriptGuid} className={isJustGenerated ? 'bg-emerald-50/70' : undefined}>
                  <td>
                    {canDownload ? (
                      <button className="btn btn-neu btn-sm" onClick={() => download(r.transcriptGuid, r.studentNumber)} disabled={downloading === r.transcriptGuid}>
                        {downloading === r.transcriptGuid ? <i className="lni lni-spinner-solid animate-spin"></i> : <i className="lni lni-download"></i>} Certificate PDF
                      </button>
                    ) : null}
                  </td>
                  <td className="font-mono text-slate-700">{r.studentNumber ?? '—'}</td>
                  <td className="font-medium text-slate-800">
                    <span>{r.studentName ?? '—'}</span>
                    {isJustGenerated && (
                      <span className="badge badge-green ml-2 text-[10px]">New</span>
                    )}
                  </td>
                  <td className="text-sm text-slate-500">{codeName(r.programCode, r.programName) || '—'}</td>
                </tr>
                )
              })
            )}
          </tbody>
        </table>
      </ScrollTable>
      <Pagination
        page={safePage}
        totalPages={totalPages}
        totalCount={totalCount}
        itemLabel="certificates"
        onPageChange={onPageChange}
      />
    </div>
  )
}
