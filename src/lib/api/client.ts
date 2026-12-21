import { sanitizeGatewayErrorText } from '../errorMessages'
import { loginUrlForCurrentPage } from '../loginNext'
import { allowUnload } from '../leaveGuard'
import { clearSessionIdentity } from '../session'

// Skip ngrok's browser warning page for local gateway requests.
const NGROK_HEADERS = { 'ngrok-skip-browser-warning': 'true' }

// Every request stays same-origin (`/api/...`): CloudFront routes /api/* to
// the gateway in production, and next.config.mjs's rewrite does it for
// `next dev` / Vercel. Same-origin also lets httpOnly cookies like
// erp_refresh be sent. The gateway URL is deliberately never read here — a
// NEXT_PUBLIC_* var is inlined into the client bundle, which exposed the
// backend URL to anyone viewing the JS.
function buildUrl(path: string): string {
  return path
}

export class AuthError extends Error {
  constructor(
    public readonly code: string,
    message?: string,
    // Every entry of the envelope's errors[] — `message` only carries the
    // first. Set by apiPost; e.g. a bulk import's per-row problems.
    public readonly errors?: string[],
    public readonly status?: number,
  ) {
    super(message ?? code)
    this.name = 'AuthError'
  }
}

// These auth routes should not trigger a refresh loop.
// Public password flows and the public ID card check too: a 401 there must
// not try to refresh a session (or send the visitor to the login page).
const AUTH_ENDPOINTS = ['/auth/login', '/auth/refresh', '/auth/logout', '/auth/forgot-password', '/auth/reset-password', '/auth/validate-setup-token', '/auth/set-password', '/id-cards/verify']

function isAuthEndpoint(path: string): boolean {
  return AUTH_ENDPOINTS.some(endpoint => path.includes(endpoint))
}

interface RefreshData {
  displayName?: string
  employeeName?: string
  department?: string
  designation?: string
  employeeGuid?: string
  userGuid?: string
  userId?: string
  uuid?: string
}

// ── Session refresh ──
// erp_refresh is single-use: every /auth/refresh rotates it, and sending one
// that was already used revokes ALL of the user's sessions and clears the
// cookies (post-refresh.md). Cookies are shared by every tab of the browser,
// so two tabs refreshing at the same moment would send the same token and
// log the user out everywhere. Every refresh therefore runs under one Web
// Lock shared by all tabs, and a tab that waited on the lock first checks
// whether another tab already refreshed after its own request was sent; if
// so, the new cookie is already in the jar and it just re-sends the request.

const REFRESH_LOCK = 'erp-session-refresh'
const LAST_REFRESH_KEY = 'erp_last_refresh_at'
export const RATE_LIMIT_CODE = 'rate_limit_exceeded'
const RATE_LIMIT_MESSAGE = 'Too many requests right now. Please wait a minute and try again.'

function readLastRefresh(): number {
  try { return Number(localStorage.getItem(LAST_REFRESH_KEY)) || 0 } catch { return 0 }
}
function writeLastRefresh() {
  try { localStorage.setItem(LAST_REFRESH_KEY, String(Date.now())) } catch { /* storage blocked: the lock still serialises refreshes */ }
}

// Runs fn while holding the cross-tab refresh lock. Web Locks need a secure
// context (https or localhost); without them this falls back to running fn
// directly, which is the old per-tab behaviour.
function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    // request() resolves with fn's own resolved value; this lib.dom version
    // types it as Promise<Promise<T>> because it doesn't unwrap.
    return navigator.locks.request(REFRESH_LOCK, fn) as unknown as Promise<T>
  }
  return fn()
}

