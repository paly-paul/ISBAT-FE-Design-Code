'use client'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { SearchSelect } from '@/components/SearchSelect'
import { TableSearch } from '@/components/TableSearch'
import { ScrollTable } from '@/components/ScrollTable'
import { Pagination } from '@/components/Pagination'
import { LoadingState } from '@/components/TableLoadingState'
import { formatDate } from '@/lib/date'
import type { SemesterProgressStatus, StructureBatch } from '@/lib/api/academic/structureExplorer'
import {
  useStructureBatch, useStructureBatches, useStructureCourseUnit, useStructureCourseUnits,
  useStructureLecturer, useStructureLecturers, useStructureProgram, useStructurePrograms,
} from '@/hooks/academic/useStructureExplorer'

// Academic Structure Explorer (pages/academic/academic-structure-explorer-page.md).
// Pick what to find by (program, course unit, batch, lecturer), pick an item
// on the left, and its detail shows on the right. Read-only, current intake
// only. Names in a detail view link on to their own view where the API
// gives the GUID to open it.

type Lens = 'program' | 'unit' | 'batch' | 'lecturer'
// One step of the breadcrumb trail: an item the user came from by a link.
interface Crumb { lens: Lens; guid: string; term: number }

const LENS_OPTIONS = [
  { value: 'program', label: 'Program' },
  { value: 'unit', label: 'Course unit' },
  { value: 'batch', label: 'Batch' },
  { value: 'lecturer', label: 'Lecturer' },
]

const PLACEHOLDERS: Record<Lens, string> = {
  program: 'Search programs', unit: 'Search course units', batch: 'Search batches', lecturer: 'Search lecturers',
}
const NOUNS: Record<Lens, [string, string]> = {
  program: ['program', 'programs'], unit: ['course unit', 'course units'], batch: ['batch', 'batches'], lecturer: ['lecturer', 'lecturers'],
}

const PAGE_SIZE = 10
const TERMS = [1, 2]

const STATUS_BADGE: Record<SemesterProgressStatus, string> = { Completed: 'badge badge-green', Current: 'badge badge-blue', 'Not Started': 'badge badge-grey' }
const DOT_CLASS: Record<SemesterProgressStatus, string> = { Completed: 'is-completed', Current: 'is-current', 'Not Started': 'is-upcoming' }

interface ListItem { key: string; code: string; title: string; sub: string; meta: string }

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

function errorText(e: unknown, fallback: string): string {
  return (e as Error)?.message || fallback
}

