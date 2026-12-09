// Refugee Status: part 3 "Pages"
// (docs/finance-unit-tests/2-payment-collection/REFUGEE_STATUS_UNIT_TESTS.md).
// The Student Lookup (tested on its own) is a stand-in with load / clear
// buttons; every data hook is replaced with fixed data.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { fakeMutation, fieldOf, pickOptionFor, renderUi } from '../../helpers/ui'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
const perms: Record<string, boolean> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms }))

const student: { current: Record<string, unknown> } = { current: {} }
vi.mock('@/components/student/StudentLookup', () => ({
  StudentLookup: (p: { onLoad: (s: unknown) => void; onClear: () => void }) => (
    <div>
      <button onClick={() => p.onLoad(student.current)}>load student</button>
      <button onClick={p.onClear}>clear student</button>
    </div>
  ),
}))
vi.mock('@/hooks/config/useCountries', () => ({
  useCountryDropdown: () => ({ data: [{ countryGuid: 'ug', countryName: 'Uganda' }, { countryGuid: 'ss', countryName: 'South Sudan' }] }),
}))
const details: { current: { data?: unknown; isLoading: boolean } } = { current: { isLoading: false } }
const assign = fakeMutation()
const update = fakeMutation()
const remove = fakeMutation()
vi.mock('@/hooks/student/useRefugee', () => ({
  useStudentRefugeeDetails: (s: string | null) => (s ? details.current : { data: undefined, isLoading: false }),
  useAssignRefugeeStatus: () => assign,
  useUpdateRefugeeStatus: () => update,
  useRemoveRefugeeStatus: () => remove,
}))

import Page from '@/app/finance/refugee-status/page'

type User = ReturnType<typeof renderUi>['user']
const record = (over: Record<string, unknown> = {}) => ({
  studentGuid: 's1', countryGuid: 'ss', countryName: 'South Sudan', refugeeId: 'R-100', remarks: 'UNHCR verified',
  documentUrl: '/uploads/refugee/card.png', refugeeAssignmentStatus: 2, programName: 'Prog from record', semesterName: 'Sem from record', ...over,
})
const load = (user: User) => user.click(screen.getByRole('button', { name: 'load student' }))
const value = (label: string) => screen.getByText(label, { selector: '.b-lbl' }).nextElementSibling!.textContent
const idBox = () => within(fieldOf('Refugee ID')).getByRole('textbox')
const remarksBox = () => within(fieldOf('Remarks')).getByRole('textbox')
const fileInput = () => document.querySelector('input[type="file"]') as HTMLInputElement
const doc = new File(['x'], 'card.pdf', { type: 'application/pdf' })
async function fillForm(user: User) {
  await pickOptionFor(user, 'Country', 'Uganda')
  await user.type(idBox(), ' R-200 ')
  await user.type(remarksBox(), ' Verified ')
  await user.upload(fileInput(), doc)
}

beforeEach(() => {
  push.mockClear()
  for (const k of Object.keys(perms)) delete perms[k]
  Object.assign(perms, { add: true, edit: true, delete: true })
  student.current = { studentGuid: 's1', studentName: 'Alice Tumukunde', studentRegNo: 'REG1', studentNum: 'STU1', programName: 'BBA', semesterName: 'Semester 2' }
  details.current = { data: null, isLoading: false }
  for (const m of [assign, update, remove]) { m.mutate.mockClear(); m.succeedWith({}); m.isPending = false }
})

describe('before and after picking a student', () => {
  it('no student: "No Student Loaded"', () => {
    renderUi(<Page />)
    expect(screen.getByText('No Student Loaded')).toBeInTheDocument()
  })
  it('student picked: the read-only facts', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    expect(value('Student')).toBe('Alice Tumukunde')
    expect(value('Reg No.')).toBe('REG1')
    expect(value('Programme')).toBe('BBA')
    expect(value('Semester')).toBe('Semester 2')
  })
  it('the lookup has no programme or semester: taken from the record', async () => {
    student.current = { studentGuid: 's1', studentName: 'Alice', studentRegNo: null, studentNum: 'STU1' }
    details.current = { data: record(), isLoading: false }
    const { user } = renderUi(<Page />)
    await load(user)
    expect(value('Reg No.')).toBe('STU1')
    expect(value('Programme')).toBe('Prog from record')
    expect(value('Semester')).toBe('Sem from record')
  })
  it('while loading: "…" and "Loading refugee status…"', async () => {
    details.current = { isLoading: true }
    const { user } = renderUi(<Page />)
    await load(user)
    expect(value('Refugee Status')).toBe('…')
    expect(screen.getByText('Loading refugee status…')).toBeInTheDocument()
  })
  it('no record: "Not a refugee" and the grant form', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    expect(value('Refugee Status')).toBe('Not a refugee')
    expect(screen.getByText('Grant Refugee Status')).toBeInTheDocument()
  })
  it('waiting for approval', async () => {
    details.current = { data: record({ refugeeAssignmentStatus: 1 }), isLoading: false }
    const { user } = renderUi(<Page />)
    await load(user)
    expect(value('Refugee Status')).toBe('Pending approval')
    expect(screen.getByText('A refugee status request for this student is pending approval.')).toBeInTheDocument()
  })
  it('approved', async () => {
    details.current = { data: record(), isLoading: false }
    const { user } = renderUi(<Page />)
    await load(user)
    expect(value('Refugee Status')).toBe('Refugee')
    expect(screen.getByText('This student already has refugee status on record.')).toBeInTheDocument()
  })
  it('clearing the student goes back to "No Student Loaded"', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    await user.click(screen.getByRole('button', { name: 'clear student' }))
    expect(screen.getByText('No Student Loaded')).toBeInTheDocument()
  })
})

