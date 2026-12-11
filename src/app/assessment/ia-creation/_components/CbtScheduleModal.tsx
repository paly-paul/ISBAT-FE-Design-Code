'use client'

import { useState, useEffect, useRef } from 'react'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { SearchSelect } from '@/components/SearchSelect'
import DatePicker from '@/components/DatePicker'
import TimePicker from '@/components/TimePicker'
import { useIaTestSchedule, useUpdateIaTestSchedule } from '@/hooks/assessment/useIaTestSchedule'
import { useExamRulesDropdown } from '@/hooks/assessment/useExamRules'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { ExamRuleLookupModal } from './ExamRuleLookupModal'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { PublishScheduleConfirmationModal } from '@/components/modals/shared/PublishScheduleConfirmationModal'

interface CbtScheduleModalProps {
  isOpen: boolean
  onClose: () => void
  testGuid: string | null
  unitCode: string
  unitName: string
}

function getTodayYmd(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function CbtScheduleModal({ isOpen, onClose, testGuid, unitCode, unitName }: CbtScheduleModalProps) {
  const permissions = usePagePermissions('/assessment/ia-creation')
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const modalBodyRef = useRef<HTMLDivElement | null>(null)
  const [saved, setSaved] = useState(false)
  const [publishConfirmationOpen, setPublishConfirmationOpen] = useState(false)

  // Fetch current schedule
  const { data: schedule, isLoading } = useIaTestSchedule(testGuid)
  const updateMut = useUpdateIaTestSchedule(testGuid || '')
  const isPublished = schedule?.publishStatus === 1

  // Form State
  const [startDate, setStartDate] = useState('')
  const [startTime, setStartTime] = useState('')
  const startTimePendingRef = useRef(false)
  const [endDate, setEndDate] = useState('')
  const [endTime, setEndTime] = useState('')
  const endTimePendingRef = useRef(false)
  const [duration, setDuration] = useState<number | ''>(90)
  const [maxMark, setMaxMark] = useState<number | ''>(15)
  const [testType, setTestType] = useState<number>(0)
  const [publishStatus, setPublishStatus] = useState<number>(0)
  const [examRuleGuid, setExamRuleGuid] = useState<string>('')
  const [lookupOpen, setLookupOpen] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // If a schedule already exists (edit mode), allow past dates so the
  // existing saved dates don't trigger a "before date" error on open.
  const isEditMode = Boolean(schedule?.scheduledStartDateTime)
  const minStartYmd = isEditMode ? undefined : getTodayYmd()
  const minEndYmd = isEditMode ? undefined : (startDate || getTodayYmd())

  function handleStartDateChange(d: string) {
    setFormError(null)
    const today = getTodayYmd()
    if (!isEditMode && d && d < today) {
      setFailurePopup({ title: 'Invalid Date', subtitle: 'Before date is not possible' })
      return
    }
    setStartDate(d)
    if (d && endDate && endDate < d) {
      setFailurePopup({ title: 'Invalid Date', subtitle: 'Before date is not possible' })
      setEndDate('')
    }
  }

  function handleEndDateChange(d: string) {
    const today = getTodayYmd()
    const minAllowed = startDate || today
    if (!isEditMode && d && d < minAllowed) {
      setFailurePopup({ title: 'Invalid Date', subtitle: 'Before date is not possible' })
      return
    }
    setEndDate(d)
  }

  function handleEndTimeDone() {
    const t = endTime
    if (startDate && endDate && startDate === endDate && startTime && t && t <= startTime) {
      setFailurePopup({ title: 'Invalid Time', subtitle: 'End Time must be after Start Time' })
    }
  }

  function handleStartTimeDone() {
    const t = startTime
    if (startDate && endDate && startDate === endDate && t && endTime && endTime <= t) {
      setFailurePopup({ title: 'Invalid Time', subtitle: 'End Time must be after Start Time' })
    }
  }

  function handleEndTimeChange(t: string) {
    setEndTime(t)
  }

  // Fetch Exam Rules for the dropdown (auth-only unpaged endpoint)
  const { data: activeRules = [], isLoading: rulesLoading } = useExamRulesDropdown(isOpen)
  const ruleOptions = activeRules.map(r => ({
    value: r.examRuleGuid,
    label: `${r.ruleCode} - ${r.ruleName}`
  }))

  // Populate form when data loads
  useEffect(() => {
    if (schedule && isOpen) {
      startTimePendingRef.current = false
      endTimePendingRef.current = false
      if (schedule.scheduledStartDateTime) {
        const [d, t] = schedule.scheduledStartDateTime.split('T')
        setStartDate(d)
        setStartTime(t.slice(0, 5))
      } else {
        setStartDate('')
        setStartTime('')
      }
      
      if (schedule.scheduledEndDateTime) {
        const [d, t] = schedule.scheduledEndDateTime.split('T')
        setEndDate(d)
        setEndTime(t.slice(0, 5))
      } else {
        setEndDate('')
        setEndTime('')
      }
      const isAlreadyScheduled = Boolean(schedule.scheduledStartDateTime && schedule.scheduledEndDateTime)
      if (isAlreadyScheduled && schedule.durationMinutes) {
        setDuration(schedule.durationMinutes)
      } else {
        setDuration(90)
      }
      setMaxMark(schedule.maxMark && schedule.maxMark > 0 ? schedule.maxMark : 15)
      setTestType(schedule.testType ?? 0)
      setPublishStatus(schedule.publishStatus ?? 0)
      if (schedule.examRuleGuid) {
        setExamRuleGuid(schedule.examRuleGuid)
      } else {
        setExamRuleGuid('')
      }
    } else if (!isOpen) {
        // reset form when closed
        setStartDate('')
        setStartTime('')
        startTimePendingRef.current = false
        setEndDate('')
        setEndTime('')
        endTimePendingRef.current = false
        setDuration(90)
        setMaxMark(15)
        setTestType(0)
        setPublishStatus(0)
        setExamRuleGuid('')
    }
  }, [schedule, isOpen])

  async function persistSchedule() {
    const effectiveMaxMark = typeof maxMark === 'number' && maxMark > 0 ? maxMark : (schedule?.maxMark && schedule.maxMark > 0 ? schedule.maxMark : 15)

    try {
      await updateMut.mutateAsync({
        scheduledStartDateTime: `${startDate}T${startTime}:00`,
        scheduledEndDateTime: `${endDate}T${endTime}:00`,
        maxMark: effectiveMaxMark,
        durationMinutes: Number(duration),
        testType: testType,
        publishStatus,
        examRuleGuid,
      })
      setSaved(true)
    } catch (err: any) {
      const errorMsg = extractApiErrorMessage(err, 'Failed to save schedule.')
      setFormError(errorMsg)
    }
  }

  async function handleSave() {
    if (!testGuid || isPublished) return
    setFormError(null)

    if (startTimePendingRef.current || endTimePendingRef.current) {
      setFormError('Please complete or correct the Start and End Time fields.')
      return
    }
    if (!startDate || !startTime || !endDate || !endTime) {
      setFormError('Start and End Date/Time are required')
      return
    }
    const startDt = new Date(`${startDate}T${startTime}`)
    const endDt = new Date(`${endDate}T${endTime}`)

    if (endDt <= startDt) {
      setFormError('End Date/Time must be after Start Date/Time')
      return
    }
    if (duration === '' || duration <= 0) {
      setFormError('Duration must be greater than 0')
      return
    }
    if (!examRuleGuid) {
      setFormError('Exam rule is required.')
      return
    }
    if (publishStatus === 1 && !isPublished) {
      setPublishConfirmationOpen(true)
      return
    }

    await persistSchedule()
  }

  if (!isOpen) return null

  if (saved) {
    return (
      <SuccessPopupModal
        title="Class Test Scheduled!"
        subtitle="The class test schedule has been saved successfully."
        onClose={() => { setSaved(false); onClose() }}
      />
    )
  }

  return (
    <div className="modal-overlay open">
      <div className="modal modal-md" style={{ maxWidth: '700px', borderRadius: '12px', height: 'auto', maxHeight: '90vh', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="modal-hdr modal-hdr-blue" style={{ display: 'flex', alignItems: 'center', padding: '16px 20px' }}>
          <div className="modal-title text-white font-medium text-base" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <i className="lni lni-calendar" style={{ fontSize: '18px' }}></i> Schedule Class Test (CBT)
          </div>
          <button className="modal-close text-white hover:text-white/80 transition-colors" onClick={onClose} style={{ marginLeft: 'auto', background: 'transparent', border: 'none', cursor: 'pointer' }}>
            <i className="lni lni-close" style={{ fontSize: '18px' }}></i>
          </button>
        </div>

        {/* Content */}
        <div ref={modalBodyRef} className="p-6 bg-white overflow-y-auto" style={{ maxHeight: 'calc(90vh - 60px)' }}>
          <div className={`transition-opacity duration-300 ${isLoading ? 'opacity-50 pointer-events-none' : 'opacity-100'}`}>
            
            <div className="mb-6 border-b border-slate-200 pb-4">
                <div className="text-sm text-slate-500 font-medium mb-1">Class Test for Subject:</div>
                <div className="text-lg font-semibold text-slate-900">
                    {unitCode} — {unitName}
                </div>
            </div>
            {isPublished && (
              <div role="status" className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                Published - locked
              </div>
            )}

            {/* ASM-045: Notice to upload question paper before scheduling */}
            <div className="mb-6 p-3.5 bg-amber-50/90 border border-amber-200 rounded-lg flex items-start gap-3 text-xs text-amber-900 shadow-xs">
              <i className="lni lni-warning text-amber-600 text-base shrink-0 mt-0.5"></i>
              <div className="leading-relaxed">
                <span className="font-semibold text-amber-950">Notice:</span> Please ensure the question paper is uploaded before scheduling the exam.
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Dates */}
              <div>
                <label className="lbl">Start Date & Time <span className="text-red-500">*</span></label>
                <div className="flex gap-2 mt-1">
                  <div className="flex-1">
                    <DatePicker 
                      value={startDate} 
                      onChange={handleStartDateChange} 
                      disabled={isPublished}
                      minYmd={minStartYmd} 
                      rangeMessage="Before date is not possible"
                      onError={msg => setFailurePopup({ title: 'Invalid Date', subtitle: msg })}
                    />
                  </div>
                  <div className="w-[140px]">
                    <TimePicker
                      value={startTime}
                      onChange={setStartTime}
                      disabled={isPublished}
                      onDone={handleStartTimeDone}
                      onPendingInputChange={isPending => { startTimePendingRef.current = isPending }}
                    />
                  </div>
                </div>
              </div>
              <div>
                <label className="lbl">End Date & Time <span className="text-red-500">*</span></label>
                <div className="flex gap-2 mt-1">
                  <div className="flex-1">
                    <DatePicker 
                      value={endDate} 
                      onChange={handleEndDateChange} 
                      disabled={isPublished}
                      minYmd={minEndYmd} 
                      rangeMessage="Before date is not possible"
                      onError={msg => setFailurePopup({ title: 'Invalid Date', subtitle: msg })}
                    />
                  </div>
                  <div className="w-[140px]">
                    <TimePicker
                      value={endTime}
                      onChange={handleEndTimeChange}
                      disabled={isPublished}
                      onDone={handleEndTimeDone}
                      onPendingInputChange={isPending => { endTimePendingRef.current = isPending }}
                    />
                  </div>
                </div>
              </div>

              {/* Marks & Duration */}
              <div className="hidden">
                <label className="lbl">Max Mark <span className="text-red-500">*</span></label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="ctrl w-full mt-1"
                  value={maxMark}
                  disabled={isPublished}
                  onChange={e => setMaxMark(e.target.value === '' ? '' : Number(e.target.value))}
                />
              </div>
              <div>
                <label className="lbl">Duration (mins) <span className="text-red-500">*</span></label>
                <input
                  type="number"
                  min="1"
                  className="ctrl w-full mt-1"
                  value={duration}
                  disabled={isPublished}
                  onChange={e => setDuration(e.target.value === '' ? '' : Number(e.target.value))}
                />
              </div>

              {/* Type */}
              <div>
                <label className="lbl">Test Type</label>
                <div className="flex gap-4 mt-2">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      name="testType"
                      disabled={isPublished}
                      checked={testType === 0}
                      onChange={() => setTestType(0)}
                    />
                    Online
                  </label>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      name="testType"
                      disabled={isPublished}
                      checked={testType === 1}
                      onChange={() => setTestType(1)}
                    />
                    Offline
                  </label>
                </div>
              </div>

              {/* Publish Status */}
              <div>
                <label className="lbl">Publish Status</label>
                <div className="flex gap-4 mt-2">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      name="publishStatus"
                      disabled={isPublished}
                      checked={publishStatus === 0}
                      onChange={() => setPublishStatus(0)}
                    />
                    Not publish to student
                  </label>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      name="publishStatus"
                      disabled={isPublished}
                      checked={publishStatus === 1}
                      onChange={() => setPublishStatus(1)}
                    />
                    Publish to student
                  </label>
                </div>
              </div>

              {/* Exam Rule Picker */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="lbl mb-0">Exam Rule <span className="text-red-500">*</span></label>
                  <button 
                    className="text-[13px] text-[#3a6bc9] hover:underline" 
                    onClick={() => setLookupOpen(true)}
                    disabled={isPublished}
                  >
                    View Rule Details
                  </button>
                </div>
                <SearchSelect
                  options={ruleOptions}
                  value={examRuleGuid}
                  onChange={val => setExamRuleGuid(val)}
                  placeholder={rulesLoading ? "Loading rules..." : "Select Exam Rule..."}
                  className="w-full mt-1"
                  disabled={isLoading || rulesLoading || isPublished}
                />
              </div>
            </div>

            {/* Footer */}
            <div className="mt-6 pt-6 border-t border-slate-200">
              {formError && (
                <div className="mb-4 p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3 text-xs text-red-900 shadow-xs">
                  <i className="lni lni-warning text-red-600 text-base shrink-0 mt-0.5"></i>
                  <div className="leading-relaxed font-semibold">{formError}</div>
                </div>
              )}
              <div className="flex justify-end gap-3">
                <button className="btn btn-neu" onClick={onClose} disabled={updateMut.isPending}>
                  Cancel
                </button>
                {(permissions.add || permissions.edit) && (
                <button
                  className="btn btn-primary"
                  onClick={handleSave}
                  disabled={updateMut.isPending || isLoading || isPublished}
                >
                  {isPublished ? 'Published - locked' : updateMut.isPending ? 'Saving...' : 'Save Schedule'}
                </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      {failurePopup && (
        <FailurePopupModal
          title={failurePopup.title}
          subtitle={failurePopup.subtitle}
          onClose={() => setFailurePopup(null)}
        />
      )}
      <ExamRuleLookupModal 
        isOpen={lookupOpen} 
        onClose={() => setLookupOpen(false)} 
        onSelect={guid => setExamRuleGuid(guid)} 
        selectedGuid={examRuleGuid}
      />
      <PublishScheduleConfirmationModal
        isOpen={publishConfirmationOpen}
        onClose={() => setPublishConfirmationOpen(false)}
        onConfirm={() => {
          setPublishConfirmationOpen(false)
          void persistSchedule()
        }}
        isSubmitting={updateMut.isPending}
      />
    </div>
  )
}
