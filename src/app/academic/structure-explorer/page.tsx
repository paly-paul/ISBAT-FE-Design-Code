'use client'
import { useState } from 'react'
import { SearchSelect } from '@/components/SearchSelect'
import { TableSearch } from '@/components/TableSearch'
import { ScrollTable } from '@/components/ScrollTable'
import {
  BATCHES, BATCH_NOW, HEADS, IN_CHARGE, LECTURERS, MONTHS, PROGRAMS, SEMS, SESSION, UNITS, UNIT_USES,
  Program, batchCode, batchesAt, hashN, parseUnits, schoolOf, semLabel, semShort, semWords, studentsOf, uniq,
} from '@/lib/api/academic/structureExplorer'

// Academic Structure Explorer — built from "Academic structure explorer.html".
// Pick what to find by (programme, course unit, batch, lecturer), pick an
// item on the left, and everything linked to it shows on the right. Every
// name in the detail views links on to its own view. A fifth view,
// Semester, opens from the semester links in the Course unit view.
//
// Mock data only (no API yet) — see lib/api/academic/structureExplorer.ts.

type Lens = 'program' | 'unit' | 'batch' | 'lecturer' | 'semester'

const LENS_OPTIONS = [
  { value: 'program', label: 'Program' },
  { value: 'unit', label: 'Course unit' },
  { value: 'batch', label: 'Batch' },
  { value: 'lecturer', label: 'Lecturer' },
]

const PLACEHOLDERS: Record<Lens, string> = {
  program: 'Search programs', unit: 'Search course units', batch: 'Search batches', lecturer: 'Search lecturers', semester: 'Search semesters',
}

type SemStatus = 'Completed' | 'Current' | 'Upcoming'
const STATUS_BADGE: Record<SemStatus, string> = { Completed: 'badge badge-green', Current: 'badge badge-blue', Upcoming: 'badge badge-grey' }

interface ListItem { key: string; title: string; sub: string; meta: string; on: boolean; pick: () => void }

