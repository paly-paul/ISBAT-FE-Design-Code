// Service Tickets (/student/service-tickets) with its real data hooks over a
// fake server: docs/student-unit-tests/5-student-services/SERVICE_TICKETS_UNIT_TESTS.md
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import { pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const api = vi.hoisted(() => ({ getTicketStatuses: vi.fn(), getServiceTicketQueue: vi.fn(), getServiceTicket: vi.fn(), updateServiceTicket: vi.fn() }))
const getCategories = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api/student/serviceTickets', () => api)
vi.mock('@/lib/api/student/serviceCategories', async o => ({ ...(await o<object>()), getServiceCategoryDropdown: getCategories }))

import ServiceTicketsPage from '@/app/student/service-tickets/page'

const TICKET = {
  ticketGuid: 't1', ticketCode: 'TICK2026/1', studentGuid: 's1', studentName: 'Kato Brian', studentRegNo: '022210001',
  serviceCategoryGuid: 'c1', categoryName: 'Library', ticketDate: '2026-10-01T09:00:00Z', status: 1, statusName: 'Open',
  serviceText: 'My library card is not working.', responseText: null as string | null, closedDate: null as string | null,
}
const page = (items: unknown[], totalCount = items.length) => ({ items, totalCount, pageNumber: 1, pageSize: 10 })

beforeEach(() => {
  window.history.replaceState(null, '')
  vi.resetAllMocks()
  api.getTicketStatuses.mockResolvedValue([{ value: 1, name: 'Open' }, { value: 2, name: 'Closed' }, { value: 3, name: 'InProgress' }, { value: 4, name: 'Pending' }])
  getCategories.mockResolvedValue([{ serviceCategoryGuid: 'c1', categoryName: 'Library' }, { serviceCategoryGuid: 'c2', categoryName: 'Finance' }])
  api.getServiceTicketQueue.mockImplementation(async () => page([TICKET]))
  api.getServiceTicket.mockImplementation(async () => ({ ...TICKET }))
  api.updateServiceTicket.mockResolvedValue({})
})

type User = ReturnType<typeof renderUi>['user']
const panel = () => document.querySelector('.modal') as HTMLElement
const response = () => screen.getByPlaceholderText(/Write a response/) as HTMLTextAreaElement
const save = () => screen.getByRole('button', { name: /Save & Notify|Saving/ })
const panelShows = () => [...panel().querySelectorAll('.ss-label')].map(e => e.textContent)
const settle = () => act(() => new Promise<void>(r => setTimeout(r, 30)))

async function openTicket() {
  const r = renderUi(<ServiceTicketsPage />)
  await r.user.click(await screen.findByRole('button', { name: 'Open' }))
  await screen.findByText(TICKET.serviceText)
  await waitFor(() => expect(getCategories).toHaveBeenCalled())
  await settle()
  return r
}
async function pickInPanel(user: User, index: number, option: string) {
  await user.click(panel().querySelectorAll('.ss-label')[index])
  await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle(option))
}

