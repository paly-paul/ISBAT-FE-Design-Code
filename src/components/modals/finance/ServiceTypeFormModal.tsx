'use client'
import { useState } from 'react'
import { ModalProps } from '../types'
import { SuccessPopup } from '../shared/SuccessPopup'
import { FailurePopup } from '../shared/FailurePopup'
import { AuthError } from '@/lib/api/client'
import { ServiceType, isServiceTypeGone, useCreateServiceType, useUpdateServiceType } from '@/hooks/finance/useServiceTypes'

// post-service-type.md, put-service-type.md.
const NAME_MAX = 50

// Add (serviceType null) and Edit share this form. The page mounts it only
// while it's open, so the field starts from the row being edited.
interface ServiceTypeFormModalProps extends ModalProps {
  serviceType: ServiceType | null
}

export function ServiceTypeFormModal({ isOpen, onClose, showToast, serviceType }: ServiceTypeFormModalProps) {
  const isEdit = !!serviceType
  const [serviceName, setServiceName] = useState(serviceType?.serviceName ?? '')
  const [nameError, setNameError]     = useState('')
  const [failure, setFailure]         = useState<string | null>(null)
  const [saved, setSaved]             = useState(false)
  const createServiceType = useCreateServiceType()
  const updateServiceType = useUpdateServiceType()
  const isPending = createServiceType.isPending || updateServiceType.isPending

  if (!isOpen) return null

  function handleSubmit() {
    if (isPending) return
    const name = serviceName.trim()
    if (!name) { setNameError('Service name is required'); return }
    if (name.length > NAME_MAX) { setNameError(`Service name must be ${NAME_MAX} characters or fewer`); return }

    const onSuccess = () => setSaved(true)
    const onError = (error: Error) => {
      // Deleted by someone else: nothing left to edit, and the list reloads.
      if (isServiceTypeGone(error)) { showToast(error.message || 'Service type not found.', 'error'); onClose(); return }
      // A missing, too long or duplicate name can be fixed in the field.
      if (error instanceof AuthError && (error.code === 'conflict' || error.code === 'validation_error')) { setNameError(error.message); return }
      setFailure(error.message || `Failed to ${isEdit ? 'update' : 'add'} service type. Please try again.`)
    }

    if (serviceType) updateServiceType.mutate({ guid: serviceType.serviceTypeGuid, input: { serviceName: name } }, { onSuccess, onError })
    else createServiceType.mutate({ serviceName: name }, { onSuccess, onError })
  }

  if (saved) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 400 }}>
          <SuccessPopup
            title={isEdit ? 'Service Type Updated!' : 'Service Type Added!'}
            subtitle={isEdit ? 'Your changes have been saved successfully.' : 'The new service type has been saved successfully.'}
            onClose={onClose}
          />
        </div>
      </div>
    )
  }

  if (failure) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 400 }}>
          <FailurePopup title={isEdit ? "Couldn't Update Service Type" : "Couldn't Add Service Type"} subtitle={failure} onClose={() => setFailure(null)} />
        </div>
      </div>
    )
  }

  return (
    <div className="modal-overlay open">
      <div className="modal modal-md" role="dialog" aria-modal="true" aria-labelledby="service-type-title">
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title" id="service-type-title"><i className={`lni ${isEdit ? 'lni-pencil' : 'lni-layers'}`}></i> {isEdit ? 'Edit Service Type' : 'Add Service Type'}</div>
          <button className="modal-close" aria-label="Close" onClick={onClose}><i className="lni lni-close"></i></button>
        </div>
        <form onSubmit={e => { e.preventDefault(); handleSubmit() }}>
          <div className="fg">
            <label className="lbl" htmlFor="service-type-name">Service Name <span className="req">*</span></label>
            <input
              id="service-type-name"
              className="ctrl"
              type="text"
              placeholder="e.g. Hostel"
              maxLength={NAME_MAX}
              autoFocus
              value={serviceName}
              onChange={e => { setServiceName(e.target.value); setNameError('') }}
              aria-invalid={!!nameError}
              aria-describedby={nameError ? 'service-type-name-error' : undefined}
              style={nameError ? { borderColor: 'var(--red)' } : undefined}
            />
            {nameError && <p id="service-type-name-error" role="alert" className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{nameError}</p>}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-neu" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={isPending}>
              <i className="lni lni-checkmark"></i> {isPending ? (isEdit ? 'Updating…' : 'Adding…') : (isEdit ? 'Update Service Type' : 'Add Service Type')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
