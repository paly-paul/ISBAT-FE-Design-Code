// All Applicants: part 2 — View Applicant pop-up
// (docs/admission-unit-tests/3-records/ALL_APPLICANTS_UNIT_TESTS.md).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderUi } from '../../helpers/ui'

const detailQuery: { data: unknown; isLoading: boolean; isError: boolean; error: unknown } = { data: undefined, isLoading: false, isError: false, error: null }
const detailArgs: unknown[][] = []
vi.mock('@/hooks/admission/useApplicationFiling', () => ({
  useApplicationAllDetail: (...a: unknown[]) => { detailArgs.push(a); return detailQuery },
}))
let programLookupOn = false
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: (_c: unknown, on: boolean) => { programLookupOn = on; return { data: [{ programGuid: 'p9', programName: 'BSc IT' }] } },
}))
vi.mock('@/components/modals/shared/DocumentPreviewModal', () => ({
  DocumentPreviewModal: (p: { isOpen: boolean; title?: string; url: string | null }) => p.isOpen ? <div role="dialog" aria-label="Preview">{p.title} · {p.url}</div> : null,
}))

import { ViewApplicantModal } from '@/components/modals/admission/ViewApplicantModal'

const row = { applicationGuid: 'a1', appRefNo: 'APP20261/1', firstName: 'Nakato Sarah', lastName: null, phone: '256772000111', emailId: 'n@x.com', programName: 'BBA', intakeCode: '20261', createdDate: null, actionLabel: 'Submitted' }
const detail = {
  firstName: 'Nakato', lastName: 'Sarah', gender: 1, genderLabel: null, dob: '2000-01-15T00:00:00', countryName: 'Uganda', nationalId: 'CM123',
  passportNo: 'null', refugeeLabel: 'Yes', refugeeId: 'R-77', campusName: 'Kampala', docVerifiedLabel: 'Verified', verifiedDate: '2026-12-02T00:00:00',
  spName: 'John', spEmail: null, spPhone: null, spCountryName: null, spCountryGuid: null, ref1Name: 'Dr Okello', ref1Phone: '2567', ref1Org: 'ISBAT', ref2Name: null,
  documents: [{ documentType: 'NationalId', uploaded: true, url: 'https://files/id.pdf' }, { documentType: 'Passport', uploaded: false, url: null }],
}

function open(applicant: unknown = row) {
  const onClose = vi.fn()
  const r = renderUi(<ViewApplicantModal isOpen onClose={onClose} applicant={applicant as never} />)
  return { ...r, onClose }
}

beforeEach(() => {
  detailArgs.length = 0
  programLookupOn = false
  Object.assign(detailQuery, { data: detail, isLoading: false, isError: false, error: null })
})