describe('Service Tickets: the list', () => {
  it('asks for the first 10 tickets and shows the total, status names and colours', async () => {
    const row = (n: number, statusName: string) => ({ ...TICKET, ticketGuid: `t${n}`, ticketCode: `C${n}`, statusName })
    api.getServiceTicketQueue.mockResolvedValue(page([row(1, 'Open'), row(2, 'InProgress'), row(3, 'Closed'), row(4, 'Pending'), row(5, 'Other')], 37))
    renderUi(<ServiceTicketsPage />)
    expect(screen.getByText('Loading tickets...')).toBeInTheDocument()
    await screen.findByText('C1')
    expect(api.getServiceTicketQueue).toHaveBeenCalledWith({ page: 1, pageSize: 10, status: undefined, categoryGuid: undefined })
    expect(screen.getByText('37')).toBeInTheDocument()
    const badge = (code: string) => screen.getByText(code).closest('tr')!.querySelector('.badge')!
    expect(badge('C2')).toHaveTextContent('In Progress')
    const classes = ['C1', 'C2', 'C3', 'C4', 'C5'].map(c => badge(c).className)
    expect(new Set(classes).size).toBe(5)
    expect(classes[0]).toContain('amber')
    expect(classes[2]).toContain('green')
  })

  it('shows "—" for a missing name, number, category or date', async () => {
    api.getServiceTicketQueue.mockResolvedValue(page([{ ...TICKET, studentName: null, studentRegNo: null, categoryName: null, ticketDate: null }]))
    renderUi(<ServiceTicketsPage />)
    const row = (await screen.findByText(TICKET.ticketCode)).closest('tr')!
    expect(within(row).getAllByText('—')).toHaveLength(4)
  })

  it('says why loading failed, shows no rows, and Retry loads it', async () => {
    api.getServiceTicketQueue.mockRejectedValueOnce(new AuthError('forbidden', 'You cannot manage tickets.'))
    const { user } = renderUi(<ServiceTicketsPage />)
    expect(await screen.findByText('You cannot manage tickets.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Retry/ }))
    expect(await screen.findByText(TICKET.ticketCode)).toBeInTheDocument()
  })

  it('gives a plain sentence, not the code, when the server gave no reason', async () => {
    api.getServiceTicketQueue.mockRejectedValue(new AuthError('unknown'))
    renderUi(<ServiceTicketsPage />)
    expect(await screen.findByText('Please try again.')).toBeInTheDocument()
    expect(screen.queryByText('unknown')).not.toBeInTheDocument()
  })

  it('dims the rows while the next page loads, and steps back from an emptied last page', async () => {
    let arrive: (v: unknown) => void = () => {}
    api.getServiceTicketQueue.mockResolvedValueOnce(page([TICKET], 11)).mockImplementationOnce(() => new Promise(r => { arrive = r }))
    const { user } = renderUi(<ServiceTicketsPage />)
    await screen.findByText(TICKET.ticketCode)
    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(document.querySelector('tbody')).toHaveStyle({ opacity: '0.6' })
    api.getServiceTicketQueue.mockResolvedValue(page([TICKET], 10))
    await act(async () => arrive(page([], 10)))
    await waitFor(() => expect(api.getServiceTicketQueue).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 })))
    expect(await screen.findByText(TICKET.ticketCode)).toBeInTheDocument()
  })
})

describe('Service Tickets: filters', () => {
  it('sends both filters from page 1; Clear empties them', async () => {
    api.getServiceTicketQueue.mockImplementation(async () => page([TICKET], 30))
    const { user } = renderUi(<ServiceTicketsPage />)
    await screen.findByText(TICKET.ticketCode)
    expect(screen.getByRole('button', { name: /Clear/ })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /Next/ }))
    await pickOptionFor(user, 'Status', 'In Progress')
    expect(api.getServiceTicketQueue).toHaveBeenLastCalledWith({ page: 1, pageSize: 10, status: 3, categoryGuid: undefined })
    await pickOptionFor(user, 'Category', 'Finance')
    expect(api.getServiceTicketQueue).toHaveBeenLastCalledWith({ page: 1, pageSize: 10, status: 3, categoryGuid: 'c2' })
    await user.click(screen.getByRole('button', { name: /Clear/ }))
    expect(shownIn('Status')).toBe('All statuses')
    expect(shownIn('Category')).toBe('All categories')
  })

  it('offers to clear the filters when nothing matches', async () => {
    const { user } = renderUi(<ServiceTicketsPage />)
    await screen.findByText(TICKET.ticketCode)
    api.getServiceTicketQueue.mockResolvedValueOnce(page([]))
    await pickOptionFor(user, 'Status', 'Pending')
    const empty = (await screen.findByText('No tickets match the current filters.')).closest('tr')!
    await user.click(within(empty).getByRole('button'))
    expect(await screen.findByText(TICKET.ticketCode)).toBeInTheDocument()
  })

  it('says why the statuses or categories did not load; the list still works', async () => {
    api.getTicketStatuses.mockRejectedValue(new AuthError('forbidden', 'No access.'))
    getCategories.mockRejectedValue(new AuthError('unknown'))
    renderUi(<ServiceTicketsPage />)
    expect(await screen.findByText('Couldn’t load statuses: No access.')).toBeInTheDocument()
    expect(screen.getByText('Couldn’t load categories.')).toBeInTheDocument()
    expect(await screen.findByText(TICKET.ticketCode)).toBeInTheDocument()
  })
})

