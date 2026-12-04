'use client'
import { useMemo } from 'react'
import { ModalProps } from '../types'
import { useEmployee } from '@/hooks/employee/useEmployees'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { formatDate } from '@/lib/date'
import { EMPLOYEE_MARITAL_STATUSES, formatEmployeeGender, getEmployeeStatusInfo } from '@/lib/api/employee/employee'
import { normalizeTitle, findCategory } from './EmployeeFormModal'

interface ViewEmployeeModalProps extends ModalProps {
  employeeGuid: string | null
  onEdit?: () => void
  canEdit?: boolean
}

function Field({ label, value, mono, wide }: { label: string; value: React.ReactNode; mono?: boolean; wide?: boolean }) {
  return (
    <div style={{ gridColumn: wide ? '1 / -1' : undefined }}>
      <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--g500)', marginBottom: '4px' }}>{label}</div>
      <div className={mono ? 'font-mono' : undefined} style={{ fontSize: mono ? '13px' : '14px', color: 'var(--g900)', fontWeight: 500 }}>{value}</div>
    </div>
  )
}

export function ViewEmployeeModal({ isOpen, onClose, employeeGuid, onEdit, canEdit }: ViewEmployeeModalProps) {
  const { data: employee, isLoading } = useEmployee(employeeGuid)
  // Campus assignment is guid-only on the record (Employee.campusGuids) —
  // resolved to display names against the same GET /academic/campus/dropdown
  // list EmployeeFormModal's own Campus Assignment picker uses.
  const { data: campuses = [] } = useCampusDropdown()
  const campusDisplay = useMemo(() => {
    const guids = employee?.campusGuids ?? []
    if (guids.length === 0) return '—'
    const names = guids.map(g => campuses.find(c => c.campusGuid === g)?.campusName ?? g)
    return names.join(', ')
  }, [employee?.campusGuids, campuses])

  if (!isOpen) return null

  // Server-resolved directly on the record now (2026-09-15) — no more
  // client-side int-keyed lookup against the Department/Designation
  // masters needed for display.
  const deptName = employee?.departmentName ?? '—'
  const designationName = employee?.designationName ?? '—'

  if (isLoading || !employee) {
    return (
      <div className="modal-overlay open" id="view-employee-modal">
        <div className="modal modal-80 modal-flex" style={{ height: 'auto', maxHeight: '85vh' }} onClick={e => e.stopPropagation()}>
          <div className="modal-hdr modal-hdr-blue">
            <div className="modal-title"><i className="lni lni-eye"></i> View Employee</div>
            <button className="modal-close" onClick={onClose}><i className="lni lni-close"></i></button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 240, flex: '1 1 auto' }}>
            <span style={{ color: 'var(--g400)' }}>Loading employee details…</span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="modal-overlay open" id="view-employee-modal">
      {/* Same reasoning as ViewProgrammeModal/ViewFeeStructureModal: modal-80
          modal-flex for the sticky header/footer, but height overridden to
          auto (capped at 85vh) so this single-section form doesn't leave a
          big empty gap the way a fixed 85vh would for content this size. */}
      <div className="modal modal-80 modal-flex" style={{ height: 'auto', maxHeight: '85vh' }} onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title"><i className="lni lni-eye"></i> View Employee — <span className="font-mono">{employee.shortCode}</span></div>
          <button className="modal-close" onClick={onClose}><i className="lni lni-close"></i></button>
        </div>

        <div className="modal-scroll" style={{ padding: '20px clamp(14px, 4vw, 22px)' }}>
          <div className="sec-divider">Personal Details</div>
          <div className="view-detail-grid">
            <Field label="Short Code" value={employee.shortCode} mono />
            <Field label="Category" value={findCategory(employee.category)?.label || '—'} />
            <Field label="Title" value={normalizeTitle(employee.title) || '—'} />
            <Field label="First Name" value={employee.firstName} />
            <Field label="Surname" value={employee.surname} />
            <Field label="Other Name" value={employee.otherName || '—'} />
            <Field label="Email" value={employee.emailId} />
            <Field label="Mobile No." value={employee.phone || '—'} />
            <Field label="ESSL No." value={employee.esslNo || '—'} />
            <Field label="Sex" value={formatEmployeeGender(employee.sex, employee.genderLabel) || '—'} />
            <Field label="Date of Birth" value={formatDate(employee.birthDate)} />
            <Field label="Place of Birth" value={employee.placeOfBirth} />
            <Field label="Country" value={employee.countryName || '—'} />
            <Field label="Has National ID?" value={employee.natId === '0' ? 'Yes' : employee.natId === '1' ? 'No' : '—'} />
            {employee.natId?.trim() !== '1' && (
              <Field label="National ID Number" value={employee.nationalId || '—'} />
            )}
            <Field label="Marital Status" value={employee.maritalStatusLabel || EMPLOYEE_MARITAL_STATUSES[employee.maritalStatus] || '—'} />
            <Field label="Department" value={deptName} />
            <Field label="Designation" value={designationName} />
            <Field label="Campus" value={campusDisplay} />
            <Field label="Approval Status" value={(() => {
              const statusInfo = getEmployeeStatusInfo(employee.isApproved, employee.statusName)
              return (
                <span className={`badge ${statusInfo.badgeClass}`} title={statusInfo.hint}>
                  <span className="bdot"></span>{statusInfo.label}
                </span>
              )
            })()} />
          </div>
        </div>

        <div className="modal-footer">
          <span className="flex-1"></span>
          {canEdit && onEdit && (
            <button className="btn btn-neu" onClick={onEdit}>
              <i className="lni lni-pencil"></i> Edit
            </button>
          )}
          <button className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