describe('requesting refugee status', () => {
  it('save with nothing: all four messages', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    await user.click(screen.getByRole('button', { name: /Grant Status/ }))
    for (const t of ['Country is required.', 'Refugee ID is required.', 'Remarks are required.', 'A supporting document is required.']) expect(screen.getByText(t)).toBeInTheDocument()
    expect(assign.mutate).not.toHaveBeenCalled()
  })
  it('the Refugee ID box stops at 20', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    expect(idBox()).toHaveAttribute('maxLength', '20')
  })
  it('a picked file shows its name; fixing a field clears its message', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    await user.click(screen.getByRole('button', { name: /Grant Status/ }))
    await user.upload(fileInput(), doc)
    expect(screen.getByText('card.pdf')).toBeInTheDocument()
    expect(screen.queryByText('A supporting document is required.')).not.toBeInTheDocument()
    await user.type(idBox(), 'R')
    expect(screen.queryByText('Refugee ID is required.')).not.toBeInTheDocument()
  })
  it('save sends country, trimmed ID and remarks, and the document', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    await fillForm(user)
    await user.click(screen.getByRole('button', { name: /Grant Status/ }))
    expect(assign.mutate.mock.calls[0][0]).toEqual({ studentGuid: 's1', countryGuid: 'ug', refugeeId: 'R-200', remarks: 'Verified', document: doc })
  })
  it('saved: goes to Refugee Approval with the "submitted" notice', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    await fillForm(user)
    await user.click(screen.getByRole('button', { name: /Grant Status/ }))
    expect(push).toHaveBeenCalledWith('/student/refugee-approval?studentGuid=s1&notice=submitted')
  })
  it('save fails: "Couldn\'t Grant Refugee Status"', async () => {
    assign.failWith('Refugee ID already used.')
    const { user } = renderUi(<Page />)
    await load(user)
    await fillForm(user)
    await user.click(screen.getByRole('button', { name: /Grant Status/ }))
    expect(screen.getByText("Couldn't Grant Refugee Status")).toBeInTheDocument()
    expect(screen.getByText('Refugee ID already used.')).toBeInTheDocument()
    expect(push).not.toHaveBeenCalled()
  })
  it('while saving: "Saving…" and disabled', async () => {
    assign.isPending = true
    const { user } = renderUi(<Page />)
    await load(user)
    expect(screen.getByRole('button', { name: /Saving…/ })).toBeDisabled()
  })
  it('no add permission: no Grant Status', async () => {
    delete perms.add
    const { user } = renderUi(<Page />)
    await load(user)
    expect(screen.queryByRole('button', { name: /Grant Status/ })).not.toBeInTheDocument()
  })
})

describe('a record on file', () => {
  beforeEach(() => { details.current = { data: record(), isLoading: false } })
  it('Refugee ID and Remarks, read-only', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    expect(idBox()).toHaveValue('R-100')
    expect(idBox()).toHaveAttribute('readonly')
    expect(within(fieldOf('Remarks')).getByRole('textbox')).toHaveValue('UNHCR verified')
  })
  it('no document: "—"', async () => {
    details.current = { data: record({ documentUrl: null }), isLoading: false }
    const { user } = renderUi(<Page />)
    await load(user)
    expect(within(fieldOf('Supporting Document')).getByRole('textbox')).toHaveValue('—')
  })
  it('an image document shows as a picture, with Open in New Tab and Close', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    await user.click(screen.getByRole('button', { name: /View Document/ }))
    expect(screen.getByRole('img', { name: 'Refugee supporting document' })).toHaveAttribute('src', '/uploads/refugee/card.png')
    expect(screen.getByRole('link', { name: /Open in New Tab/ })).toHaveAttribute('href', '/uploads/refugee/card.png')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('img', { name: 'Refugee supporting document' })).not.toBeInTheDocument()
  })
  it('any other document shows in a frame', async () => {
    details.current = { data: record({ documentUrl: '/uploads/refugee/card.pdf' }), isLoading: false }
    const { user } = renderUi(<Page />)
    await load(user)
    await user.click(screen.getByRole('button', { name: /View Document/ }))
    expect(screen.getByTitle('Refugee supporting document').tagName).toBe('IFRAME')
  })
})

