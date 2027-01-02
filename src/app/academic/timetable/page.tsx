'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { SearchSelect } from '@/components/SearchSelect'
import { ActionMenu } from '@/components/ActionMenu'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { useRecordPopups } from '@/hooks/useRecordPopups'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useBatchTimesDropdown } from '@/hooks/config/useBatchTimes'
import {
  useTimetableIntakes, useTimetableLecturers, useTimetableCourseUnits, useTimetableEligibleBatches,
  useTimetableByLecturer, useTimetableByRoom, useTimetableSlots, useLecturerLoad, useTimeSlots,
  useRoomDropdown, useDeleteTimetable, useTimetableDownload, TimetableEntry, TimeSlotDropdownItem,
} from '@/hooks/academic/useTimetable'
import { useRoomTypes } from '@/hooks/academic/useRooms'
import { useMySchoolsDropdown } from '@/hooks/config/useFaculties'
import type { Weekday } from '@/lib/api/academic/weekday'
import {
  TERM_OPTIONS, useTeachingDays, allowedDayCodes, shiftHint, shiftBadge, slotRange,
  intakeOptionLabel, isOverCapacity, entryUnits, entryBatches, studentCount, roomWithType, TimetableMatrix, TtCard,
} from '@/components/timetable/ttShared'
import { TimetableSlotModal, SlotModalState, SlotBatch } from '@/components/timetable/TimetableSlotModal'
import { codeName } from '@/lib/codeName'

// Schedule Timetable (timetable-page.md §1, isbat_tt_v2.html "tt-schedule").
// Set the Allocation Context on the left, then click an open cell on the
// calendar to schedule. Only the current and next intake can be edited.

const batchKey = (b: { courseUnitGuid: string; batchGuid: string; semesterGuid: string }) => `${b.courseUnitGuid}|${b.batchGuid}|${b.semesterGuid}`
const PAGE_SIZES = [{ value: '10', label: 'Show 10' }, { value: '25', label: 'Show 25' }, { value: 'all', label: 'Show all' }]