// The raw call. Uses fetch directly (not apiPost) so a 429 can be told apart
// by status even when the rate limiter sends no JSON body.
async function postRefresh(): Promise<RefreshData> {
  const res = await fetch(buildUrl('/api/v1/users/auth/refresh'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...NGROK_HEADERS },
    credentials: 'include',
    body: '{}',
  })
  const envelope = (await readJsonNullingText(res).catch(() => null)) as ApiEnvelope<RefreshData | null> | null
  if (res.status === 429 || envelope?.code === RATE_LIMIT_CODE) throw new AuthError(RATE_LIMIT_CODE, RATE_LIMIT_MESSAGE)
  if (!res.ok || (envelope && !envelope.success)) {
    const { code, message } = extractErrorInfo(envelope)
    throw new AuthError(code === 'unknown' ? 'unauthorized' : code, message)
  }
  writeLastRefresh()
  return envelope?.data ?? {}
}

// Always refreshes (under the lock) and returns the user. Used by
// src/lib/auth.ts's refreshSession(), which needs the UserDto on layout
// mount. The in-flight promise also dedupes callers within this tab.
let refreshInFlight: Promise<RefreshData> | null = null

export function refreshAccessToken(): Promise<RefreshData> {
  if (!refreshInFlight) {
    refreshInFlight = withRefreshLock(postRefresh).finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight
}

// For a request that came back 401: refresh only if no tab has refreshed
// since that request was sent. Requests from this tab that fail together
// queue on the same lock, so only the first actually refreshes.
function ensureFreshSession(sentAt: number): Promise<void> {
  return withRefreshLock(async () => {
    if (readLastRefresh() > sentAt) return
    await postRefresh()
  })
}

// When each request was sent, read by handleUnauthorized on a 401.
const sentAtByResponse = new WeakMap<Response, number>()

function send(path: string, init: RequestInit): Promise<Response> {
  const sentAt = Date.now()
  return fetch(buildUrl(path), init).then(res => {
    sentAtByResponse.set(res, sentAt)
    return res
  })
}

function redirectToLogin(triggeredBy: string, cause: unknown) {
  // Logged before navigating away — once the redirect fires, the tab reloads
  // and this context would otherwise be lost, making a "why did I get logged
  // out on this page" report impossible to root-cause after the fact.
  if (typeof window !== 'undefined') {
    clearSessionIdentity()
    if (window.location.pathname.startsWith('/login')) return
    console.warn(
      `[auth] Redirecting to /login/staff — refresh failed after a 401 from "${triggeredBy}".`,
      cause,
    )
    // /login (the portal selector) rather than /login/staff directly used to
    // strand the cashier/registrar on a "pick your portal" screen instead of
    // straight back at a login form — every module this session's own
    // refresh timer actually guards (academic/finance/admission/employee/
    // config/assessment, and the staff-facing student-records pages under
    // /student) is staff-only, so /login/staff is always the right target
    // here, not a guess between portals.
    // ?next= brings the user back to this page once they've signed in again.
    allowUnload() // the session is gone; the redirect can't wait on a prompt
    window.location.href = loginUrlForCurrentPage()
  }
}

// No retry after a failed refresh: per post-refresh.md the backend has
// already revoked the session and cleared the cookies by then, so a second
// attempt can't succeed and only spends the /auth rate limit. Cross-tab
// collisions, which that retry was meant to cover, can't happen under the
// lock above.

// `triggeredBy` is the path of the original request whose 401 kicked this
// off — purely for diagnostics, see redirectToLogin() above. A rate limit
// (429) is not a dead session: the request fails with that message once and
// the user stays where they are.
async function handleUnauthorized(triggeredBy: string, res: Response): Promise<void> {
  try {
    await ensureFreshSession(sentAtByResponse.get(res) ?? Date.now())
  } catch (err) {
    if (err instanceof AuthError && err.code !== RATE_LIMIT_CODE) redirectToLogin(triggeredBy, err)
    throw err
  }
}

// Some auth endpoints still use the older plain JSON format.
export async function post<T>(path: string, body: unknown, retried = false): Promise<T> {
  const res = await send(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...NGROK_HEADERS },
    credentials: 'include',
    body: JSON.stringify(body),
  })

  if (res.status === 401 && !isAuthEndpoint(path) && !retried) {
    await handleUnauthorized(path, res)
    return post<T>(path, body, true)
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ code: 'unknown' }))
    // Envelope refusals carry their text in errors[0] (e.g. the NCHE / Guild
    // cancel guards); the older plain format only has `message`.
    const firstError = Array.isArray(err.errors) ? err.errors.find((e: unknown) => typeof e === 'string' && e.trim()) : undefined
    throw new AuthError(err.code ?? 'unknown', firstError ?? err.message)
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