export default function StructureExplorerPage() {
  const [lens, setLens] = useState<Lens>('program')
  const [query, setQuery] = useState('')
  const [progId, setProgId] = useState('BBAIBS26')
  const [step, setStep] = useState('all')
  const [semKey, setSemKey] = useState('2.1')
  const [unitCode, setUnitCode] = useState('COM1103')
  const [unitQuery, setUnitQuery] = useState('')
  const [batchKey, setBatchKey] = useState('BBAIBS26|Sep 2025')
  const [lectId, setLectId] = useState('STF0142')

  // Jump to another view (from the list or any link in a detail view).
  const go = {
    prog: (id: string) => { setLens('program'); setProgId(id); setStep('all'); setQuery('') },
    sem: (k: string) => { setLens('semester'); setSemKey(k); setQuery('') },
    unit: (c: string) => { setLens('unit'); setUnitCode(c); setUnitQuery(''); setQuery('') },
    batch: (key: string) => { setLens('batch'); setBatchKey(key); setQuery('') },
    lect: (id: string) => { setLens('lecturer'); setLectId(id); setQuery('') },
  }

  // ── Left list ──────────────────────────────────────────────────────────
  const q = query.trim().toLowerCase()
  const hit = (...xs: string[]) => !q || xs.some(x => x.toLowerCase().includes(q))

  let noun = ''
  let listItems: ListItem[] = []
  if (lens === 'program') {
    noun = 'programs'
    listItems = PROGRAMS.filter(p => hit(p.id, p.name)).map(p => ({ key: p.id, title: p.name, sub: `${p.id} · ${p.faculty}`, meta: '', on: p.id === progId, pick: () => go.prog(p.id) }))
  } else if (lens === 'semester') {
    noun = 'semesters'
    listItems = SEMS.filter(k => hit(semLabel(k), semShort(k))).map(k => {
      const ps = PROGRAMS.filter(p => p.cur[k])
      const us = uniq(ps.flatMap(p => parseUnits(p.cur[k]).map(u => u.code)))
      return { key: k, title: semLabel(k), sub: `${ps.length} programs · ${us.length} course units`, meta: '', on: k === semKey, pick: () => go.sem(k) }
    })
  } else if (lens === 'unit') {
    noun = 'course units'
    listItems = Object.keys(UNITS).sort().filter(c => hit(c, UNITS[c][0])).map(c => ({ key: c, title: UNITS[c][0], sub: c, meta: '', on: c === unitCode, pick: () => go.unit(c) }))
  } else if (lens === 'lecturer') {
    noun = 'lecturers'
    listItems = LECTURERS.filter(l => hit(l.id, l.name, l.school)).map(l => ({ key: l.id, title: l.name, sub: `${l.id} · ${l.faculty}`, meta: `${uniq(l.teaches.map(t => t[0])).length} units`, on: l.id === lectId, pick: () => go.lect(l.id) }))
  } else {
    noun = 'batches'
    listItems = BATCHES.filter(x => hit(batchCode(x.p, x.b), x.p.id, x.p.name, x.b)).map(x => {
      const code = batchCode(x.p, x.b)
      return { key: x.key, title: code, sub: `${x.p.id} · ${x.b} intake`, meta: `${studentsOf(code)} students`, on: x.key === batchKey, pick: () => go.batch(x.key) }
    })
  }

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Academic structure explorer</div>
          <div className="pg-sub">Choose what to find by, pick an item, and everything linked to it shows on the right.</div>
        </div>
      </div>

      <div className="se-layout">
        {/* ── Left: find by + list ── */}
        <aside className="card se-aside">
          <div className="flex flex-col gap-1.5">
            <label className="se-lbl">Find by</label>
            <SearchSelect
              options={LENS_OPTIONS}
              value={lens}
              onChange={v => { if (v) { setLens(v as Lens); setQuery('') } }}
              placeholder="Semester"
            />
          </div>
          <TableSearch
            value={query}
            onChange={setQuery}
            onClear={() => setQuery('')}
            placeholder={PLACEHOLDERS[lens]}
            ariaLabel={PLACEHOLDERS[lens]}
          />
          <div className="se-k">{listItems.length} {noun}</div>
          <div className="se-list">
            {listItems.map(it => (
              <button key={it.key} type="button" className="se-li" aria-pressed={it.on} onClick={it.pick}>
                <span className="flex flex-col gap-0.5 min-w-0">
                  <span className="font-semibold">{it.title}</span>
                  <span className="se-k">{it.sub}</span>
                </span>
                {it.meta && <span className="se-k whitespace-nowrap">{it.meta}</span>}
              </button>
            ))}
            {listItems.length === 0 && <p className="se-muted" style={{ margin: '8px 0' }}>Nothing matches “{query}”.</p>}
          </div>
        </aside>

        {/* ── Right: the picked item ── */}
        <section className="se-main">
          {lens === 'program' && <ProgramView id={progId} step={step} setStep={setStep} go={go} />}
          {lens === 'batch' && <BatchView batchKey={batchKey} go={go} />}
          {lens === 'lecturer' && <LecturerView id={lectId} go={go} />}
          {lens === 'semester' && <SemesterView k={semKey} setK={setSemKey} go={go} />}
          {lens === 'unit' && <UnitView code={unitCode} query={unitQuery} setQuery={setUnitQuery} go={go} />}
        </section>
      </div>
    </div>
  )
}

interface Go {
  prog: (id: string) => void
  sem: (k: string) => void
  unit: (c: string) => void
  batch: (key: string) => void
  lect: (id: string) => void
}

function Tag({ children }: { children: React.ReactNode }) {
  return <span className="se-tag">{children}</span>
}

function Stat({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div>
      <div className="se-k">{label}</div>
      <div className={mono ? 'se-v font-mono' : 'se-v'} style={mono ? { fontSize: 15, fontWeight: 500 } : undefined}>{value}</div>
    </div>
  )
}