export default function SchedulePage() {
  const permissions = usePagePermissions()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  // ── Allocation context ──
  const { data: ttIntakes } = useTimetableIntakes()
  const { data: allIntakes = [] } = useIntakesDropdown()
  const [intakeGuid, setIntakeGuid] = useState('')
  const [term, setTerm] = useState('1')
  const [batchTimeGuid, setBatchTimeGuid] = useState('')
  const [lecturerGuid, setLecturerGuid] = useState('')
  const [courseUnitGuid, setCourseUnitGuid] = useState('')
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const termNo = +term

  useEffect(() => {
    if (!intakeGuid && ttIntakes?.currentIntakeGuid) setIntakeGuid(ttIntakes.currentIntakeGuid)
  }, [intakeGuid, ttIntakes])

  // Schedule offers only the editable intakes (current + next).
  const intakeOptions = (ttIntakes?.editableIntakeGuids ?? []).map(g => {
    const i = allIntakes.find(x => x.intakeGuid === g)
    const tag = g === ttIntakes?.currentIntakeGuid ? ' · Current' : g === ttIntakes?.nextIntakeGuid ? ' · Next' : ''
    return { value: g, label: i ? `${intakeOptionLabel(i)}${tag}` : `Intake${tag}` }
  })
  const intakeName = intakeOptions.find(o => o.value === intakeGuid)?.label.replace(/ · (Current|Next)$/, '') ?? ''

  const { data: batchTimes = [] } = useBatchTimesDropdown()
  useEffect(() => {
    if (!batchTimeGuid && batchTimes.length) setBatchTimeGuid((batchTimes.find(b => /^day/i.test(b.batchTime)) ?? batchTimes[0]).batchTimeGuid)
  }, [batchTimeGuid, batchTimes])
  const batchTime = batchTimes.find(b => b.batchTimeGuid === batchTimeGuid)
  const batchTimeName = batchTime?.batchTime ?? ''

  const { data: lecturers = [], isLoading: lecturersLoading } = useTimetableLecturers(intakeGuid || null, termNo)
  const lecturer = lecturers.find(l => l.employeeGuid === lecturerGuid)
  const lecturerName = lecturer?.empName ?? (lecturerGuid ? '—' : '')
  const { data: load } = useLecturerLoad(lecturerGuid || null, intakeGuid || null, termNo)

  const { data: units = [], isLoading: unitsLoading } = useTimetableCourseUnits(intakeGuid || null, termNo, lecturerGuid || null)
  const unit = units.find(u => u.courseUnitGuid === courseUnitGuid)
  const { data: eligible = [], isLoading: eligibleLoading, isError: eligibleError, error: eligibleErr } =
    useTimetableEligibleBatches(intakeGuid || null, termNo, lecturerGuid || null, batchTimeGuid || null, courseUnitGuid || null)
  const selectedBatches: SlotBatch[] = eligible.filter(b => checked.has(batchKey(b)))
  const pax = selectedBatches.reduce((n, b) => n + b.studentCount, 0)

  // Changing a parent selection clears everything that depends on it.
  function changeIntake(v: string) { setIntakeGuid(v); setLecturerGuid(''); setCourseUnitGuid(''); setChecked(new Set()); setRoomGuid('') }
  function changeTerm(v: string) { setTerm(v); setLecturerGuid(''); setCourseUnitGuid(''); setChecked(new Set()) }
  function changeLecturer(v: string) { setLecturerGuid(v); setCourseUnitGuid(''); setChecked(new Set()) }
  function changeUnit(v: string) { setCourseUnitGuid(v); setChecked(new Set()) }
  function changeBatchTime(v: string) { setBatchTimeGuid(v); setChecked(new Set()) }
  function resetContext() { setLecturerGuid(''); setCourseUnitGuid(''); setChecked(new Set()); setCtxSubmitted(false) }
  // Set when a slot is clicked before the context is complete — shows the
  // missing fields' messages under them; each clears once its field is filled.
  const [ctxSubmitted, setCtxSubmitted] = useState(false)
  function toggleBatch(k: string) { setChecked(prev => { const s = new Set(prev); if (s.has(k)) s.delete(k); else s.add(k); return s }) }

  const isEditable = !!intakeGuid && !!ttIntakes?.editableIntakeGuids.includes(intakeGuid)
  const contextReady = !!lecturerGuid && !!courseUnitGuid && selectedBatches.length > 0

  // ── Calendar ──
  const { days } = useTeachingDays()
  const { data: shiftSlots = [], isLoading: slotsLoading } = useTimeSlots(batchTimeGuid || null, !!batchTimeGuid)
  const [calView, setCalView] = useState<'lecturer' | 'room'>('lecturer')
  const { data: roomsAll = [] } = useRoomDropdown()
  const roomTypeByGuid = useMemo(() => new Map(roomsAll.map(r => [r.roomGuid, r.roomTypeName ?? null])), [roomsAll])
  const [roomGuid, setRoomGuid] = useState('')
  // Room view: narrows the room picker by type ('' = all types).
  const [roomTypeFilter, setRoomTypeFilter] = useState('')
  const { data: roomTypes = [], isLoading: roomTypesLoading } = useRoomTypes()
  const pickerRooms = roomTypeFilter ? roomsAll.filter(r => r.roomType === Number(roomTypeFilter)) : roomsAll
  function changeRoomType(v: string) {
    setRoomTypeFilter(v)
    // Drop a picked room the new type hides, as the slot dialog does.
    if (v && roomGuid && roomsAll.find(r => r.roomGuid === roomGuid)?.roomType !== Number(v)) setRoomGuid('')
  }
  const lecturerTT = useTimetableByLecturer(lecturerGuid || null, intakeGuid || null, termNo)
  const roomTT = useTimetableByRoom(calView === 'room' ? roomGuid || null : null, intakeGuid || null, termNo)
  const calSource = calView === 'room' ? roomTT : lecturerTT
  const calEntries = (calSource.data?.entries ?? []).filter(e => e.batchTimeGuid === batchTimeGuid)
  const allowedDays = allowedDayCodes(batchTimeName)

  // ── Downloads ──
  const { download, pending } = useTimetableDownload(showToast)
  const [roomDayGuid, setRoomDayGuid] = useState('') // '' = whole week
  const [schoolGuid, setSchoolGuid] = useState('') // '' = all the dean's schools
  const { data: mySchools = [], isLoading: mySchoolsLoading } = useMySchoolsDropdown()

  // ── Records + tiles ──
  const { data: allSlots = [] } = useTimetableSlots(intakeGuid || null, termNo, null, !!intakeGuid)
  const lecturerEntries = lecturerTT.data?.entries ?? []
  const overCap = lecturerEntries.filter(isOverCapacity)
  const [dismissed, setDismissed] = useState(false)
  useEffect(() => setDismissed(false), [lecturerGuid, intakeGuid, term])

  const [search, setSearch] = useState('')
  const [pageSize, setPageSize] = useState('10')
  const q = search.trim().toLowerCase()
  const records = lecturerEntries.filter(e => !q || [
    e.lecturerName, e.batchTimeName, e.dayName, e.roomCode, entryBatches(e), entryUnits(e).code,
  ].join(' ').toLowerCase().includes(q))
  const shownRecords = pageSize === 'all' ? records : records.slice(0, +pageSize)

  // ── Slot modal + delete ──
  const [modal, setModal] = useState<SlotModalState | null>(null)
  // Calendar cards confirm inline (the design's "Yes, Remove"); table rows
  // use a dialog, since their entry may not be on the calendar's shift.
  const [deleting, setDeleting] = useState<string | null>(null)
  const [rowDelete, setRowDelete] = useState<TimetableEntry | null>(null)
  const del = useDeleteTimetable()
  // Edit reloads the calendar the entry came from, both before it opens and
  // when it closes without a save. (Not GET /timetables/{guid}: that has GUIDs
  // only, and the modal shows names and student counts.)
  const [editFrom, setEditFrom] = useState<'lecturer' | 'room'>('lecturer')
  const [editLoading, setEditLoading] = useState(false)
  const editLoadRef = useRef(0)
  const { openRecord, closeModal } = useRecordPopups(editFrom === 'room' ? roomTT : lecturerTT)

  function openAdd(day: Weekday, slot: TimeSlotDropdownItem) {
    // View-only is already explained by the info box above the scheduler.
    if (!isEditable) return
    if (!contextReady) { setCtxSubmitted(true); return }
    setModal({
      mode: 'add',
      lecturerGuid, lecturerName,
      batchTimeGuid, batchTimeName,
      courseLabel: unit ? `${unit.courseUnitCode ?? ''} – ${unit.courseUnitName ?? ''}` : '',
      batches: selectedBatches,
      weekDayGuid: day.weekDayGuid,
      timeSlotGuid: slot.timeSlotGuid,
      roomGuid: calView === 'room' ? roomGuid : undefined,
    })
  }

  // Edit pre-fills from the entry itself — it carries every GUID and name.
  async function openEdit(row: TimetableEntry, from: 'lecturer' | 'room') {
    if (!isEditable || editLoading) return
    const load = ++editLoadRef.current
    setEditFrom(from)
    setEditLoading(true)
    const fresh = await (from === 'room' ? roomTT : lecturerTT).refetch()
    if (load !== editLoadRef.current) return // closed while loading
    setEditLoading(false)
    if (fresh.isError) { showToast(fresh.error.message || 'Could not load this slot.', 'error'); return }
    const e = fresh.data?.entries.find(x => x.timetableGuid === row.timetableGuid)
    if (!e) { showToast('This session is no longer on this timetable.', 'error'); return }
    const u = entryUnits(e)
    openRecord('edit-slot')
    setModal({
      mode: 'edit',
      timetableGuid: e.timetableGuid,
      lecturerGuid: e.lecturerGuid,
      lecturerName: e.lecturerName ?? '—',
      batchTimeGuid: e.batchTimeGuid,
      batchTimeName: e.batchTimeName,
      courseLabel: u.name ? `${u.code} – ${u.name}` : u.code,
      batches: e.batches.map(b => ({ courseUnitGuid: b.courseUnitGuid, courseUnitCode: b.courseUnitCode, batchGuid: b.batchGuid, batchCode: b.batchCode, semesterGuid: b.semesterGuid, studentCount: b.studentCount })),
      weekDayGuid: e.weekDayGuid,
      timeSlotGuid: e.timeSlotGuid,
      roomGuid: e.roomGuid,
      url: e.url,
    })
  }

  function confirmDelete(e: TimetableEntry) {
    del.mutate(e.timetableGuid, {
      onSuccess: () => { setDeleting(null); setRowDelete(null); showToast(`Removed: ${entryUnits(e).code} · ${e.dayName} · ${slotRange(e.startTime, e.endTime)}`, 'success') },
      onError: err => showToast(err.message || 'Could not remove this slot.', 'error'),
    })
  }

  // Time slots the edit modal can move an entry to: those of its own shift.
  const { data: editSlots = [] } = useTimeSlots(modal?.batchTimeGuid ?? null, !!modal && modal.batchTimeGuid !== batchTimeGuid)
  const modalSlots = modal && modal.batchTimeGuid !== batchTimeGuid ? editSlots : shiftSlots

  function renderCard(e: TimetableEntry) {
    const u = entryUnits(e)
    const canEdit = isEditable && permissions.edit
    const canDelete = isEditable && permissions.delete
    if (deleting === e.timetableGuid) {
      return (
        <div className="tt-card-del" role="group" aria-label="Confirm removal">
          <span>Remove {u.code}<br />{e.dayName} · {slotRange(e.startTime, e.endTime)}?</span>
          <div className="tt-del-btns">
            <button type="button" className="btn btn-danger btn-xs" disabled={del.isPending} onClick={() => confirmDelete(e)}>{del.isPending ? 'Removing…' : 'Yes, Remove'}</button>
            <button type="button" className="btn btn-neu btn-xs" onClick={() => setDeleting(null)}>Cancel</button>
          </div>
        </div>
      )
    }
    return (
      <>
        {(canEdit || canDelete) && (
          <div className="tt-card-actions">
            {canEdit && <button type="button" className="tt-card-act" onClick={() => openEdit(e, calView === 'room' ? 'room' : 'lecturer')} aria-label={`Edit ${u.code} on ${e.dayName}`} title="Edit"><i className="lni lni-pencil"></i></button>}
            {canDelete && <button type="button" className="tt-card-act del" onClick={() => setDeleting(e.timetableGuid)} aria-label={`Delete ${u.code} on ${e.dayName}`} title="Delete"><i className="lni lni-trash-can"></i></button>}
          </div>
        )}
        <TtCard
          code={u.code}
          name={u.name}
          over={isOverCapacity(e)}
          metaLeft={calView === 'room' ? (e.lecturerName ?? '—') : entryBatches(e)}
          metaRight={calView === 'room' ? studentCount(e.headCount) : roomWithType(e.roomCode, roomTypeByGuid.get(e.roomGuid))}
        />
      </>
    )
  }

  const totalLoadAll = allSlots.reduce((n, s) => n + (s.load || 0), 0)
  const lecturerCount = new Set(allSlots.map(s => s.lecturerGuid).filter(Boolean)).size
  const selectedRoom = roomsAll.find(r => r.roomGuid === roomGuid)
  const roomName = selectedRoom && roomWithType(selectedRoom.roomCode, selectedRoom.roomTypeName)

  // What the calendar body shows when it can't show a grid yet.
  let calMessage: { icon: string; text: string } | null = null
  if (!intakeGuid) calMessage = { icon: 'lni-calendar', text: 'Pick a session to see the timetable.' }
  else if (!batchTimeGuid) calMessage = { icon: 'lni-alarm-clock', text: 'Pick a batch time.' }
  else if (!slotsLoading && shiftSlots.length === 0) calMessage = { icon: 'lni-ban', text: `${batchTimeName} has no time slots configured, so it can't be scheduled yet.` }
  else if (calView === 'lecturer' && !lecturerGuid) calMessage = { icon: 'lni-user', text: 'Pick a lecturer in the Allocation Context to see their week.' }
  else if (calView === 'room' && !roomGuid) calMessage = { icon: 'lni-home', text: 'Pick a room to see its bookings.' }

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Schedule Timetable</div>
            <div className="pg-sub">Set the context in the left panel, then click any open slot on the calendar to schedule</div>
          </div>
          <div className="flex items-center gap-[10px] flex-wrap tt-no-print">
            <PageHelpButton />
            {/* Hidden until their APIs exist (unscheduled lecturers, bulk import).
            <button type="button" className="btn btn-neu btn-sm" disabled title="Not available yet — needs an unscheduled-lecturers API"><i className="lni lni-warning"></i> Unscheduled</button>
            <button type="button" className="btn btn-neu btn-sm" disabled title="Not available yet — needs a bulk import API"><i className="lni lni-upload"></i> Bulk Import</button>
            */}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}><i className="lni lni-printer"></i> Print</button>
          </div>
        </div>

        <div className="stats-row tt-no-print">
          <div className="stat-card">
            <div className="stat-lbl">Sessions Scheduled</div>
            <div className="stat-num">{allSlots.length}</div>
            <div className="stat-sub" style={{ color: 'var(--b700)' }}>{intakeName || '—'} · Term {term}</div>
          </div>
          <div className="stat-card [--b700:var(--green)] [--b400:#34d399]">
            <div className="stat-lbl">Rooms</div>
            <div className="stat-num">{roomsAll.length}</div>
            <div className="stat-sub" style={{ color: 'var(--green)' }}>Classrooms &amp; labs on record</div>
          </div>
          <div className="stat-card [--b700:var(--red)] [--b400:#f87171]">
            <div className="stat-lbl">Over Capacity</div>
            <div className="stat-num">{lecturerGuid ? overCap.length : '—'}</div>
            <div className="stat-sub" style={{ color: 'var(--red)' }}>{lecturerGuid ? 'Selected lecturer’s sessions' : 'Pick a lecturer to check'}</div>
          </div>
          <div className="stat-card [--b700:var(--purple)] [--b400:#a78bfa]">
            <div className="stat-lbl">Total Load Hours</div>
            <div className="stat-num">{totalLoadAll}</div>
            <div className="stat-sub" style={{ color: 'var(--purple)' }}>{lecturerCount} lecturer{lecturerCount === 1 ? '' : 's'} · Term {term}</div>
          </div>
        </div>

        {lecturerGuid && overCap.length > 0 && !dismissed && (
          <div className="tt-conflict-bar tt-no-print" role="status">
            <span className="tt-pulse-dot" aria-hidden="true"></span>
            <div style={{ flex: 1 }}>
              <strong style={{ color: 'var(--red)' }}>{overCap.length} over capacity:</strong>{' '}
              {overCap.map(e => `${e.roomCode} ${e.dayName} ${slotRange(e.startTime, e.endTime)} (${e.headCount}/${e.roomCapacity})`).join(' · ')}
            </div>
            <button type="button" className="btn btn-danger btn-xs" onClick={() => setDismissed(true)}>Dismiss</button>
          </div>
        )}

        {intakeGuid && ttIntakes && !isEditable && (
          <div className="info-box mb-4"><i className="lni lni-information"></i> This intake is outside the current and next intake, so it&apos;s view-only.</div>
        )}

        {permissions.get && (
          <div className="tt-filter-bar tt-no-print">
            <div className="fg">
              <label className="lbl">Room timetable</label>
              <SearchSelect options={[{ value: '', label: 'Whole week' }, ...days.map(d => ({ value: d.weekDayGuid, label: d.dayName }))]} value={roomDayGuid} onChange={setRoomDayGuid} />
            </div>
            <div className="flex gap-2" title={calView !== 'room' || !roomGuid ? 'Pick a room in the Room view first' : undefined}>
              <button type="button" className="btn btn-neu btn-sm" disabled={calView !== 'room' || !roomGuid || !intakeGuid || !!pending} onClick={() => download({ view: 'by-room', params: { roomGuid, intakeGuid, term: termNo, weekDayGuid: roomDayGuid, format: 'Pdf' } })}>
                <i className={`lni ${pending === 'by-room-Pdf' ? 'lni-spinner-arrow spin' : 'lni-download'}`}></i> PDF
              </button>
              <button type="button" className="btn btn-neu btn-sm" disabled={calView !== 'room' || !roomGuid || !intakeGuid || !!pending} onClick={() => download({ view: 'by-room', params: { roomGuid, intakeGuid, term: termNo, weekDayGuid: roomDayGuid, format: 'Xlsx' } })}>
                <i className={`lni ${pending === 'by-room-Xlsx' ? 'lni-spinner-arrow spin' : 'lni-download'}`}></i> Excel
              </button>
            </div>
            <div className="fg" style={{ minWidth: 200 }}>
              <label className="lbl">School timetable</label>
              <SearchSelect options={[{ value: '', label: 'All my schools' }, ...mySchools.map(s => ({ value: s.facultyGuid, label: s.facultyName }))]} value={schoolGuid} onChange={setSchoolGuid} isLoading={mySchoolsLoading} />
            </div>
            <button type="button" className="btn btn-neu btn-sm" disabled={!intakeGuid || !!pending} onClick={() => download({ view: 'school', params: { intakeGuid, term: termNo, schoolGuid } })}>
              <i className={`lni ${pending === 'school' ? 'lni-spinner-arrow spin' : 'lni-download'}`}></i> PDF
            </button>
            <div className="tt-filter-end">
              <button type="button" className="btn btn-neu btn-sm" disabled={!intakeGuid || !!pending} onClick={() => download({ view: 'list', params: { intakeGuid, term: termNo } })}>
                <i className={`lni ${pending === 'list' ? 'lni-spinner-arrow spin' : 'lni-download'}`}></i> Timetable list (Excel)
              </button>
            </div>
          </div>
        )}

        <div className="tt-scheduler">
          {/* ── Allocation Context ── */}
          <div className="tt-ctx-col">
            <div className="tt-ctx-hdr">
              <div>
                <div className="tt-ctx-title">Allocation Context</div>
                <div className={`tt-ctx-status${contextReady ? '' : ' muted'}`}>
                  <span className={`tt-pulse-dot${contextReady ? ' ok' : ''}`} style={contextReady ? undefined : { animation: 'none', background: 'var(--g300)' }} aria-hidden="true"></span>
                  {contextReady ? 'Click a slot to schedule' : 'Complete the context to schedule'}
                </div>
              </div>
              <button type="button" className="btn btn-neu btn-xs" onClick={resetContext}>Reset</button>
            </div>

            <div className="tt-ctx-body">
              <div className="tt-ctx-group">
                <div className="g2" style={{ gap: 8 }}>
                  <div className="fg">
                    <label className="lbl">Session <span className="req">*</span></label>
                    <SearchSelect placeholder="— Session —" options={intakeOptions} value={intakeGuid} onChange={changeIntake} />
                  </div>
                  <div className="fg">
                    <label className="lbl">Term <span className="req">*</span></label>
                    <SearchSelect options={TERM_OPTIONS} value={term} onChange={changeTerm} />
                  </div>
                </div>
                <div className="fg">
                  <div className="tt-ctx-row-lbl">
                    <label className="lbl">Batch Time <span className="req">*</span></label>
                    {batchTimeName && <span className={`badge ${shiftBadge(batchTimeName)}`}>{batchTimeName}</span>}
                  </div>
                  <SearchSelect placeholder="— Batch time —" options={batchTimes.map(b => ({ value: b.batchTimeGuid, label: b.batchTime }))} value={batchTimeGuid} onChange={changeBatchTime} />
                </div>
              </div>

              <div className="fg">
                <div className="tt-ctx-row-lbl">
                  <label className="lbl">Lecturer <span className="req">*</span></label>
                </div>
                <SearchSelect
                  placeholder={!intakeGuid ? 'Pick a session first' : lecturersLoading ? 'Loading…' : lecturers.length === 0 ? 'No lecturers planned for this term' : '— Select lecturer —'}
                  options={lecturers.map(l => ({ value: l.employeeGuid, label: l.empName ?? '—' }))}
                  value={lecturerGuid}
                  onChange={changeLecturer}
                  disabled={!intakeGuid}
                  isLoading={lecturersLoading}
                />
                {ctxSubmitted && !lecturerGuid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>Select a lecturer</p>}
              </div>

              <div className="g2" style={{ gap: 8, alignItems: 'end' }}>
                <div className="fg">
                  <label className="lbl">Course Unit <span className="req">*</span></label>
                  <SearchSelect
                    placeholder={!lecturerGuid ? 'Pick a lecturer' : unitsLoading ? 'Loading…' : units.length === 0 ? 'No planned units' : '— Unit —'}
                    options={units.map(u => ({ value: u.courseUnitGuid, label: `${u.courseUnitCode ?? ''} – ${u.courseUnitName ?? ''}` }))}
                    value={courseUnitGuid}
                    onChange={changeUnit}
                    disabled={!lecturerGuid}
                    isLoading={unitsLoading}
                  />
                  {ctxSubmitted && !courseUnitGuid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>Select a course unit</p>}
                </div>
                <div className="fg">
                  <label className="lbl" htmlFor="tt-load">Load (hrs)</label>
                  {/* The lecturer's total load this term — the only figure the
                      load API returns. It used to sit as a badge above the
                      Lecturer field while this box just said "On save". */}
                  <input
                    id="tt-load"
                    className="ctrl"
                    readOnly
                    value={!lecturerGuid ? '' : load ? String(load.totalLoad) : 'Loading…'}
                    placeholder="Select a lecturer"
                    title="Lecturer's total teaching hours this term. Calculated by the server from the units' credits; updates after each save."
                    style={{ color: load ? 'var(--g900)' : 'var(--g500)', fontVariantNumeric: 'tabular-nums' }}
                  />
                </div>
              </div>

              <div className="fg">
                <div className="tt-ctx-row-lbl">
                  <label className="lbl">Target Batches <span className="req">*</span></label>
                  <span className="text-g500" style={{ fontSize: 'var(--fs-xs)' }}><strong className="text-g900">{pax}</strong> students</span>
                </div>
                <div className="tt-batch-list">
                  {!courseUnitGuid || !batchTimeGuid ? (
                    <div className="tt-list-empty">Pick a batch time and course unit to list eligible batches.</div>
                  ) : eligibleLoading ? (
                    <div className="tt-list-empty">Loading eligible batches…</div>
                  ) : eligibleError ? (
                    <div className="tt-list-empty" style={{ color: 'var(--red)' }}>{(eligibleErr as Error)?.message || 'Could not load eligible batches.'}</div>
                  ) : eligible.length === 0 ? (
                    <div className="tt-list-empty">No eligible batches for this unit and batch time.</div>
                  ) : eligible.map(b => {
                    const k = batchKey(b)
                    // The API sends only the unit code; a combined batch can carry a
                    // different unit than the one picked, so look the name up per row.
                    const unitName = units.find(u => u.courseUnitGuid === b.courseUnitGuid)?.courseUnitName
                    return (
                      <label key={k} className="tt-batch-row">
                        <input type="checkbox" checked={checked.has(k)} onChange={() => toggleBatch(k)} />
                        <span className="tt-batch-main">
                          <span className="tt-batch-code">{b.batchCode}</span>
                          <span className="tt-batch-sub">{[codeName(b.courseUnitCode, unitName), b.semesterName].filter(Boolean).join(' · ')}</span>
                        </span>
                        <span className="tt-batch-pax">{studentCount(b.studentCount)}</span>
                      </label>
                    )
                  })}
                </div>
                {ctxSubmitted && selectedBatches.length === 0 && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>Select at least one batch</p>}
              </div>

              <div className="tt-unavailable" title="Needs a batch coverage API">
                <div className="tt-unavailable-title">Batch Coverage — Term {term}<i className="lni lni-lock-alt" aria-hidden="true"></i></div>
                Not available yet. Coverage (&ldquo;4 of 6 units scheduled&rdquo;) needs a coverage API.
              </div>

              <div className="tt-rule-note">
                <i className="lni lni-information" aria-hidden="true"></i>
                <span>{batchTimeName ? `${batchTimeName}: ${shiftHint(batchTimeName)} · Lecturer, batch and room clashes are checked on save` : 'Pick a batch time'}</span>
              </div>
            </div>
          </div>

          {/* ── Calendar ── */}
          <div className="tt-cal-col">
            <div className="tt-cal-hdr">
              <div className="tt-cal-who">
                {calView === 'room' ? (roomName ?? 'No room selected') : (lecturerName || 'No lecturer selected')}
                {batchTimeName && <span className={`badge ${shiftBadge(batchTimeName)}`}>{batchTimeName} · {shiftHint(batchTimeName)}</span>}
              </div>
              <div className="flex items-center gap-2 flex-wrap tt-no-print">
                {calView === 'room' && (
                  <SearchSelect className="w-32" placeholder="All types" options={roomTypes.map(t => ({ value: String(t.value), label: t.name }))} value={roomTypeFilter} onChange={changeRoomType} isLoading={roomTypesLoading} />
                )}
                {calView === 'room' && (
                  <SearchSelect className="w-44" placeholder={roomTypeFilter && pickerRooms.length === 0 ? 'No rooms of this type' : '— Room —'} options={pickerRooms.map(r => ({ value: r.roomGuid, label: `${roomWithType(r.roomCode, r.roomTypeName)}${r.capacity != null ? ` (${r.capacity})` : ''}` }))} value={roomGuid} onChange={setRoomGuid} />
                )}
                <div className="tgl-group" role="tablist" aria-label="Calendar view">
                  <button type="button" role="tab" aria-selected={calView === 'lecturer'} className={`tgl-btn${calView === 'lecturer' ? ' tgl-active' : ''}`} onClick={() => setCalView('lecturer')}><i className="lni lni-user"></i> Lecturer</button>
                  <button type="button" role="tab" aria-selected={calView === 'room'} className={`tgl-btn${calView === 'room' ? ' tgl-active' : ''}`} onClick={() => setCalView('room')}><i className="lni lni-home"></i> Room</button>
                </div>
                <div className="tgl-group" role="radiogroup" aria-label="Batch time">
                  {batchTimes.map(b => (
                    <button key={b.batchTimeGuid} type="button" role="radio" aria-checked={b.batchTimeGuid === batchTimeGuid} className={`tgl-btn${b.batchTimeGuid === batchTimeGuid ? ' tgl-active' : ''}`} onClick={() => changeBatchTime(b.batchTimeGuid)}>{b.batchTime}</button>
                  ))}
                </div>
              </div>
            </div>
            <div className="tt-cal-body">
              {calMessage ? (
                <div className="tt-cal-placeholder"><i className={`lni ${calMessage.icon}`} aria-hidden="true"></i>{calMessage.text}</div>
              ) : calSource.isLoading || slotsLoading ? (
                <div className="tt-cal-placeholder"><i className="lni lni-spinner-arrow spin" aria-hidden="true"></i>Loading the week…</div>
              ) : calSource.isError ? (
                <div className="tt-cal-placeholder" style={{ color: 'var(--red)' }}><i className="lni lni-warning" aria-hidden="true"></i>{(calSource.error as Error)?.message || 'Could not load the timetable.'}</div>
              ) : (
                <TimetableMatrix
                  days={days}
                  slots={shiftSlots}
                  entries={calEntries}
                  renderEntry={renderCard}
                  onAdd={permissions.add ? openAdd : undefined}
                  addDisabled={!isEditable}
                  allowedDays={allowedDays}
                  offLabel={d => `${d.dayName} isn't available for the ${batchTimeName} shift`}
                />
              )}
            </div>
          </div>
        </div>

        {/* ── Committed records ── */}
        <div className="card">
          <div className="card-hdr">
            <div>
              <div className="card-title"><span className="ctitle-icon"><i className="lni lni-list"></i></span> Committed Schedule Records</div>
              <div className="card-sub text-g500" style={{ fontSize: 'var(--fs-sm)' }}>{lecturerGuid ? `${lecturerName} · ${intakeName} · Term ${term}` : 'Pick a lecturer to list their sessions'}</div>
            </div>
            <div className="flex gap-2 tt-no-print">
              <input className="ctrl" style={{ width: 210 }} placeholder="Search unit, batch, room…" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search records" />
              <SearchSelect className="w-32" options={PAGE_SIZES} value={pageSize} onChange={setPageSize} />
            </div>
          </div>
          <div className="tbl-wrap">
            <table>
              <thead>
                <tr><th style={{ width: 48 }} className="tt-no-print"></th><th>Lecturer</th><th>Shift</th><th>Day &amp; Slot</th><th>Course · Batch</th><th>Room</th><th>Load</th></tr>
              </thead>
              <tbody>
                {!lecturerGuid ? (
                  <tr><td colSpan={7} className="text-center text-g400" style={{ padding: 28 }}>Pick a lecturer in the Allocation Context to list their committed sessions.</td></tr>
                ) : lecturerTT.isLoading ? (
                  <TableLoadingState colSpan={7} />
                ) : records.length === 0 ? (
                  <EmptyState colSpan={7} hasFilters={!!q} onClearFilters={() => setSearch('')} />
                ) : shownRecords.map(e => {
                  const u = entryUnits(e)
                  return (
                    <tr key={e.timetableGuid}>
                      <td className="tt-no-print">
                        {(permissions.edit || permissions.delete) && (
                          <ActionMenu>
                            {permissions.edit && <button type="button" className="btn btn-neu btn-sm" disabled={!isEditable} onClick={() => openEdit(e, 'lecturer')}><i className="lni lni-pencil"></i> Edit</button>}
                            {permissions.delete && <button type="button" className="btn btn-neu btn-sm" disabled={!isEditable} onClick={() => setRowDelete(e)}><i className="lni lni-trash-can"></i> Delete</button>}
                          </ActionMenu>
                        )}
                      </td>
                      <td style={{ fontWeight: 600 }}>{e.lecturerName ?? '—'}</td>
                      <td><span className={`badge ${shiftBadge(e.batchTimeName)}`}>{e.batchTimeName}</span></td>
                      <td><strong>{e.dayName}</strong><br /><span className="text-g400" style={{ fontSize: 'var(--fs-xs)' }}>{slotRange(e.startTime, e.endTime, true)}</span></td>
                      <td><strong className="text-b700">{u.code}</strong><br /><span className="text-g400" style={{ fontSize: 'var(--fs-xs)' }}>{entryBatches(e)} ({studentCount(e.headCount)})</span></td>
                      <td>
                        {e.roomCode}{e.roomCapacity != null ? ` (${e.roomCapacity})` : ''} {isOverCapacity(e) && <span className="badge badge-red" style={{ fontSize: 9, padding: '1px 5px' }}>Over</span>}
                        {roomTypeByGuid.get(e.roomGuid) && <><br /><span className="text-g400" style={{ fontSize: 'var(--fs-xs)' }}>{roomTypeByGuid.get(e.roomGuid)}</span></>}
                      </td>
                      <td style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{e.load} hrs</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {lecturerGuid && records.length > shownRecords.length && (
            <div className="text-g500 mt-3" style={{ fontSize: 'var(--fs-xs)' }}>Showing {shownRecords.length} of {records.length} sessions</div>
          )}
        </div>
      </div>

      {editLoading && (
        <div className="modal-overlay open">
          <div className="modal" style={{ maxWidth: 640 }} role="dialog" aria-modal="true" aria-labelledby="tt-slot-loading-title">
            <div className="modal-hdr modal-hdr-blue">
              <div className="modal-title" id="tt-slot-loading-title">Edit Scheduled Slot</div>
              <button type="button" className="modal-close" onClick={() => { editLoadRef.current++; setEditLoading(false) }} aria-label="Close"><i className="lni lni-close"></i></button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 240 }} role="status">
              <i className="lni lni-spinner-arrow spin text-b500" aria-hidden="true" />
              <span style={{ color: 'var(--g500)' }}>Loading slot details…</span>
            </div>
          </div>
        </div>
      )}
      <TimetableSlotModal
        state={modal}
        onClose={() => { setModal(null); closeModal('edit-slot') }}
        intakeGuid={intakeGuid}
        term={termNo}
        days={days}
        slots={modalSlots}
      />
      {rowDelete && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" role="alertdialog" aria-modal="true" aria-labelledby="tt-del-title">
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title" id="tt-del-title">Remove this session?</div>
            <div className="perm-delete-sub">
              {entryUnits(rowDelete).code} · {rowDelete.dayName} {slotRange(rowDelete.startTime, rowDelete.endTime)} · {rowDelete.roomCode}. This can&apos;t be undone.
            </div>
            <div className="perm-delete-actions">
              <button type="button" className="btn btn-neu" onClick={() => setRowDelete(null)} disabled={del.isPending}>Cancel</button>
              <button type="button" className="btn btn-danger" disabled={del.isPending} onClick={() => confirmDelete(rowDelete)}>
                <i className="lni lni-trash-can"></i> {del.isPending ? 'Removing…' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
      <Toast toast={toast} />
    </>
  )
}
