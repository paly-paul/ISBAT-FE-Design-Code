import { ReactElement, ReactNode } from 'react'
import { vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

// A fresh react-query client per test: no retries, nothing cached between tests.
export function makeQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } })
}

export function withQueryClient(client = makeQueryClient()) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

export function renderUi(ui: ReactElement) {
  const user = userEvent.setup()
  return { user, ...render(ui, { wrapper: withQueryClient() }) }
}

// Opens a SearchSelect (found by the text on its trigger, e.g. its
// placeholder) and clicks the option with that label.
export async function pickOption(user: ReturnType<typeof userEvent.setup>, trigger: string | RegExp, option: string) {
  await user.click(screen.getByRole('button', { name: trigger }))
  const list = document.querySelector('.ss-drop') as HTMLElement
  await user.click(within(list).getByTitle(option))
}

// Same, for a SearchSelect found by its field label (for forms where several
// dropdowns share one placeholder). The label must sit in the same `.fg`.
export async function pickOptionFor(user: ReturnType<typeof userEvent.setup>, label: string, option: string) {
  const field = fieldOf(label)
  await user.click(within(field).getAllByRole('button')[0])
  const list = document.querySelector('.ss-drop') as HTMLElement
  await user.click(within(list).getByTitle(option))
}

// The `.fg` form field whose label reads `label` (a trailing * is ignored).
export function fieldOf(label: string): HTMLElement {
  return screen.getByText((_, el) => !!el && el.classList.contains('lbl') && (el.textContent ?? '').replace('*', '').trim() === label).closest('.fg') as HTMLElement
}

// What a SearchSelect in that field currently shows (its label or placeholder).
export function shownIn(label: string): string {
  return fieldOf(label).querySelector('.ss-label')?.textContent ?? ''
}

// A mutation stand-in with the same mutate(vars, { onSuccess, onError }) shape
// as react-query's, so a test decides how the "server" answers.
export function fakeMutation<V = unknown, R = unknown>() {
  const state = { isPending: false }
  let answer: { ok: true; value?: R } | { ok: false; error: Error } = { ok: true }
  const mutate = vi.fn((vars: V, opts?: { onSuccess?: (r: R) => void; onError?: (e: Error) => void }) => {
    if (answer.ok) opts?.onSuccess?.(answer.value as R)
    else opts?.onError?.(answer.error)
  })
  return {
    mutate,
    mutateAsync: vi.fn(async (_vars?: V) => { if (answer.ok) return answer.value as R; throw answer.error }),
    get isPending() { return state.isPending },
    set isPending(v: boolean) { state.isPending = v },
    succeedWith(value?: R) { answer = { ok: true, value } },
    failWith(message: string) { answer = { ok: false, error: new Error(message) } },
  }
}