describe('editing', () => {
  beforeEach(() => { details.current = { data: record(), isLoading: false } })
  it('Edit opens the form filled in, with no file', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    await user.click(screen.getByRole('button', { name: /Edit/ }))
    expect(screen.getByText('Edit Refugee Status')).toBeInTheDocument()
    expect(within(fieldOf('Country')).getAllByRole('button')[0]).toHaveTextContent('South Sudan')
    expect(idBox()).toHaveValue('R-100')
    expect(remarksBox()).toHaveValue('UNHCR verified')
    expect(screen.getByText('Required — upload the document again, it replaces the one on record')).toBeInTheDocument()
    expect(screen.queryByText('card.png')).not.toBeInTheDocument()
  })
  it('a saved country missing from the list is still shown', async () => {
    details.current = { data: record({ countryGuid: 'cd', countryName: 'DR Congo' }), isLoading: false }
    const { user } = renderUi(<Page />)
    await load(user)
    await user.click(screen.getByRole('button', { name: /Edit/ }))
    expect(within(fieldOf('Country')).getAllByRole('button')[0]).toHaveTextContent('DR Congo')
  })
  it('save without a new document is refused', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    await user.click(screen.getByRole('button', { name: /Edit/ }))
    await user.click(screen.getByRole('button', { name: /Save Changes/ }))
    expect(screen.getByText('A supporting document is required.')).toBeInTheDocument()
    expect(update.mutate).not.toHaveBeenCalled()
  })
  it('saved: goes to Refugee Approval with the "updated" notice', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    await user.click(screen.getByRole('button', { name: /Edit/ }))
    await user.upload(fileInput(), doc)
    await user.click(screen.getByRole('button', { name: /Save Changes/ }))
    expect(update.mutate.mock.calls[0][0]).toEqual({ studentGuid: 's1', countryGuid: 'ss', refugeeId: 'R-100', remarks: 'UNHCR verified', document: doc })
    expect(push).toHaveBeenCalledWith('/student/refugee-approval?studentGuid=s1&notice=updated')
  })
  it('save fails: "Couldn\'t Update Refugee Status"', async () => {
    update.failWith('Student not found')
    const { user } = renderUi(<Page />)
    await load(user)
    await user.click(screen.getByRole('button', { name: /Edit/ }))
    await user.upload(fileInput(), doc)
    await user.click(screen.getByRole('button', { name: /Save Changes/ }))
    expect(screen.getByText("Couldn't Update Refugee Status")).toBeInTheDocument()
    expect(screen.getByText('Student not found')).toBeInTheDocument()
  })
  it('Cancel goes back to the read-only record', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    await user.click(screen.getByRole('button', { name: /Edit/ }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('Refugee Status on Record')).toBeInTheDocument()
  })
  it('no edit permission: no Edit', async () => {
    delete perms.edit
    const { user } = renderUi(<Page />)
    await load(user)
    expect(screen.queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument()
  })
})

describe('removing', () => {
  beforeEach(() => { details.current = { data: record(), isLoading: false } })
  it('removes straight away and goes to Fee Structure Transfer', async () => {
    const { user } = renderUi(<Page />)
    await load(user)
    await user.click(screen.getByRole('button', { name: /Remove Status/ }))
    expect(remove.mutate.mock.calls[0][0]).toBe('s1')
    expect(push).toHaveBeenCalledWith('/student/fee-structure-transfer?studentGuid=s1&notice=refugee-removed')
  })
  it('remove fails: "Couldn\'t Remove Refugee Status"', async () => {
    remove.failWith('Has pending invoices.')
    const { user } = renderUi(<Page />)
    await load(user)
    await user.click(screen.getByRole('button', { name: /Remove Status/ }))
    expect(screen.getByText("Couldn't Remove Refugee Status")).toBeInTheDocument()
    expect(screen.getByText('Has pending invoices.')).toBeInTheDocument()
  })
  it('while removing: "Removing…"', async () => {
    remove.isPending = true
    const { user } = renderUi(<Page />)
    await load(user)
    expect(screen.getByRole('button', { name: /Removing…/ })).toBeDisabled()
  })
  it('no delete permission: no Remove Status', async () => {
    delete perms.delete
    const { user } = renderUi(<Page />)
    await load(user)
    expect(screen.queryByRole('button', { name: /Remove Status/ })).not.toBeInTheDocument()
  })
})