describe('Service Tickets: opening a ticket', () => {
  it('shows the student, the request and the saved answers', async () => {
    api.getServiceTicket.mockImplementation(async () => ({ ...TICKET, status: 2, statusName: 'Closed', responseText: 'Card replaced.', closedDate: '2026-10-03T10:00:00Z' }))
    const { user } = await openTicket()
    expect(within(panel()).getByText('Kato Brian')).toBeInTheDocument()
    expect(within(panel()).getByText('022210001')).toBeInTheDocument()
    expect(within(panel()).getByText(/^Raised 01 Oct 2026/)).toBeInTheDocument()
    expect(within(panel()).getByText(/Original Request · Library/)).toBeInTheDocument()
    expect(panelShows()).toEqual(['Library', 'Closed'])
    expect(response()).toHaveValue('Card replaced.')
    expect(screen.getByText('Closed Date')).toBeInTheDocument()
    await pickInPanel(user, 1, 'Open')
    expect(screen.queryByText('Closed Date')).not.toBeInTheDocument()
  })

  it('shows "Loading ticket…", then the reason and Retry when it fails', async () => {
    let fail: (e: Error) => void = () => {}
    api.getServiceTicket.mockImplementationOnce(() => new Promise((_, r) => { fail = r }))
    const { user } = renderUi(<ServiceTicketsPage />)
    await user.click(await screen.findByRole('button', { name: 'Open' }))
    expect(screen.getByText(/Loading ticket…/)).toBeInTheDocument()
    await act(async () => fail(new AuthError('unknown', 'Server busy.')))
    expect(await screen.findByText('Server busy.')).toBeInTheDocument()
    await user.click(within(panel()).getByRole('button', { name: /Retry/ }))
    expect(await screen.findByText(TICKET.serviceText)).toBeInTheDocument()
  })

  it('keeps showing a category that is no longer in the list, and saves it unchanged', async () => {
    api.getServiceTicket.mockImplementation(async () => ({ ...TICKET, serviceCategoryGuid: 'gone', categoryName: 'Old Hostel' }))
    const { user } = await openTicket()
    expect(panelShows()[0]).toBe('Old Hostel')
    await user.type(response(), 'Done')
    await user.click(save())
    expect(api.updateServiceTicket).toHaveBeenCalledWith('t1', { serviceCategoryGuid: 'gone', status: 'Open', responseText: 'Done' })
  })

  it('says so when the statuses or categories did not load, and can still save a response', async () => {
    api.getTicketStatuses.mockRejectedValue(new AuthError('forbidden', 'No access.'))
    getCategories.mockRejectedValue(new AuthError('forbidden', 'No access.'))
    const { user } = await openTicket()
    expect(within(panel()).getByText('Couldn’t load statuses: No access.')).toBeInTheDocument()
    expect(within(panel()).getByText('Couldn’t load categories: No access.')).toBeInTheDocument()
    expect(panelShows()).toEqual(['Library', 'Open'])
    await user.type(response(), 'Done')
    await user.click(save())
    expect(api.updateServiceTicket).toHaveBeenCalledWith('t1', { serviceCategoryGuid: 'c1', status: 'Open', responseText: 'Done' })
  })

  it('asks for a category when the ticket has none', async () => {
    api.getServiceTicket.mockImplementation(async () => ({ ...TICKET, serviceCategoryGuid: null, categoryName: null }))
    const { user } = await openTicket()
    expect(save()).toBeDisabled()
    await user.type(response(), 'Done')
    await user.click(save())
    expect(screen.getByText('Select a category.')).toBeInTheDocument()
    expect(api.updateServiceTicket).not.toHaveBeenCalled()
  })
})

