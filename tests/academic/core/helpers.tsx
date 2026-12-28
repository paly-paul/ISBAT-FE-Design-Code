// Shared by the Academic Core tests: the real pages, hooks and request code run
// against a fake server (the mocked lib/api/client), with the app's own
// react-query defaults (src/app/providers.tsx).
import type { ReactElement } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fieldOf } from '../../helpers/ui'

export const NEVER = new Promise<never>(() => {})
export const fail = (message: string) => Promise.reject(new Error(message))
export const ALL = { get: true, view: true, add: true, edit: true, delete: true, execute: true }

export const appClient = () => new QueryClient({
  defaultOptions: { queries: { staleTime: Infinity, retry: false, retryOnMount: false, refetchOnWindowFocus: false }, mutations: { retry: false } },
})

export function show(ui: ReactElement, client = appClient()) {
  return { user: userEvent.setup(), client, ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>) }
}

export const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
export const rowOf = (text: string) => screen.getByText(text).closest('tr') as HTMLElement
export const dateIn = (label: string) => within(fieldOf(label)).getByRole('textbox') as HTMLInputElement
export const setDate = (label: string, ymd: string) => fireEvent.change(dateIn(label), { target: { value: ymd } })

// Opens a column's filter; pickFilter also ticks one choice and clicks OK.
export const openFilter = (column: string) =>
  fireEvent.click(screen.getByText((_, el) => el?.tagName === 'TH' && (el.textContent ?? '').trim() === column))
export async function pickFilter(column: string, choice: string) {
  openFilter(column)
  fireEvent.click(await screen.findByRole('checkbox', { name: choice }))
  fireEvent.click(screen.getByRole('button', { name: 'OK' }))
}

// Opens a row's Actions menu and clicks one of its buttons.
export async function rowAction(text: string, action: string) {
  fireEvent.click(within(rowOf(text)).getAllByRole('button')[0])
  fireEvent.click(await screen.findByRole('button', { name: action }))
}

// The query part of a request, as an object.
export const params = (url: string) => Object.fromEntries(new URL(url, 'http://x').searchParams)
