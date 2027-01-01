// Shared state behind the header's Downloads icon (HeaderDownloads.tsx).
// The job list lives in react-query's cache under REPORT_JOBS_KEY, so a page
// that starts an export (e.g. the Discount Report) and the header see the
// same list. Two things the API doesn't keep live here as a tiny store:
// the short-lived download links pushed with a Completed event, and which
// finished files haven't been downloaded yet this session (the green dot).
import { useQuery, type QueryClient } from '@tanstack/react-query'
import { allowUnload } from '@/lib/leaveGuard'
import {
  fixLocalDownloadUrl,
  getReportJobDownload,
  getReportJobs,
  parseUtcNoZ,
  REPORT_STATUS,
  type ReportJob,
} from '@/lib/api/finance/discountReport'

export const REPORT_JOBS_KEY = ['finance', 'report-jobs'] as const
export const ACTIVE_REPORT_POLL_MS = 3_000
export const ACTIVE_REPORT_MAX_AGE_MS = 15 * 60_000

type JobsCache = { items: ReportJob[]; totalCount: number }

export function isReportJobActive(job: ReportJob): boolean {
  return job.status.value === REPORT_STATUS.Queued || job.status.value === REPORT_STATUS.Processing
}

/**
 * Polls only while at least one Queued/Processing job was requested recently (< 15m),
 * preventing orphaned historical jobs from causing endless background requests.
 */
export function hasRecentActiveReportJob(items: readonly ReportJob[] | undefined): boolean {
  if (!items?.length) return false
  const now = Date.now()
  return items.some(job => {
    if (!isReportJobActive(job)) return false
    const requested = parseUtcNoZ(job.requestedAt)
    if (!requested || Number.isNaN(requested.getTime())) return false
    return now - requested.getTime() < ACTIVE_REPORT_MAX_AGE_MS
  })
}

export function useReportJobsQuery() {
  return useQuery({
    queryKey: REPORT_JOBS_KEY,
    queryFn: () => getReportJobs(1, 15),
    retry: false,
    refetchInterval: query =>
      // Stops at the first failed request instead of repeating it.
      query.state.status !== 'error' && hasRecentActiveReportJob(query.state.data?.items) ? ACTIVE_REPORT_POLL_MS : false,
  })
}

// Completed / Failed are final; Queued / Processing are not.
function isFinal(job: ReportJob) {
  return job.status.value === REPORT_STATUS.Completed || job.status.value === REPORT_STATUS.Failed
}

// A job's status only moves forward. A small export can finish, and its
// Completed push arrive over the hub, before the POST that started it has
// returned; that POST's response still says Queued. Letting it replace the
// Completed entry left the page on "Processing…" until a reload, since no
// further event comes for a finished job. So a non-final status never
// replaces a final one for the same job; fields the newer entry lacks are
// filled from the older one.
function mergeJob(existing: ReportJob, incoming: ReportJob): ReportJob {
  if (isFinal(existing) && !isFinal(incoming)) {
    return {
      ...existing,
      fileSizeBytes: existing.fileSizeBytes ?? incoming.fileSizeBytes,
      rowCount: existing.rowCount ?? incoming.rowCount,
      requestedAt: existing.requestedAt || incoming.requestedAt,
      reportType: existing.reportType || incoming.reportType,
    }
  }
  return incoming
}

// Add a job, or update the one with the same reportJobGuid (an identical
// export clicked twice returns the job already running).
export function upsertReportJob(queryClient: QueryClient, job: ReportJob) {
  queryClient.setQueryData<JobsCache>(REPORT_JOBS_KEY, prev => {
    const items = prev?.items ?? []
    const exists = items.some(j => j.reportJobGuid === job.reportJobGuid)
    return exists
      ? { items: items.map(j => (j.reportJobGuid === job.reportJobGuid ? mergeJob(j, job) : j)), totalCount: prev?.totalCount ?? items.length }
      : { items: [job, ...items], totalCount: (prev?.totalCount ?? items.length) + 1 }
  })
}

export function updateReportJob(queryClient: QueryClient, guid: string, update: (prev: ReportJob | undefined) => ReportJob) {
  const prev = queryClient.getQueryData<JobsCache>(REPORT_JOBS_KEY)?.items.find(j => j.reportJobGuid === guid)
  upsertReportJob(queryClient, update(prev))
}

// Track the newest occurredAtUtc seen per job over SignalR so reconnect replays
// or out-of-order deliveries older than what is already displayed are ignored.
const lastEventTimeByJob = new Map<string, number>()

export function shouldAcceptReportStatus(guid: string, occurredAtUtc?: string | null): boolean {
  if (!occurredAtUtc) return true
  const utcIso = /[zZ]|[+-]\d{2}:?\d{2}$/.test(occurredAtUtc) ? occurredAtUtc : `${occurredAtUtc}Z`
  const ts = Date.parse(utcIso)
  if (Number.isNaN(ts)) return true
  const prev = lastEventTimeByJob.get(guid)
  if (prev !== undefined && ts < prev) return false
  lastEventTimeByJob.set(guid, ts)
  return true
}

export function resetReportStatusTimestampsForTests() {
  lastEventTimeByJob.clear()
}

// ── Live links + "not downloaded yet" ─────────────────────────────────────

const liveLinks = new Map<string, { url: string; expiresAt: number }>()
let unseen = new Set<string>()
const listeners = new Set<() => void>()
function emit() { listeners.forEach(l => l()) }

export function setLiveLink(guid: string, url: string, expiresAtUtc: string) {
  liveLinks.set(guid, { url, expiresAt: new Date(expiresAtUtc).getTime() })
}

// A pushed link still valid for at least 15 more seconds, else null.
export function getValidLiveLink(guid: string): string | null {
  const link = liveLinks.get(guid)
  return link && link.expiresAt - Date.now() > 15_000 ? link.url : null
}

export function markUnseen(guid: string) { unseen = new Set(unseen).add(guid); emit() }
export function markSeen(guid: string) {
  if (!unseen.has(guid)) return
  unseen = new Set(unseen); unseen.delete(guid); emit()
}

// For useSyncExternalStore.
export function subscribeUnseen(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } }
export function getUnseen() { return unseen }

// ── Jobs a page is already showing inline ─────────────────────────────────
// The Discount Report page turns its Export button into Processing… and then
// Download for the job it started, so the header skips its "ready"/"failed"
// toast for that job instead of announcing it twice.
const inlineTracked = new Set<string>()
export function trackInline(guid: string) { inlineTracked.add(guid); return () => { inlineTracked.delete(guid) } }
export function isTrackedInline(guid: string) { return inlineTracked.has(guid) }

// ── Download ──────────────────────────────────────────────────────────────

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Opens the finished file: the link pushed with the Completed event while
// it's still valid, otherwise a fresh ~10-minute link fetched for this click
// (get-report-job-download.md). Returns false in mock mode, where there's no
// real file. Throws the API error (e.g. AuthError 'report_expired') for the
// caller to show.
export async function downloadReportJob(guid: string): Promise<boolean> {
  const url = getValidLiveLink(guid) ?? (await getReportJobDownload(guid)).url
  markSeen(guid)
  if (MOCK_AUTH) return false
  allowUnload() // a download, not leaving the page
  window.location.href = fixLocalDownloadUrl(url)
  return true
}