export async function get<T>(path: string, retried = false): Promise<T> {
  const res = await send(path, {
    method: 'GET',
    headers: NGROK_HEADERS,
    credentials: 'include',
  })

  if (res.status === 401 && !isAuthEndpoint(path) && !retried) {
    await handleUnauthorized(path, res)
    return get<T>(path, true)
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ code: 'unknown' }))
    throw new AuthError(err.code ?? 'unknown', err.message)
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

// Plain (non-enveloped) DELETE — mirrors get()/post() above rather than
// apiDelete's own { success, data, message, code, errors } assumption.
// Needed for endpoints (confirmed: nche/delete-payment-nche.md,
// guild/delete-payment-guild.md) whose 200 body is a bare JSON literal
// (`true`), not the app's standard envelope: run that response through
// apiDelete and `envelope.success` reads as `undefined` off the boolean
// primitive, so `!envelope.success` is true and it throws on every
// successful delete. Same limitation as post()/get() above — a 401 here
// isn't distinguishable from a genuine envelope-less error response,
// since there's no envelope to read a `code` off before the retry check.
export async function del<T>(path: string, retried = false): Promise<T> {
  const res = await send(path, {
    method: 'DELETE',
    headers: NGROK_HEADERS,
    credentials: 'include',
  })

  if (res.status === 401 && !isAuthEndpoint(path) && !retried) {
    await handleUnauthorized(path, res)
    return del<T>(path, true)
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ code: 'unknown' }))
    throw new AuthError(err.code ?? 'unknown', err.message)
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

// Envelope used by the real backend: { success, data, message, code, errors }
interface ApiEnvelope<T> {
  success: boolean
  data: T | null
  message: string | null
  code: string | null
  errors: string[] | null
}

// A raw ASP.NET model-binding failure (e.g. a Guid?-typed field getting an
// empty string, caught by the framework before the controller — and one's
// own custom validation — ever runs) returns its built-in
// ValidationProblemDetails shape instead: { title, errors: { field: [msg] } }.
// `errors` there is a DICTIONARY keyed by field name, not the app's own
// `string[]`, and there's no `code` at all. Without this fallback, every
// such failure surfaced as a bare `AuthError('unknown')` with no usable
// message — confirmed on a real 400 from program-master's update-complete
// where an empty-string UnitTypeGuid/UnitCatGuid hit exactly this shape.
function extractErrorInfo(envelope: unknown): { code: string; message?: string } {
  const e = envelope as (Partial<ApiEnvelope<unknown>> & { title?: string; errors?: unknown }) | null
  if (!e) return { code: 'unknown' }
  const joinedErrors = Array.isArray(e.errors)
    ? (e.errors as string[]).filter(Boolean).join(' ').trim()
    : ''
  if (e.code) return { code: e.code, message: (joinedErrors || undefined) ?? (e.message?.trim() || undefined) }
  if (e.errors && !Array.isArray(e.errors) && typeof e.errors === 'object') {
    const fieldErrors = e.errors as Record<string, string[]>
    const firstField = Object.keys(fieldErrors)[0]
    return { code: 'validation_error', message: (firstField ? fieldErrors[firstField]?.[0] : undefined) ?? e.title ?? undefined }
  }
  // An app envelope with a null `code` but a populated errors[]/message
  // (seen on a 400 from announcements create) — surface that text rather
  // than a bare 'unknown'.
  return { code: 'unknown', message: (joinedErrors || undefined) ?? (e.message?.trim() || undefined) ?? e.title ?? undefined }
}