describe('Service Tickets: saving', () => {
  it('can save only while something differs, and counts the response', async () => {
    const { user } = await openTicket()
    expect(save()).toBeDisabled()
    expect(screen.getByTitle('Nothing has changed.')).toBeInTheDocument()
    await user.type(response(), 'ab')
    expect(save()).toBeEnabled()
    expect(screen.getByText('2 / 5,000')).toBeInTheDocument()
    await user.clear(response())
    expect(save()).toBeDisabled()
    await pickInPanel(user, 1, 'Closed')
    expect(save()).toBeEnabled()
    expect(response()).toHaveAttribute('maxlength', '5000')
    fireEvent.change(response(), { target: { value: 'a'.repeat(4500) } })
    expect(screen.getByText('4,500 / 5,000').style.color).toBe('var(--g500)')
    fireEvent.change(response(), { target: { value: 'a'.repeat(4501) } })
    expect(screen.getByText('4,501 / 5,000').style.color).toBe('var(--amber)')
  })

  it('locks the panel while saving, then closes it, confirms and reloads the list', async () => {
    let done: (v: unknown) => void = () => {}
    api.updateServiceTicket.mockImplementationOnce(() => new Promise(r => { done = r }))
    const { user } = await openTicket()
    await pickInPanel(user, 0, 'Finance')
    await pickInPanel(user, 1, 'Closed')
    await user.type(response(), 'Paid')
    await user.click(save())
    expect(await screen.findByRole('button', { name: /Saving\.\.\./ })).toBeDisabled()
    expect(response()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    const loads = api.getServiceTicketQueue.mock.calls.length
    await act(async () => done({}))
    expect(await screen.findByText(`Ticket ${TICKET.ticketCode} has been updated and the student has been notified.`)).toBeInTheDocument()
    expect(api.updateServiceTicket).toHaveBeenCalledWith('t1', { serviceCategoryGuid: 'c2', status: 'Closed', responseText: 'Paid' })
    expect(screen.queryByText(TICKET.serviceText)).not.toBeInTheDocument()
    expect(api.getServiceTicketQueue.mock.calls.length).toBeGreaterThan(loads)
  })

  it.each([
    ['not_found', 'Student was removed.', 'Ticket Not Found', 'Student was removed.', false],
    ['forbidden', 'x', "Couldn't Save Ticket", 'You no longer have access to manage service tickets.', true],
    ['validation_error', 'Response is too long.', "Couldn't Save Ticket", 'Response is too long.', true],
    ['unknown', undefined, "Couldn't Save Ticket", 'Could not save the ticket.', true],
  ])('refused with %s', async (code, message, title, text, staysOpen) => {
    api.updateServiceTicket.mockRejectedValue(new AuthError(code, message))
    const { user } = await openTicket()
    await user.type(response(), 'Hello')
    await user.click(save())
    expect(await screen.findByText(title)).toBeInTheDocument()
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(!!screen.queryByPlaceholderText(/Write a response/)).toBe(staysOpen)
  })

  it('keeps what was typed when the ticket cannot be loaded again after a refusal', async () => {
    const { user } = await openTicket()
    await user.type(response(), 'Hello')
    api.updateServiceTicket.mockRejectedValueOnce(new AuthError('unknown', 'Server down.'))
    api.getServiceTicket.mockRejectedValue(new AuthError('unknown', 'Server down.'))
    await user.click(save())
    await screen.findByText("Couldn't Save Ticket")
    await settle()
    expect(response()).toHaveValue('Hello')
    await user.click(screen.getByRole('button', { name: 'Try Again' }))
    await user.click(save())
    expect(await screen.findByText('Ticket Updated!')).toBeInTheDocument()
  })

  it('keeps what was typed, and takes the rest, when someone else changed the ticket', async () => {
    const { user } = await openTicket()
    await user.type(response(), 'Hello')
    api.updateServiceTicket.mockRejectedValueOnce(new AuthError('unknown', 'Server down.'))
    api.getServiceTicket.mockImplementation(async () => ({ ...TICKET, status: 3, statusName: 'InProgress', responseText: 'Looking into it' }))
    await user.click(save())
    await screen.findByText("Couldn't Save Ticket")
    await waitFor(() => expect(panelShows()).toEqual(['Library', 'In Progress']))
    expect(response()).toHaveValue('Hello')
  })
})

describe('Service Tickets: closing the panel', () => {
  it('closes straight away unchanged, asks first when changed, and ignores a click outside', async () => {
    const { user } = await openTicket()
    await user.click(document.querySelector('.modal-overlay')!)
    expect(screen.getByText(TICKET.serviceText)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByText(TICKET.serviceText)).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Open' }))
    await user.type(await screen.findByPlaceholderText(/Write a response/), 'Hi')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    const ask = screen.getByRole('alertdialog', { name: 'Discard changes?' })
    await user.click(within(ask).getByRole('button', { name: 'Keep editing' }))
    expect(response()).toHaveValue('Hi')
  })
})