// ── Program view ───────────────────────────────────────────────────────────
function ProgramView({ id, step, setStep, go }: { id: string; step: string; setStep: (s: string) => void; go: Go }) {
  const p = PROGRAMS.find(x => x.id === id) ?? PROGRAMS[0]
  const keys = SEMS.filter(k => p.cur[k])
  const unitCount = keys.flatMap(k => parseUnits(p.cur[k])).length
  const active = keys.includes(step) ? step : 'all'
  const shown = active === 'all' ? keys : [active]

  return (
    <>
      <div className="card se-card">
        <div className="flex flex-col gap-1.5">
          <div><Tag>{p.id}</Tag></div>
          <h2 className="se-h2">{p.name}</h2>
        </div>
        <div className="flex flex-wrap" style={{ gap: '16px 40px' }}>
          <Stat label="Faculty" value={p.faculty} />
          <Stat label="Fee code" value={p.fee} mono />
          <Stat label="Duration" value={`${p.years} years`} />
          <Stat label="Semesters" value={keys.length} />
          <Stat label="Course units" value={unitCount} />
        </div>
        <div className="flex flex-col gap-2">
          <div className="se-lbl">Batches</div>
          <div className="flex flex-wrap gap-2">
            {p.batches.slice().reverse().map(b => {
              const k = SEMS[BATCH_NOW[b] - 1]
              return (
                <button key={b} type="button" className="se-pill-btn" onClick={() => go.batch(`${p.id}|${b}`)}>
                  {batchCode(p, b)} <span className="se-muted" style={{ fontWeight: 500 }}>· {p.cur[k] ? `now ${semShort(k)}` : 'finished'}</span>
                </button>
              )
            })}
          </div>
        </div>
        <div role="group" aria-label="Semester filter" className="flex flex-wrap gap-2">
          <button type="button" className="se-step" aria-pressed={active === 'all'} onClick={() => setStep('all')}>
            <span className="font-semibold">All</span>
            <span className="se-k">{keys.length} semesters</span>
          </button>
          {keys.map(k => (
            <button key={k} type="button" className="se-step" aria-pressed={active === k} onClick={() => setStep(k)}>
              <span className="font-semibold">{semShort(k)}</span>
              <span className="se-k">{parseUnits(p.cur[k]).length} units</span>
            </button>
          ))}
        </div>
      </div>

      {shown.map(k => <SemesterUnitsCard key={k} p={p} k={k} go={go} />)}
    </>
  )
}