function throwHttpEnvelopeError<T>(res: Response, envelope: ApiEnvelope<T> | null, responseText: string): never {
  if (res.status === 429 && !envelope?.code) {
    throw new AuthError(RATE_LIMIT_CODE, RATE_LIMIT_MESSAGE, undefined, res.status)
  }
  const { code, message } = extractErrorInfo(envelope)
  const fallbackText = sanitizeGatewayErrorText(responseText, res.status, res.headers?.get?.('content-type'))
  const resolvedCode = res.status === 403 && code === 'unknown' ? 'forbidden' : code
  throw new AuthError(
    resolvedCode,
    message || fallbackText || `HTTP ${res.status}`,
    Array.isArray(envelope?.errors) ? envelope.errors : undefined,
    res.status,
  )
}

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const { data, message } = await apiPostWithMessage<T>(path, body)
  if (data && typeof data === 'object' && !Array.isArray(data) && message) {
    (data as any).message = message
  }
  return data
}

// Same as apiPost, but also returns the envelope's `message` — for endpoints
// whose success message carries meaning a primitive `data` can't hold, e.g.
// hall ticket issue's `data: true` with "Hall ticket already issued."
// (post-issue.md).
export async function apiPostWithMessage<T>(path: string, body: unknown, retried = false): Promise<{ data: T; message: string | null }> {
  const res = await send(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...NGROK_HEADERS },
    credentials: 'include',
    body: JSON.stringify(body),
  })

  const envelope = (await readJsonNullingText(res).catch(() => null)) as ApiEnvelope<T> | null
  const unauthorized = res.status === 401 || (envelope != null && !envelope.success && envelope.code === 'unauthorized')

  if (unauthorized && !isAuthEndpoint(path) && !retried) {
    await handleUnauthorized(path, res)
    return apiPostWithMessage<T>(path, body, true)
  }

  if (res.ok) {
    // Some endpoints (e.g. login) authenticate purely via Set-Cookie and
    // respond 2xx with no parseable JSON body — that's a legitimate success,
    // not an error, so resolve with null data rather than throwing.
    if (!envelope) return { data: null as T, message: null }
    if (!envelope.success) {
      throw new AuthError(envelope.code ?? 'unknown', envelope.errors?.[0] ?? envelope.message ?? undefined, Array.isArray(envelope.errors) ? envelope.errors : undefined)
    }
    return { data: envelope.data as T, message: envelope.message }
  }

  // The rate limiter can answer 429 with no JSON body.
  if (res.status === 429 && !envelope?.code) throw new AuthError(RATE_LIMIT_CODE, RATE_LIMIT_MESSAGE)
  const { code, message } = extractErrorInfo(envelope)
  throw new AuthError(code, message, Array.isArray(envelope?.errors) ? envelope.errors : undefined)
}

// multipart/form-data variant of apiPost — for endpoints that accept a file
// alongside regular fields (e.g. course unit syllabus upload). No
// Content-Type header: the browser sets the multipart boundary itself when
// FormData is passed straight through to fetch.
export async function apiPostForm<T>(path: string, formData: FormData, retried = false): Promise<T> {
  // Debug: log FormData keys before sending
  console.log(`📡 apiPostForm to ${path}`)
  console.log('📦 FormData entries:')
  for (const key of (formData as any).keys()) {
    const value = formData.get(key)
    if (value instanceof File) {
      console.log(`   ${key}: [File] ${value.name} (${value.size} bytes, ${value.type})`)
    } else {
      console.log(`   ${key}: "${value}"`)
    }
  }

  const res = await send(path, {
    method: 'POST',
    headers: NGROK_HEADERS,
    credentials: 'include',
    body: formData,
  })

  console.log(`📥 Response status: ${res.status}`)

  const responseText = await res.text()
  console.log(`📄 Response body: ${responseText || '(empty)'}`)

  let envelope: ApiEnvelope<T> | null = null
  try {
    envelope = responseText ? (JSON.parse(responseText) as ApiEnvelope<T>) : null
  } catch {
    envelope = null
  }
  const unauthorized = res.status === 401 || (envelope != null && !envelope.success && envelope.code === 'unauthorized')

  if (unauthorized && !isAuthEndpoint(path) && !retried) {
    await handleUnauthorized(path, res)
    return apiPostForm<T>(path, formData, true)
  }

  if (res.ok) {
    if (!envelope) return null as T
    if (!envelope.success) {
      throw new AuthError(envelope.code ?? 'unknown', envelope.errors?.[0] ?? envelope.message ?? undefined, Array.isArray(envelope.errors) ? envelope.errors : undefined)
    }
    return envelope.data as T
  }

  throwHttpEnvelopeError(res, envelope, responseText)
}