const dash = (v: string | null | undefined) => (v && v.trim() ? v : '—')
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export default function StructureExplorerPage() {
  const [lens, setLens] = useState<Lens>('program')
  const [query, setQuery] = useState('')
  const debounced = useDebounced(query.trim(), 300)
  // Enter searches at once (skips the debounce) and then opens the best
  // match on the right — see the effect below the list.
  const [submitted, setSubmitted] = useState('')
  const [openOnResult, setOpenOnResult] = useState<string | null>(null)
  // Clearing the box (or switching lens) applies at once, not 300ms later.
  const search = !query.trim() ? '' : submitted === query.trim() ? submitted : debounced
  const [page, setPage] = useState(1)
  const [term, setTerm] = useState(1)
  const [selected, setSelected] = useState<Record<Lens, string | null>>({ program: null, unit: null, batch: null, lecturer: null })
  // Items left by following a link in a detail view, oldest first. A fresh
  // pick (list, Enter, or changing "Find by") starts a new trail.
  const [trail, setTrail] = useState<Crumb[]>([])

  function switchLens(l: Lens) { setLens(l); setQuery(''); setPage(1); setOpenOnResult(null) }
  function changeQuery(v: string) { setQuery(v); setPage(1); setOpenOnResult(null) }
  function pick(l: Lens, guid: string) { setSelected(s => ({ ...s, [l]: guid })) }

  // Once the layout has stacked (narrow screens), the detail sits below the
  // list — bring it into view when an item is picked from the list.
  const layoutRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const hdrRef = useRef<HTMLDivElement>(null)

  // The two panels run down to 10px above the window's bottom edge. Where
  // they start depends on the header (its text can wrap) and the page's
  // responsive top padding, so measure it rather than guess a fixed offset;
  // the CSS reads it as --se-top.
  useLayoutEffect(() => {
    const el = layoutRef.current
    if (!el) return
    function update() {
      if (el) el.style.setProperty('--se-top', `${el.getBoundingClientRect().top + window.scrollY}px`)
    }
    update()
    const ro = new ResizeObserver(update)
    if (hdrRef.current) ro.observe(hdrRef.current)
    window.addEventListener('resize', update)
    return () => { ro.disconnect(); window.removeEventListener('resize', update) }
  }, [])
  function pickFromList(guid: string) {
    pick(lens, guid)
    setTrail([])
    if (layoutRef.current && getComputedStyle(layoutRef.current).flexDirection === 'column') {
      requestAnimationFrame(() => mainRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }

  // Jump to another view (from any link in a detail view). The item being
  // left joins the breadcrumb trail.
  function follow(l: Lens, g: string) {
    const from = selected[lens]
    if (l === lens && g === from) return
    // Linking to an item already in the trail goes back to it instead of
    // adding it again (Program › Course unit › the same Program).
    const seen = trail.findIndex(c => c.lens === l && c.guid === g)
    if (seen >= 0) { backTo(seen); return }
    if (from) setTrail(t => [...t, { lens, guid: from, term }])
    switchLens(l)
    pick(l, g)
  }
  const go: Go = {
    prog: g => follow('program', g),
    unit: g => follow('unit', g),
    batch: g => follow('batch', g),
  }
  // Back to a step in the trail; the steps after it are dropped.
  function backTo(i: number) {
    const c = trail[i]
    switchLens(c.lens)
    pick(c.lens, c.guid)
    if (c.lens === 'lecturer') setTerm(c.term)
    setTrail(t => t.slice(0, i))
  }

  // ── Left list ──────────────────────────────────────────────────────────
  // Nothing is listed until the user searches — no list call on load.
  const typed = query.trim()
  const searching = !!search
  const programsQ = useStructurePrograms(search, searching && lens === 'program')
  const unitsQ = useStructureCourseUnits(page, PAGE_SIZE, search, searching && lens === 'unit')
  const batchesQ = useStructureBatches(page, PAGE_SIZE, search, searching && lens === 'batch')
  const lecturersQ = useStructureLecturers(term, search, searching && lens === 'lecturer')

  let listQ: { isLoading: boolean; isFetching: boolean; isError: boolean; error: unknown }
  let items: ListItem[] = []
  let totalCount: number | null = null
  if (lens === 'program') {
    listQ = programsQ
    items = (programsQ.data ?? []).map(p => ({ key: p.programGuid, code: p.programCode, title: p.programName, sub: `${p.programCode} · ${dash(p.facultyName)}`, meta: '' }))
  } else if (lens === 'unit') {
    listQ = unitsQ
    totalCount = unitsQ.data?.totalCount ?? 0
    items = (unitsQ.data?.items ?? []).map(u => ({ key: u.courseUnitGuid, code: u.courseUnitCode, title: u.courseUnitName, sub: u.courseUnitCode, meta: plural(u.credits, 'credit') }))
  } else if (lens === 'batch') {
    listQ = batchesQ
    totalCount = batchesQ.data?.totalCount ?? 0
    items = (batchesQ.data?.items ?? []).map(b => ({ key: b.batchGuid, code: b.batchCode, title: b.batchCode, sub: `${b.programCode} · ${b.intakeLabel} intake`, meta: b.batchTime }))
  } else {
    listQ = lecturersQ
    items = (lecturersQ.data ?? []).map(l => ({ key: l.lecturerGuid, code: '', title: dash(l.lecturerName), sub: '', meta: `Load ${l.totalLoad}` }))
  }
  const count = totalCount ?? items.length
  // Still typing, or the request is running: the list on hand isn't for what's
  // in the box yet.
  const listLoading = searching && (typed !== search || listQ.isLoading)

  // After Enter: once this term's results are in (not a previous term's
  // results kept on screen while fetching), open the exact code/name match,
  // else the first result. No results → nothing opens.
  const enterReady = openOnResult != null && search === openOnResult && !listQ.isFetching && !listQ.isLoading
  const enterTarget = !enterReady || listQ.isError ? null : (() => {
    const t = openOnResult.toLowerCase()
    return (items.find(it => it.code.toLowerCase() === t || it.title.toLowerCase() === t) ?? items[0])?.key ?? null
  })()
  useEffect(() => {
    if (!enterReady) return
    setOpenOnResult(null)
    if (enterTarget) pickFromList(enterTarget)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enterReady, enterTarget])

  function submitSearch() {
    if (!query.trim()) return
    setSubmitted(query.trim())
    setOpenOnResult(query.trim())
  }
  const [one, many] = NOUNS[lens]
  const current = selected[lens]

  return (
    <div className="page active se-page">
      <div ref={hdrRef} className="pg-hdr">
        <div>
          <div className="pg-title">Academic structure explorer</div>
          <div className="pg-sub">Choose what to find by, pick an item, and everything linked to it in the current intake shows on the right.</div>
        </div>
      </div>

      <div ref={layoutRef} className="se-layout">
        {/* ── Left: find by + list ── */}
        <aside className="card se-aside">
          <div className="flex flex-col gap-1.5">
            <label className="se-lbl">Find by</label>
            <SearchSelect
              options={LENS_OPTIONS}
              value={lens}
              onChange={v => { if (v) { switchLens(v as Lens); setTrail([]) } }}
              placeholder="Program"
            />
          </div>
          {lens === 'lecturer' && (
            <div role="group" aria-label="Term" className="flex gap-2">
              {TERMS.map(t => (
                <button key={t} type="button" className="se-step" aria-pressed={term === t} onClick={() => setTerm(t)}>
                  <span className="font-semibold">Term {t}</span>
                </button>
              ))}
            </div>
          )}
          <TableSearch
            value={query}
            onChange={changeQuery}
            onClear={() => changeQuery('')}
            onEnter={submitSearch}
            placeholder={PLACEHOLDERS[lens]}
            ariaLabel={PLACEHOLDERS[lens]}
          />
          {searching && !listLoading && !listQ.isError && <div className="se-k">{plural(count, one, many)}</div>}
          <div className="se-list">
            {!typed ? (
              <p className="se-muted" style={{ margin: '8px 0' }}>Search to find {many} in the current intake. Press Enter to open the top match.</p>
            ) : !searching || listLoading ? (
              <LoadingState title={`Loading ${many}…`} style={{ padding: '32px 8px' }} />
            ) : listQ.isError ? (
              <p style={{ margin: '8px 0', color: 'var(--red)' }}>{errorText(listQ.error, `Could not load ${many}.`)}</p>
            ) : items.length === 0 ? (
              <p className="se-muted" style={{ margin: '8px 0' }}>Nothing matches “{search}”.</p>
            ) : items.map(it => (
              <button key={it.key} type="button" className="se-li" aria-pressed={it.key === current} onClick={() => pickFromList(it.key)}>
                <span className="flex flex-col gap-0.5 min-w-0">
                  <span className="font-semibold">{it.title}</span>
                  {it.sub && <span className="se-k">{it.sub}</span>}
                </span>
                {it.meta && <span className="se-k whitespace-nowrap">{it.meta}</span>}
              </button>
            ))}
          </div>
          {searching && totalCount != null && !listLoading && !listQ.isError && (
            <Pagination page={page} totalPages={Math.max(1, Math.ceil(totalCount / PAGE_SIZE))} totalCount={totalCount} itemLabel={many} onPageChange={setPage} />
          )}
        </aside>

        {/* ── Right: the picked item ── */}
        <section ref={mainRef} className="se-main">
          {current && trail.length > 0 && (
            <nav aria-label="Breadcrumb" className="se-crumbs">
              <button type="button" className="se-back" onClick={() => backTo(trail.length - 1)}>
                <i className="lni lni-arrow-left" aria-hidden="true" /> Back
              </button>
              <ol>
                {trail.map((c, i) => (
                  <li key={`${i}-${c.lens}-${c.guid}`}>
                    <button type="button" className="se-crumb" onClick={() => backTo(i)}>
                      <CrumbLabel lens={c.lens} guid={c.guid} term={c.term} />
                    </button>
                    <i className="lni lni-chevron-right se-crumb-sep" aria-hidden="true" />
                  </li>
                ))}
                <li>
                  <span className="se-crumb is-current" aria-current="page">
                    <CrumbLabel lens={lens} guid={current} term={term} />
                  </span>
                </li>
              </ol>
            </nav>
          )}
          {!current ? (
            <Placeholder icon="lni-pointer-left">Search for a {one} on the left and pick it to see everything linked to it.</Placeholder>
          ) : lens === 'program' ? (
            <ProgramView key={current} guid={current} go={go} />
          ) : lens === 'unit' ? (
            <UnitView key={current} guid={current} go={go} />
          ) : lens === 'batch' ? (
            <BatchView key={current} guid={current} />
          ) : (
            <LecturerView key={current} guid={current} term={term} go={go} />
          )}
        </section>
      </div>
    </div>
  )
}

interface Go {
  prog: (guid: string) => void
  unit: (guid: string) => void
  batch: (guid: string) => void
}

// A breadcrumb step's label: the item's type and its code (or a lecturer's
// name), read from the detail already loaded for it — no extra request.
const CRUMB_NOUN: Record<Lens, string> = { program: 'Program', unit: 'Course unit', batch: 'Batch', lecturer: 'Lecturer' }
function CrumbLabel({ lens, guid, term }: Crumb) {
  const prog = useStructureProgram(lens === 'program' ? guid : null)
  const unit = useStructureCourseUnit(lens === 'unit' ? guid : null)
  const batch = useStructureBatch(lens === 'batch' ? guid : null)
  const lect = useStructureLecturer(lens === 'lecturer' ? guid : null, term)
  const name =
    lens === 'program' ? prog.data?.programCode
    : lens === 'unit' ? unit.data?.courseUnitCode
    : lens === 'batch' ? batch.data?.batchCode
    : lect.data?.lecturerName
  return (
    <>
      <span className="se-crumb-k">{CRUMB_NOUN[lens]}</span>
      <span className="se-crumb-v">{name || '…'}</span>
    </>
  )
}

function Tag({ children }: { children: ReactNode }) {
  return <span className="se-tag">{children}</span>
}

function Stat({ label, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div>
      <div className="se-k">{label}</div>
      <div className={mono ? 'se-v font-mono' : 'se-v'} style={mono ? { fontSize: 15, fontWeight: 500 } : undefined}>{value}</div>
    </div>
  )
}

function Placeholder({ icon, error, children }: { icon: string; error?: boolean; children: ReactNode }) {
  return (
    <div className="card se-card items-center justify-center text-center" style={{ minHeight: 240, gap: 10, color: error ? 'var(--red)' : 'var(--g500)' }}>
      <i className={`lni ${icon}`} aria-hidden="true" style={{ fontSize: 28 }} />
      <div>{children}</div>
    </div>
  )
}

// Loading / error state for a detail query; null once the data is in.
function detailState(q: { isLoading: boolean; isError: boolean; error: unknown }, what: string): ReactNode {
  if (q.isLoading) return <div className="card se-card"><LoadingState title={`Loading the ${what}…`} /></div>
  if (q.isError) return <Placeholder icon="lni-warning" error>{errorText(q.error, `Could not load this ${what}.`)}</Placeholder>
  return null
}

function SectionCard({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="card se-card" style={{ padding: 20, gap: 14 }}>
      <div className="flex flex-wrap items-center gap-2.5">
        <h3 className="se-h3">{title}</h3>
        {note && <span className="se-muted">{note}</span>}
      </div>
      {children}
    </div>
  )
}

function EmptyLine({ children }: { children: ReactNode }) {
  return <p className="se-muted" style={{ margin: 0 }}>{children}</p>
}

function BatchStatusBadge({ status }: { status: string }) {
  return <span className={status === 'Active' ? 'badge badge-green' : 'badge badge-grey'}>{dash(status)}</span>
}

// Current-intake batches table (program detail).
function BatchesTable({ batches, go }: { batches: StructureBatch[]; go: Go }) {
  return (
    <ScrollTable className="no-sticky-col se-tbl se-tbl-lg" hideArrows>
      <table>
        <thead>
          <tr>
            <th style={{ width: '18%' }}>Batch</th>
            <th style={{ width: '15%' }}>Intake</th>
            <th style={{ width: '16%' }}>Specialization</th>
            <th style={{ width: '25%' }}>Current semester</th>
            <th style={{ width: '12%' }}>Batch time</th>
            <th style={{ width: '14%' }}>Status</th>
          </tr>
        </thead>
        <tbody>
          {batches.map(b => (
            <tr key={b.batchGuid}>
              <td><button type="button" className="se-link font-mono" onClick={() => go.batch(b.batchGuid)}>{b.batchCode}</button></td>
              <td>{dash(b.intakeLabel)}</td>
              <td>{dash(b.specializationName)}</td>
              <td>{dash(b.currentSemesterName)}</td>
              <td>{dash(b.batchTime)}</td>
              <td><BatchStatusBadge status={b.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  )
}

// ── Program view ───────────────────────────────────────────────────────────
function ProgramView({ guid, go }: { guid: string; go: Go }) {
  const q = useStructureProgram(guid)
  const [step, setStep] = useState('all')
  const state = detailState(q, 'program')
  if (state || !q.data) return state
  const p = q.data

  const unitCount = p.semesters.reduce((a, s) => a + s.courseUnits.length, 0)
  const active = p.semesters.some(s => s.semesterGuid === step) ? step : 'all'
  const shown = active === 'all' ? p.semesters : p.semesters.filter(s => s.semesterGuid === active)

  return (
    <>
      <div className="card se-card">
        <div className="flex flex-col gap-1.5">
          <div><Tag>{p.programCode}</Tag></div>
          <h2 className="se-h2">{p.programName}</h2>
        </div>
        <div className="flex flex-wrap" style={{ gap: '16px 40px' }}>
          <Stat label="Faculty" value={dash(p.facultyName)} />
          <Stat label="Duration" value={plural(p.durationYears, 'year')} />
          <Stat label="Semesters" value={p.semesterCount} />
          <Stat label="Course units" value={unitCount} />
        </div>
      </div>

      {p.semesters.length > 0 && (
        <div role="group" aria-label="Semester filter" className="flex flex-wrap gap-2">
          <button type="button" className="se-step" aria-pressed={active === 'all'} onClick={() => setStep('all')}>
            <span className="font-semibold">All</span>
            <span className="se-k">{plural(p.semesters.length, 'semester')}</span>
          </button>
          {p.semesters.map(s => (
            <button key={s.semesterGuid} type="button" className="se-step" aria-pressed={active === s.semesterGuid} onClick={() => setStep(s.semesterGuid)}>
              <span className="font-semibold">{s.semesterName}</span>
              <span className="se-k">{plural(s.courseUnits.length, 'unit')}</span>
            </button>
          ))}
        </div>
      )}

      {p.semesters.length === 0 && <EmptyLine>No semesters are set up for this program.</EmptyLine>}

      {shown.map(s => (
        <SectionCard key={s.semesterGuid} title={s.semesterName} note={`Year ${s.yearNumber} · ${plural(s.courseUnits.length, 'course unit')}`}>
          {s.courseUnits.length === 0 ? <EmptyLine>No course units are allocated to this semester.</EmptyLine> : (
            <ScrollTable className="no-sticky-col se-tbl se-tbl-lg" hideArrows>
              <table>
                <thead>
                  <tr>
                    <th style={{ width: '14%' }}>Code</th>
                    <th style={{ width: '38%' }}>Course unit</th>
                    <th style={{ width: '10%' }}>Credits</th>
                    <th style={{ width: '14%' }}>Type</th>
                    <th style={{ width: '14%' }}>Category</th>
                    <th style={{ width: '10%' }}>Elective</th>
                  </tr>
                </thead>
                <tbody>
                  {s.courseUnits.map(u => (
                    <tr key={u.programUnitGuid}>
                      <td className="font-mono">{u.courseUnitCode}</td>
                      <td><button type="button" className="se-link" onClick={() => go.unit(u.courseUnitGuid)}>{u.courseUnitName}</button></td>
                      <td>{u.credits}</td>
                      <td>{dash(u.unitType)}</td>
                      <td>{dash(u.unitCategory)}</td>
                      <td>{u.isElective ? 'Yes' : 'No'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
          )}
        </SectionCard>
      ))}

      <SectionCard title="Current intake batches" note={plural(p.currentIntakeBatches.length, 'batch', 'batches')}>
        {p.currentIntakeBatches.length === 0
          ? <EmptyLine>No batches of this program are running in the current intake.</EmptyLine>
          : <BatchesTable batches={p.currentIntakeBatches} go={go} />}
      </SectionCard>

      <SectionCard title="Fee codes" note={plural(p.feeCodes.length, 'fee code')}>
        {p.feeCodes.length === 0 ? <EmptyLine>No fee codes are set up for this program.</EmptyLine> : (
          <ScrollTable className="no-sticky-col se-tbl se-tbl-md" hideArrows>
            <table>
              <thead>
                <tr>
                  <th style={{ width: '30%' }}>Fee code</th>
                  <th style={{ width: '40%' }}>Description</th>
                  <th style={{ width: '15%' }}>Student type</th>
                  <th style={{ width: '15%' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {p.feeCodes.map(f => (
                  <tr key={f.feeHdGuid}>
                    <td className="font-mono">{dash(f.feeCode)}</td>
                    <td>{dash(f.feeDescription)}</td>
                    <td>{f.isLocal ? 'Local' : 'Foreign'}</td>
                    <td><span className={f.isActive ? 'badge badge-green' : 'badge badge-grey'}>{f.isActive ? 'Active' : 'Inactive'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        )}
      </SectionCard>
    </>
  )
}

// ── Course unit view ───────────────────────────────────────────────────────
function UnitView({ guid, go }: { guid: string; go: Go }) {
  const q = useStructureCourseUnit(guid)
  const [filter, setFilter] = useState('')
  const state = detailState(q, 'course unit')
  if (state || !q.data) return state
  const u = q.data

  const fq = filter.trim().toLowerCase()
  const rows = u.programs.filter(p => !fq || `${p.programCode} ${p.programName} ${p.facultyName ?? ''}`.toLowerCase().includes(fq))

  return (
    <>
      <div className="card se-card">
        <div className="flex flex-col gap-1.5">
          <div><Tag>{u.courseUnitCode}</Tag></div>
          <h2 className="se-h2">{u.courseUnitName}</h2>
        </div>
        <div className="flex flex-wrap" style={{ gap: '16px 40px' }}>
          <Stat label="Credits" value={u.credits} />
          <Stat label="Programs" value={u.programs.length} />
        </div>
      </div>

      <div className="flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-baseline gap-2.5">
          <span className="font-semibold" style={{ fontSize: 16 }}>Taught in {plural(u.programs.length, 'program')}</span>
          {fq && <span className="se-k">Showing {rows.length} of {u.programs.length}</span>}
        </div>
        {u.programs.length > 0 && (
          <TableSearch
            className="se-filter"
            value={filter}
            onChange={setFilter}
            onClear={() => setFilter('')}
            placeholder="Filter programs or faculty"
            ariaLabel="Filter programs"
          />
        )}
      </div>

      {u.programs.length === 0 && <EmptyLine>This course unit isn’t allocated to any program.</EmptyLine>}
      {u.programs.length > 0 && rows.length === 0 && <EmptyLine>No program matches “{filter}”.</EmptyLine>}

      {rows.length > 0 && (
        <ScrollTable className="no-sticky-col se-tbl se-tbl-md" hideArrows>
          <table>
            <thead>
              <tr>
                <th style={{ width: '44%' }}>Program</th>
                <th style={{ width: '24%' }}>Semesters</th>
                <th style={{ width: '32%' }}>Current intake batches</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(p => (
                <tr key={p.programGuid}>
                  <td>
                    <div className="flex flex-wrap items-center gap-2">
                      <Tag>{p.programCode}</Tag>
                      <button type="button" className="se-link" onClick={() => go.prog(p.programGuid)}>{p.programName}</button>
                    </div>
                    <div className="se-k" style={{ marginTop: 4 }}>{dash(p.facultyName)}</div>
                  </td>
                  <td>{p.semesterNames.length ? <div className="flex flex-col gap-1">{p.semesterNames.map(n => <span key={n}>{n}</span>)}</div> : '—'}</td>
                  <td>
                    {p.currentIntakeBatches.length ? (
                      <div className="flex flex-col gap-1.5">
                        {p.currentIntakeBatches.map(b => (
                          <div key={b.batchGuid} className="flex flex-col">
                            <button type="button" className="se-link font-mono" onClick={() => go.batch(b.batchGuid)}>{b.batchCode}</button>
                            {b.currentSemesterName && <span className="se-k">{b.currentSemesterName}</span>}
                          </div>
                        ))}
                      </div>
                    ) : <span className="se-muted">None this intake</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      )}
    </>
  )
}

// ── Batch view ─────────────────────────────────────────────────────────────
function BatchView({ guid }: { guid: string }) {
  const q = useStructureBatch(guid)
  const state = detailState(q, 'batch')
  if (state || !q.data) return state
  const b = q.data

  const progress = b.semesterProgress
  const done = progress.filter(s => s.status === 'Completed').length
  const pct = progress.length ? Math.round((100 * done) / progress.length) : 0

  return (
    <>
      <div className="card se-card">
        <div className="flex flex-wrap justify-between" style={{ gap: 20 }}>
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Tag>{b.programCode}</Tag>
              <span className="font-semibold">{b.programName}</span>
            </div>
            <h2 className="se-h2 font-mono">{b.batchCode}</h2>
            <div className="se-muted">{dash(b.intakeLabel)} intake</div>
          </div>
          <div><BatchStatusBadge status={b.status} /></div>
        </div>
      </div>

      <div className="card se-card" style={{ gap: 12 }}>
        <h3 className="se-h3">Batch details</h3>
        <div className="se-details">
          <div className="se-detail" style={{ gridColumn: '1 / -1' }}><div className="se-k">Programme</div><div className="se-dv">{b.programName} ({b.programCode})</div></div>
          <div className="se-detail"><div className="se-k">Faculty</div><div className="se-dv">{dash(b.facultyName)}</div></div>
          <div className="se-detail"><div className="se-k">Current Semester</div><div className="se-dv">{dash(b.currentSemesterName)}</div></div>
          <div className="se-detail"><div className="se-k">Specialization</div><div className="se-dv">{dash(b.specializationName)}</div></div>
          <div className="se-detail"><div className="se-k">Batch Time</div><div className="se-dv">{dash(b.batchTime)}</div></div>
          <div className="se-detail"><div className="se-k">Batch In-Charge</div><div className="se-dv">{dash(b.batchInChargeName)}</div></div>
          <div className="se-detail"><div className="se-k">Programme Head</div><div className="se-dv">{dash(b.programHeadName)}</div></div>
          <div className="se-detail"><div className="se-k">Start Date</div><div className="se-dv">{formatDate(b.startDate)}</div></div>
          <div className="se-detail"><div className="se-k">End Date</div><div className="se-dv">{formatDate(b.endDate)}</div></div>
        </div>
      </div>

      <div className="card se-card" style={{ gap: 12 }}>
        <h3 className="se-h3">Admission types</h3>
        <div className="flex flex-wrap" style={{ gap: '16px 40px' }}>
          <Stat label="Lateral entry" value={b.lateralEntryCount} />
          <Stat label="Credit exemption" value={b.creditExemptionCount} />
        </div>
      </div>

      <div className="card se-card" style={{ gap: 16 }}>
        <div className="flex justify-between items-baseline">
          <h3 className="se-h3">Semester progress</h3>
          {progress.length > 0 && <span className="se-muted" style={{ fontSize: 13 }}>{pct}% complete</span>}
        </div>
        {progress.length === 0 ? <EmptyLine>No semesters are set up for this batch’s program.</EmptyLine> : (
          <div className="flex flex-col">
            {progress.map((s, i) => {
              const last = i === progress.length - 1
              return (
                <div key={s.semCode} className="flex gap-4">
                  <div className="se-tl-rail">
                    <span className={`se-tl-dot ${DOT_CLASS[s.status] ?? ''}`} />
                    {!last && <span className={`se-tl-line${s.status === 'Completed' ? ' is-completed' : ''}`} />}
                  </div>
                  <div className="flex-1 flex justify-between items-start gap-3 flex-wrap" style={{ paddingBottom: 20 }}>
                    <div>
                      <div className="font-semibold">{s.semesterName}</div>
                      {s.intakeLabel && <div className="se-k" style={{ marginTop: 2 }}>{s.intakeLabel}</div>}
                      {s.status === 'Not Started' ? (
                        <div className="se-k" style={{ marginTop: 4 }}>Not started yet</div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          <span className="se-stat-chip">Registered <strong>{s.registeredStudentCount}</strong></span>
                          <span className="se-stat-chip">Dropped out <strong style={{ color: 'var(--red)' }}>{s.dropoutStudentCount}</strong></span>
                        </div>
                      )}
                    </div>
                    <span className={STATUS_BADGE[s.status] ?? 'badge badge-grey'}>{s.status}</span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </>
  )
}

// ── Lecturer view ──────────────────────────────────────────────────────────
function LecturerView({ guid, term, go }: { guid: string; term: number; go: Go }) {
  const q = useStructureLecturer(guid, term)
  const state = detailState(q, 'lecturer')
  if (state || !q.data) return state
  const L = q.data
  const skills = L.skills.filter((s): s is string => !!s)

  return (
    <>
      <div className="card se-card">
        <div className="flex flex-wrap justify-between items-end" style={{ gap: 20 }}>
          <div className="flex flex-col gap-1.5">
            <h2 className="se-h2">{dash(L.lecturerName)}</h2>
            {L.designationName && <div className="se-muted">{L.designationName}</div>}
          </div>
          <div className="se-fig">
            <div className="se-k">Total load · Term {term}</div>
            <div className="se-big">{L.totalLoad}</div>
          </div>
        </div>
        <div className="se-facts">
          <div className="se-fact-k">Department</div>
          <div className="se-fact-v font-semibold">{dash(L.departmentName)}</div>
          <div className="se-fact-k">Campuses</div>
          <div className="se-fact-v flex-wrap gap-2">
            {L.campusNames.length ? L.campusNames.map(c => (
              <span key={c} className="se-campus"><i className="lni lni-map-marker" aria-hidden="true" />{c}</span>
            )) : '—'}
          </div>
          <div className="se-fact-k is-last">Skills</div>
          <div className="se-fact-v is-last flex-wrap gap-2">
            {skills.length ? skills.map(s => <span key={s} className="se-skill">{s}</span>) : '—'}
          </div>
        </div>
      </div>

      <SectionCard title="Course units" note={plural(L.courseUnits.length, 'course unit')}>
        {L.courseUnits.length === 0 ? <EmptyLine>No course units are allocated to this lecturer for Term {term}.</EmptyLine> : (
          <ScrollTable className="no-sticky-col se-tbl se-tbl-sm" hideArrows>
            <table>
              <thead>
                <tr>
                  <th style={{ width: '20%' }}>Code</th>
                  <th style={{ width: '64%' }}>Course unit</th>
                  <th style={{ width: '16%' }}>Load</th>
                </tr>
              </thead>
              <tbody>
                {L.courseUnits.map(u => (
                  <tr key={u.courseUnitGuid}>
                    <td className="font-mono">{dash(u.courseUnitCode)}</td>
                    <td><button type="button" className="se-link" onClick={() => go.unit(u.courseUnitGuid)}>{dash(u.courseUnitName)}</button></td>
                    <td>{u.load ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        )}
      </SectionCard>

      <SectionCard title="Timetable" note={`Term ${term} · ${plural(L.timetableEntries.length, 'session')}`}>
        {L.timetableEntries.length === 0 ? <EmptyLine>Nothing is scheduled for this lecturer in Term {term}.</EmptyLine> : (
          <ScrollTable className="no-sticky-col se-tbl se-tbl-xl" hideArrows>
            <table>
              <thead>
                <tr>
                  <th style={{ width: '12%' }}>Day</th>
                  <th style={{ width: '15%' }}>Time</th>
                  <th style={{ width: '12%' }}>Room</th>
                  <th style={{ width: '10%' }}>Shift</th>
                  <th style={{ width: '35%' }}>Course units &amp; batches</th>
                  <th style={{ width: '8%' }}>Students</th>
                  <th style={{ width: '8%' }}>Load</th>
                </tr>
              </thead>
              <tbody>
                {L.timetableEntries.map(e => (
                  <tr key={e.timetableGuid}>
                    <td>{e.dayName}</td>
                    <td>
                      <div className="flex flex-col gap-0.5">
                        <span>{e.startTime}–{e.endTime}</span>
                        <span className="se-k font-mono">{e.timeSlotCode}</span>
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-col gap-0.5">
                        <span className="font-mono">{e.roomCode}</span>
                        {e.roomLocation && <span className="se-k">{e.roomLocation}</span>}
                      </div>
                    </td>
                    <td>{dash(e.batchTimeName)}</td>
                    <td>
                      <div className="flex flex-col gap-1.5">
                        {e.batches.map(x => (
                          <div key={`${x.courseUnitGuid}-${x.batchGuid}`} className="flex flex-col">
                            <button type="button" className="se-link" onClick={() => go.unit(x.courseUnitGuid)}>{dash(x.courseUnitName ?? x.courseUnitCode)}</button>
                            <span className="se-k">
                              <button type="button" className="se-link font-mono" style={{ fontSize: 12 }} onClick={() => go.batch(x.batchGuid)}>{x.batchCode}</button>
                              {' '}· {x.studentCount} students
                            </span>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td>{e.headCount}</td>
                    <td>{e.load}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        )}
      </SectionCard>
    </>
  )
}