function SemesterUnitsCard({ p, k, go }: { p: Program; k: string; go: Go }) {
  const units = parseUnits(p.cur[k])
  return (
    <div className="card se-card" style={{ padding: 20, gap: 14 }}>
      <div className="flex flex-wrap items-center gap-2.5">
        <h3 className="se-h3">{semLabel(k)}</h3>
        <span className="se-muted">{units.length} course units</span>
      </div>
      <ScrollTable className="no-sticky-col se-tbl" hideArrows>
        <table>
          <thead>
            <tr>
              <th style={{ width: '18%' }}>Code</th>
              <th style={{ width: '66%' }}>Course unit</th>
              <th style={{ width: '16%' }}>Credits</th>
            </tr>
          </thead>
          <tbody>
            {units.map(u => {
              const others = uniq((UNIT_USES[u.code] || []).filter(x => x.p.id !== p.id).map(x => x.p.id))
              const also = others.length > 3
                ? `Also in ${others.slice(0, 3).join(', ')} +${others.length - 3} more`
                : others.length ? `Also in ${others.join(', ')}` : 'Only in this program'
              return (
                <tr key={u.code}>
                  <td className="font-mono">{u.code}</td>
                  <td>
                    <div className="flex flex-col gap-0.5">
                      <button type="button" className="se-link" onClick={() => go.unit(u.code)}>{UNITS[u.code][0]}</button>
                      <span className="se-k">{also}</span>
                    </div>
                  </td>
                  <td>{UNITS[u.code][1]}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </ScrollTable>
    </div>
  )
}

// ── Batch view ─────────────────────────────────────────────────────────────
function BatchView({ batchKey, go }: { batchKey: string; go: Go }) {
  const bk = BATCHES.find(x => x.key === batchKey) ?? BATCHES[0]
  const bp = bk.p
  const bnow = BATCH_NOW[bk.b]
  const bkeys = SEMS.filter(x => bp.cur[x])
  const status = (x: string): SemStatus => {
    const i = SEMS.indexOf(x) + 1
    return i < bnow ? 'Completed' : i === bnow ? 'Current' : 'Upcoming'
  }
  const doneKeys = bkeys.filter(x => status(x) === 'Completed')
  const pct = Math.round((100 * doneKeys.length) / bkeys.length)
  const code = batchCode(bp, bk.b)

  // Batch details
  const curKey = SEMS[bnow - 1]
  const isActive = !!bp.cur[curKey]
  const [m, y] = bk.b.split(' ')
  const startIdx = Number(y) * 12 + MONTHS.indexOf(m)
  const endIdx = startIdx + bp.years * 12 - 3
  const details = {
    programme: `${bp.name} - S26 (${bp.id})`,
    sem: isActive ? semWords(curKey) : 'Completed',
    spec: 'General',
    time: code.slice(-2, -1) === 'E' ? 'Evening' : 'Day',
    inCharge: IN_CHARGE[hashN(code, IN_CHARGE.length)],
    head: HEADS[bp.id] || '—',
    start: `01-${m}-${y}`,
    end: `30-${MONTHS[endIdx % 12]}-${Math.floor(endIdx / 12)}`,
  }

  // Semester progress — head counts per started semester.
  const started = bkeys.filter(x => status(x) !== 'Upcoming')
  const dd = started.map((x, i) => ({ drop: hashN(code + x + 'd', 5), lat: i === 0 ? 0 : hashN(code + x + 'l', 4), cex: i < 2 ? 0 : hashN(code + x + 'c', 3) }))
  let regRun = studentsOf(code) - dd.reduce((a, d) => a + d.lat - d.drop, 0)
  const statsBy: Record<string, { reg: number; drop: number; lat: number; cex: number }> = {}
  started.forEach((x, i) => {
    regRun += dd[i].lat
    statsBy[x] = { reg: regRun, ...dd[i] }
    regRun -= dd[i].drop
  })

  return (
    <>
      <div className="card se-card">
        <div className="flex flex-wrap justify-between" style={{ gap: 20 }}>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <Tag>{bp.id}</Tag>
              <button type="button" className="se-link" onClick={() => go.prog(bp.id)}>{bp.name}</button>
            </div>
            <h2 className="se-h2 font-mono">{code}</h2>
            <div className="se-muted">{bk.b} intake</div>
          </div>
          <div className="text-right">
            <div className="se-k">Students</div>
            <div className="se-big">{studentsOf(code)}</div>
          </div>
        </div>
      </div>

      <div className="card se-card" style={{ gap: 12 }}>
        <h3 className="se-h3">Batch details</h3>
        <div className="se-details">
          <div className="se-detail" style={{ gridColumn: '1 / -1' }}><div className="se-k">Programme</div><div className="se-dv">{details.programme}</div></div>
          <div className="se-detail"><div className="se-k">Semester</div><div className="se-dv">{details.sem}</div></div>
          <div className="se-detail"><div className="se-k">Specialization</div><div className="se-dv">{details.spec}</div></div>
          <div className="se-detail"><div className="se-k">Batch Time</div><div className="se-dv">{details.time}</div></div>
          <div className="se-detail"><div className="se-k">Status</div><div style={{ marginTop: 4 }}><span className={isActive ? 'badge badge-green' : 'badge badge-grey'}>{isActive ? 'Active' : 'Inactive'}</span></div></div>
          <div className="se-detail"><div className="se-k">Batch In-Charge</div><div className="se-dv">{details.inCharge}</div></div>
          <div className="se-detail"><div className="se-k">Programme Head</div><div className="se-dv">{details.head}</div></div>
          <div className="se-detail"><div className="se-k">Start Date</div><div className="se-dv">{details.start}</div></div>
          <div className="se-detail"><div className="se-k">End Date</div><div className="se-dv">{details.end}</div></div>
        </div>
      </div>

      <div className="card se-card" style={{ gap: 16 }}>
        <div className="flex justify-between items-baseline">
          <h3 className="se-h3">Semester progress</h3>
          <span className="se-muted" style={{ fontSize: 13 }}>{pct}% complete</span>
        </div>
        <div className="flex flex-col">
          {bkeys.map((x, i) => {
            const s = status(x)
            const sx = statsBy[x]
            const last = i === bkeys.length - 1
            return (
              <div key={x} className="flex gap-4">
                <div className="se-tl-rail">
                  <span className={`se-tl-dot is-${s.toLowerCase()}`} />
                  {!last && <span className={`se-tl-line${s === 'Completed' ? ' is-completed' : ''}`} />}
                </div>
                <div className="flex-1 flex justify-between items-start gap-3 flex-wrap" style={{ paddingBottom: 20 }}>
                  <div>
                    <div className="font-semibold">{semWords(x)}</div>
                    {sx ? (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        <span className="se-stat-chip">Active <strong>{sx.reg}</strong></span>
                        <span className="se-stat-chip">Dropped out <strong style={{ color: 'var(--red)' }}>{sx.drop}</strong></span>
                        {i >= 1 && <span className="se-stat-chip">Lateral entry <strong style={{ color: 'var(--green)' }}>{sx.lat}</strong></span>}
                        {i >= 2 && <span className="se-stat-chip">Credit exemption <strong>{sx.cex}</strong></span>}
                      </div>
                    ) : (
                      <div className="se-k" style={{ marginTop: 4 }}>Not started yet</div>
                    )}
                  </div>
                  <span className={STATUS_BADGE[s]}>{s}</span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}

// ── Lecturer view ──────────────────────────────────────────────────────────
function LecturerView({ id, go }: { id: string; go: Go }) {
  const L = LECTURERS.find(l => l.id === id) ?? LECTURERS[0]
  const unitCount = uniq(L.teaches.map(t => t[0])).length

  return (
    <>
      <div className="card se-card">
        <div className="flex flex-wrap justify-between items-end" style={{ gap: 20 }}>
          <div className="flex flex-col gap-1.5">
            <div><Tag>{L.id}</Tag></div>
            <h2 className="se-h2">{L.name}</h2>
          </div>
          <div className="text-right">
            <div className="se-k">Course units</div>
            <div className="se-big">{unitCount}</div>
          </div>
        </div>
        <div className="se-facts">
          <div className="se-fact-k">Faculty</div>
          <div className="se-fact-v font-semibold">{L.faculty}</div>
          <div className="se-fact-k">Campuses</div>
          <div className="se-fact-v flex-wrap gap-2">
            {L.campuses.map(c => (
              <span key={c} className="se-campus"><i className="lni lni-map-marker" aria-hidden="true" />{c}</span>
            ))}
          </div>
          <div className="se-fact-k is-last">Skills</div>
          <div className="se-fact-v is-last flex-wrap gap-2">
            {L.skills.map(s => <span key={s} className="se-skill">{s}</span>)}
          </div>
        </div>
      </div>

      <ScrollTable className="no-sticky-col se-tbl" hideArrows>
        <table>
          <thead>
            <tr>
              <th style={{ width: '34%' }}>Course Unit</th>
              <th style={{ width: '24%' }}>Faculty</th>
              <th style={{ width: '14%' }}>Session</th>
              <th style={{ width: '12%' }}>Term</th>
              <th style={{ width: '16%' }}>Load</th>
            </tr>
          </thead>
          <tbody>
            {L.teaches.map(([code, term, hrs], i) => (
              <tr key={`${code}-${term}-${i}`}>
                <td>
                  <div className="flex flex-col gap-0.5">
                    <button type="button" className="se-link" onClick={() => go.unit(code)}>{UNITS[code][0]}</button>
                    <span className="font-mono se-muted">{code}</span>
                  </div>
                </td>
                <td>{schoolOf(code)}</td>
                <td>{SESSION}</td>
                <td>{term}</td>
                <td>{hrs * 15} hrs</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
    </>
  )
}

// ── Semester view ──────────────────────────────────────────────────────────
function SemesterView({ k, setK, go }: { k: string; setK: (k: string) => void; go: Go }) {
  const si = SEMS.indexOf(k)
  const sps = PROGRAMS.filter(x => x.cur[k])
  const count: Record<string, number> = {}
  sps.forEach(x => parseUnits(x.cur[k]).forEach(u => { count[u.code] = (count[u.code] || 0) + 1 }))
  const shared = Object.keys(count).filter(c => count[c] > 1).length
  const batchesNow = sps.reduce((a, x) => a + batchesAt(x, k).length, 0)

  return (
    <>
      <div className="card se-card">
        <div className="flex flex-wrap justify-between items-center gap-4">
          <div className="flex flex-col gap-1">
            <div className="se-muted">Semester</div>
            <h2 className="se-h2">{semLabel(k)}</h2>
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn btn-neu btn-sm" disabled={si === 0} onClick={() => si > 0 && setK(SEMS[si - 1])}>← Previous</button>
            <button type="button" className="btn btn-neu btn-sm" disabled={si === SEMS.length - 1} onClick={() => si < SEMS.length - 1 && setK(SEMS[si + 1])}>Next →</button>
          </div>
        </div>
        <div className="se-tiles">
          <div className="se-tile"><div className="se-k">Programs</div><div className="se-tile-v">{sps.length}</div></div>
          <div className="se-tile"><div className="se-k">Course units</div><div className="se-tile-v">{Object.keys(count).length}</div></div>
          <div className="se-tile"><div className="se-k">Shared across programs</div><div className="se-tile-v">{shared}</div></div>
          <div className="se-tile"><div className="se-k">Batches in it now</div><div className="se-tile-v">{batchesNow}</div></div>
        </div>
      </div>

      <ScrollTable className="no-sticky-col se-tbl" hideArrows>
        <table>
          <thead>
            <tr>
              <th style={{ width: '24%' }}>Program</th>
              <th style={{ width: '46%' }}>Course units</th>
              <th style={{ width: '30%' }}>Batches</th>
            </tr>
          </thead>
          <tbody>
            {sps.map(x => (
              <tr key={x.id}>
                <td>
                  <div className="flex flex-col gap-0.5">
                    <button type="button" className="se-link" onClick={() => go.prog(x.id)}>{x.name}</button>
                    <span className="font-mono se-muted">{x.id}</span>
                  </div>
                </td>
                <td>
                  <div className="flex flex-col gap-2">
                    {parseUnits(x.cur[k]).map(u => (
                      <button key={u.code} type="button" className="se-link flex gap-4 items-baseline" onClick={() => go.unit(u.code)}>
                        <span className="font-mono se-muted" style={{ width: 76, flex: 'none', fontWeight: 500 }}>{u.code}</span>
                        <span>{UNITS[u.code][0]}</span>
                      </button>
                    ))}
                  </div>
                </td>
                <td className="font-mono" style={{ lineHeight: 1.7 }}>{x.batches.map(b => batchCode(x, b)).join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
    </>
  )
}

// ── Course unit view ───────────────────────────────────────────────────────
function UnitView({ code, query, setQuery, go }: { code: string; query: string; setQuery: (q: string) => void; go: Go }) {
  const uses = UNIT_USES[code] || []
  const progIds = uniq(uses.map(x => x.p.id))
  const uq = query.trim().toLowerCase()
  const rows = progIds.map(id => {
    const pp = PROGRAMS.find(x => x.id === id)!
    return { pp, sems: uses.filter(x => x.p.id === id).map(x => x.k) }
  }).filter(r => !uq || `${r.pp.id} ${r.pp.name} ${r.pp.faculty}`.toLowerCase().includes(uq))

  return (
    <>
      <div className="card se-card">
        <div className="flex flex-col gap-1.5">
          <div><Tag>{code}</Tag></div>
          <h2 className="se-h2">{UNITS[code][0]}</h2>
        </div>
      </div>

      <div className="flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-baseline gap-2.5">
          <span className="font-semibold" style={{ fontSize: 16 }}>Taught in {progIds.length} {progIds.length === 1 ? 'program' : 'programs'}</span>
          {uq && <span className="se-k">Showing {rows.length} of {progIds.length}</span>}
        </div>
        <TableSearch
          className="w-[280px]"
          value={query}
          onChange={setQuery}
          onClear={() => setQuery('')}
          placeholder="Filter programs or faculty"
          ariaLabel="Filter programs"
        />
      </div>

      {rows.length === 0 && <p className="se-muted" style={{ margin: 0 }}>No program matches “{query}”.</p>}

      <ScrollTable className="no-sticky-col se-tbl" hideArrows>
        <table>
          <thead>
            <tr>
              <th style={{ width: '44%' }}>Program</th>
              <th style={{ width: '28%' }}>Semesters</th>
              <th style={{ width: '28%' }}>Batches</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ pp, sems }) => (
              <tr key={pp.id}>
                <td>
                  <div className="flex flex-wrap items-center gap-2">
                    <Tag>{pp.id}</Tag>
                    <button type="button" className="se-link" onClick={() => go.prog(pp.id)}>{pp.name}</button>
                  </div>
                  <div className="se-k" style={{ marginTop: 4 }}>{pp.faculty}</div>
                </td>
                <td>
                  <div className="flex flex-col gap-1">
                    {sems.map(k => <button key={k} type="button" className="se-link" onClick={() => go.sem(k)}>{semLabel(k)}</button>)}
                  </div>
                </td>
                <td className="font-mono" style={{ lineHeight: 1.7 }}>{pp.batches.map(b => batchCode(pp, b)).join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
    </>
  )
}