// Same as apiPostForm, but also returns the envelope's `message` — for
// multipart endpoints whose success message carries meaning a primitive
// `data` can't hold (e.g. UE mark import / question bank import answering
// `data: true` with a backend-worded success message). Standalone on purpose
// so apiPostForm and all its existing callers stay exactly as they were.
export async function apiPostFormWithMessage<T>(path: string, formData: FormData, retried = false): Promise<{ data: T; message: string | null }> {
  const res = await send(path, {
    method: 'POST',
    headers: NGROK_HEADERS,
    credentials: 'include',
    body: formData,
  })

  const responseText = await res.text()

  let envelope: ApiEnvelope<T> | null = null
  try {
    envelope = responseText ? (JSON.parse(responseText) as ApiEnvelope<T>) : null
  } catch {
    envelope = null
  }
  const unauthorized = res.status === 401 || (envelope != null && !envelope.success && envelope.code === 'unauthorized')

  if (unauthorized && !isAuthEndpoint(path) && !retried) {
    await handleUnauthorized(path, res)
    return apiPostFormWithMessage<T>(path, formData, true)
  }

  if (res.ok) {
    if (!envelope) return { data: null as T, message: null }
    if (!envelope.success) {
      throw new AuthError(envelope.code ?? 'unknown', envelope.errors?.[0] ?? envelope.message ?? undefined, Array.isArray(envelope.errors) ? envelope.errors : undefined)
    }
    return { data: envelope.data as T, message: envelope.message }
  }

  throwHttpEnvelopeError(res, envelope, responseText)
}

// multipart/form-data variant of apiPut — mirrors apiPostForm for endpoints
// that accept an optional file on update too (e.g. course unit syllabus
// replace).
export async function apiPutForm<T>(path: string, formData: FormData, retried = false): Promise<T> {
  console.log(` [apiPutForm] ${path}:`)
  for (const [k, v] of formData.entries()) {
    console.log(`   ${k}:`, v)
  }

  const res = await send(path, {
    method: 'PUT',
    headers: NGROK_HEADERS,
    credentials: 'include',
    body: formData,
  })

  const responseText = await res.text()
  console.log(`📄 Response body: ${responseText || '(empty)'}`)

  let envelope: ApiEnvelope<T> | null = null
  try {
    envelope = responseText ? (JSON.parse(responseText) as ApiEnvelope<T>) : null
  } catch {
    envelope = null
  }

  const unauthorized = res.status === 401 || (envelope != null && !envelope.success && envelope.code === 'unauthorized')

  if (unauthorized && !isAuthEndpoint(path) && !retried) {
    await handleUnauthorized(path, res)
    return apiPutForm<T>(path, formData, true)
  }

  if (res.ok) {
    if (!envelope) return null as T
    if (!envelope.success) {
      throw new AuthError(envelope.code ?? 'unknown', envelope.errors?.[0] ?? envelope.message ?? undefined)
    }
    return envelope.data as T
  }

  throwHttpEnvelopeError(res, envelope, responseText)
}

export async function apiPut<T>(path: string, body: unknown, retried = false): Promise<T> {
  return (await apiPutWithMessage<T>(path, body, retried)).data
}