describe('View Applicant pop-up (ViewApplicantModal)', () => {
  it('loads the full record for the row it was opened with', () => {
    open()
    expect(detailArgs.at(-1)).toEqual(['a1', true])
    expect(screen.getByText('APP20261/1')).toBeInTheDocument()
  })

  it('shows nothing without an applicant', () => {
    const { container } = open(null)
    expect(container).toBeEmptyDOMElement()
  })

  it('has three tabs, each with its sections', async () => {
    const { user } = open()
    expect(screen.getAllByRole('tab').map(t => t.textContent?.trim())).toEqual([
      expect.stringMatching(/^Personal Information/), expect.stringMatching(/^Application & Academic/), expect.stringMatching(/^Documents & Sponsor/),
    ])
    for (const h of ['Identity Details', 'Contact Information']) expect(screen.getByText(h)).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Application & Academic/ }))
    for (const h of ['Academic Application', 'Verification']) expect(screen.getByText(h)).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Documents & Sponsor/ }))
    for (const h of ['Uploaded Documents', 'Sponsor Details']) expect(screen.getByText(h)).toBeInTheDocument()
  })

  it('shows a loading message while the record loads', () => {
    Object.assign(detailQuery, { data: undefined, isLoading: true })
    open()
    expect(screen.getByText('Loading applicant details…')).toBeInTheDocument()
  })

  it('Personal tab: full name, gender label, refugee badge, and "—" for the text "null"', () => {
    open()
    expect(screen.getAllByText(/Nakato Sarah/).length).toBeGreaterThan(0)
    expect(screen.getByText('Female')).toBeInTheDocument()
    expect(screen.getByText('Refugee · ID R-77')).toBeInTheDocument()
    expect(screen.getByText('15/01/2000')).toBeInTheDocument()
    expect(screen.getByText('Passport Number').nextSibling).toHaveTextContent('—')
  })

  it('Application tab: status and verified badge with its date', async () => {
    const { user } = open()
    await user.click(screen.getByRole('tab', { name: /Application & Academic/ }))
    expect(screen.getByText('Submitted')).toBeInTheDocument()
    expect(screen.getByText(/Verified · 02\/12\/2026/)).toBeInTheDocument()
    expect(screen.getByText('Kampala')).toBeInTheDocument()
  })

  it('shows "Pending" when documents aren’t verified yet', async () => {
    Object.assign(detailQuery, { data: { ...detail, docVerifiedLabel: null, docVerified: false } })
    const { user } = open()
    await user.click(screen.getByRole('tab', { name: /Application & Academic/ }))
    expect(screen.getByText('Pending')).toBeInTheDocument()
  })

  it('Documents tab: uploaded and missing documents, the count, sponsor and reference', async () => {
    const { user } = open()
    expect(screen.getByRole('tab', { name: /Documents & Sponsor/ })).toHaveTextContent('1')
    await user.click(screen.getByRole('tab', { name: /Documents & Sponsor/ }))
    expect(screen.getByText('National ID')).toBeInTheDocument()
    expect(screen.getByText('Missing')).toBeInTheDocument()
    expect(screen.getByText('John')).toBeInTheDocument()
    expect(screen.getByText('Dr Okello (2567) · ISBAT')).toBeInTheDocument()
    expect(screen.getByText(/1 of 2 documents uploaded/)).toBeInTheDocument()
  })

  it('opens an uploaded document in the preview', async () => {
    const { user } = open()
    await user.click(screen.getByRole('tab', { name: /Documents & Sponsor/ }))
    await user.click(screen.getByRole('button', { name: 'View National ID' }))
    expect(screen.getByRole('dialog', { name: 'Preview' })).toHaveTextContent('National ID · https://files/id.pdf')
  })

  it('falls back to the list row, and says so, when the record can’t load', async () => {
    Object.assign(detailQuery, { data: undefined, isError: true, error: new Error('Application not found.') })
    const { user } = open()
    expect(screen.getByRole('status')).toHaveTextContent('The full record couldn’t be loaded. Showing the details from the applicants list.')
    expect(screen.getAllByText(/Nakato Sarah/).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('tab', { name: /Documents & Sponsor/ }))
    expect(screen.getByText(/Couldn’t load this applicant’s documents — Application not found\./)).toBeInTheDocument()
  })

  it('looks up the programme name only when neither source has one', async () => {
    Object.assign(detailQuery, { data: { ...detail, programName: null, programGuid: 'p9' } })
    const { user } = open({ ...row, programName: 'null' })
    expect(programLookupOn).toBe(true)
    await user.click(screen.getByRole('tab', { name: /Application & Academic/ }))
    expect(screen.getByText('BSc IT')).toBeInTheDocument()
  })

  it('links to the full profile in a new tab', () => {
    open()
    const link = screen.getByRole('link', { name: /View Full Profile/ })
    expect(link).toHaveAttribute('href', '/admission/applicant-profile?applicationGuid=a1')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('closes from ✕ or Close, and stays open on a background click', async () => {
    const { user, onClose } = open()
    await user.click(document.querySelector('.modal-overlay') as HTMLElement)
    expect(onClose).not.toHaveBeenCalled()
    // ✕ (aria-label "Close") and the footer's Close button.
    const [x, close] = screen.getAllByRole('button', { name: 'Close' })
    await user.click(x)
    await user.click(close)
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