export async function apiPutWithMessage<T>(path: string, body: unknown, retried = false): Promise<{ data: T; message: string | null }> {
  console.log(` [apiPut] ${path}:`, body)
  const res = await send(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...NGROK_HEADERS },
    credentials: 'include',
    body: JSON.stringify(body),
  })

  const responseText = await res.text()
  console.log(` Response body: ${responseText || '(empty)'}`)

  let envelope: ApiEnvelope<T> | null = null
  try {
    envelope = responseText ? (JSON.parse(responseText) as ApiEnvelope<T>) : null
  } catch {
    envelope = null
  }

  const unauthorized = res.status === 401 || (envelope != null && !envelope.success && envelope.code === 'unauthorized')

  if (unauthorized && !isAuthEndpoint(path) && !retried) {
    await handleUnauthorized(path, res)
    return apiPutWithMessage<T>(path, body, true)
  }

  if (res.ok) {
    if (!envelope) return { data: null as T, message: null }
    if (!envelope.success) {
      throw new AuthError(envelope.code ?? 'unknown', envelope.errors?.[0] ?? envelope.message ?? undefined, Array.isArray(envelope.errors) ? envelope.errors : undefined)
    }
    return { data: envelope.data as T, message: envelope.message ?? null }
  }

  throwHttpEnvelopeError(res, envelope, responseText)
}

export async function apiPatch<T>(path: string, body: unknown, retried = false): Promise<T> {
  const res = await send(path, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...NGROK_HEADERS },
    credentials: 'include',
    body: JSON.stringify(body),
  })

  const envelope = (await res.json().catch(() => null)) as ApiEnvelope<T> | null
  const unauthorized = res.status === 401 || (envelope != null && !envelope.success && envelope.code === 'unauthorized')

  if (unauthorized && !isAuthEndpoint(path) && !retried) {
    await handleUnauthorized(path, res)
    return apiPatch<T>(path, body, true)
  }

  if (res.ok) {
    if (!envelope) return null as T
    if (!envelope.success) {
      throw new AuthError(envelope.code ?? 'unknown', envelope.errors?.[0] ?? envelope.message ?? undefined)
    }
    return envelope.data as T
  }

  if (res.status === 429 && !envelope?.code) throw new AuthError(RATE_LIMIT_CODE, RATE_LIMIT_MESSAGE, undefined, res.status)
  const { code, message } = extractErrorInfo(envelope)
  throw new AuthError(res.status === 403 && code === 'unknown' ? 'forbidden' : code, message, undefined, res.status)
}

export async function apiDelete<T>(path: string): Promise<T> {
  return (await apiDeleteWithMessage<T>(path)).data
}

// Same as apiDelete, but also returns the envelope's `message` — for
// endpoints whose message carries meaning, e.g. a confirm-before-delete
// first call answering `{ data: false, message: "You are about to delete
// … Do you want to continue?" }` (resit-question-print/delete-*.md).
export async function apiDeleteWithMessage<T>(path: string, retried = false): Promise<{ data: T; message: string | null }> {
  const res = await send(path, {
    method: 'DELETE',
    headers: NGROK_HEADERS,
    credentials: 'include',
  })

  const envelope = (await res.json().catch(() => null)) as ApiEnvelope<T> | null
  const unauthorized = res.status === 401 || (envelope != null && !envelope.success && envelope.code === 'unauthorized')

  if (unauthorized && !isAuthEndpoint(path) && !retried) {
    await handleUnauthorized(path, res)
    return apiDeleteWithMessage<T>(path, true)
  }

  if (res.ok) {
    if (!envelope) return { data: null as T, message: null }
    if (!envelope.success) {
      throw new AuthError(envelope.code ?? 'unknown', envelope.errors?.[0] ?? envelope.message ?? undefined, Array.isArray(envelope.errors) ? envelope.errors : undefined)
    }
    return { data: envelope.data as T, message: envelope.message }
  }

  const { code, message } = extractErrorInfo(envelope)
  throw new AuthError(code, message, Array.isArray(envelope?.errors) ? envelope.errors : undefined)
}

// Raw file download — no JSON envelope on success (confirmed via
async function requestBlob(
  path: string,
  buildInit: () => RequestInit,
  retried = false,
): Promise<{ blob: Blob; filename: string | null }> {
  const res = await send(path, buildInit())

  if (res.status === 401 && !isAuthEndpoint(path) && !retried) {
    await handleUnauthorized(path, res)
    return requestBlob(path, buildInit, true)
  }

  if (!res.ok) {
    const envelope = (await res.json().catch(() => null)) as ApiEnvelope<unknown> | null
    if (res.status === 429 && !envelope?.code) throw new AuthError(RATE_LIMIT_CODE, RATE_LIMIT_MESSAGE)
    const { code, message } = extractErrorInfo(envelope)
    throw new AuthError(res.status === 403 && code === 'unknown' ? 'forbidden' : code, message, Array.isArray(envelope?.errors) ? envelope.errors : undefined)
  }

  const contentType = res.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    const envelope = (await res.json().catch(() => null)) as ApiEnvelope<unknown> | null
    if (envelope && !envelope.success) {
      const { code, message } = extractErrorInfo(envelope)
      throw new AuthError(code, message, Array.isArray(envelope.errors) ? envelope.errors : undefined)
    }
  }

  const disposition = res.headers.get('content-disposition') ?? ''
  const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)"?/i)
  const filename = match ? decodeURIComponent(match[1]) : null

  return { blob: await res.blob(), filename }
}

// get-export-csv.md: "Returns a text/csv file download", streamed directly
// as the response body, not wrapped in the app's { success, data, ... }
// shape every other api* helper here assumes). A non-2xx response on this
// same endpoint still comes back as the normal envelope per that doc's
// Errors table, so failures are parsed the same way apiGet does. Returns
// the filename the server suggested via Content-Disposition alongside the
// blob, so callers don't have to parse that header themselves — null when
// the header's missing or in an unexpected shape, leaving the caller to
// fall back to a name of its own.
export async function apiGetBlob(path: string, retried = false): Promise<{ blob: Blob; filename: string | null }> {
  return requestBlob(
    path,
    () => ({
      method: 'GET',
      headers: NGROK_HEADERS,
      credentials: 'include',
    }),
    retried,
  )
}

export async function apiPostBlob(path: string, body: unknown, retried = false): Promise<{ blob: Blob; filename: string | null }> {
  return requestBlob(
    path,
    () => ({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...NGROK_HEADERS },
      credentials: 'include',
      body: JSON.stringify(body),
    }),
    retried,
  )
}

// Application Filing used to save every empty field as the text "null", and
// the backend stored it as-is — so blank National IDs, sponsor details etc.
// came back as "null" and showed up literally on every screen downstream
// (vetting, registrar, student profile, payment console…). Reading it back
// as a real null lets each screen's own "—" fallback apply.
function readJsonNullingText(res: Response): Promise<unknown> {
  return res.text().then(text => (text ? JSON.parse(text, (_key, value) => (value === 'null' ? null : value)) : null))
}

export async function apiGet<T>(path: string, retried = false): Promise<T> {
  const res = await send(path, {
    method: 'GET',
    headers: NGROK_HEADERS,
    credentials: 'include',
  })

  const envelope = (await readJsonNullingText(res).catch(() => null)) as ApiEnvelope<T> | null
  const unauthorized = res.status === 401 || (envelope != null && !envelope.success && envelope.code === 'unauthorized')

  if (unauthorized && !isAuthEndpoint(path) && !retried) {
    await handleUnauthorized(path, res)
    return apiGet<T>(path, true)
  }

  if (res.ok) {
    if (!envelope) return null as T
    if (!envelope.success) {
      throw new AuthError(envelope.code ?? 'unknown', envelope.errors?.[0] ?? envelope.message ?? undefined)
    }
    return envelope.data as T
  }

  if (res.status === 429 && !envelope?.code) throw new AuthError(RATE_LIMIT_CODE, RATE_LIMIT_MESSAGE, undefined, res.status)
  const { code, message } = extractErrorInfo(envelope)
  throw new AuthError(res.status === 403 && code === 'unknown' ? 'forbidden' : code, message, undefined, res.status)
}
