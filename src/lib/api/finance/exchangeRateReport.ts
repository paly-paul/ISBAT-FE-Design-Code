import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from './discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Exchange Rate History (RPT-048) — erp-docs/pages/finance/
// exchange-rate-history-report-page.md. Docs: finance-service/reports/
// get-exchange-rate-report-preview.md and post-exchange-rate-report-export.md
// (reportType EXCHANGE_RATE_HISTORY).

// All optional; nothing = the full history.
export interface ExchangeRateReportFilters {
  fromDate?: string
  toDate?: string
  currencyGuids: string[]   // max 50
}

export const EXCHANGE_RATE_REPORT_PAGE_SIZE = 15
export const EXCHANGE_RATE_REPORT_MAX_CURRENCIES = 50

export interface ExchangeRateReportRow {
  exchangeRateGuid: string
  currencyGuid: string
  currencyCode: string
  currencyName: string
  exDate: string
  exRate: number
}

// `data` holds the page directly (no `rows` wrapper).
export interface ExchangeRateReportPage {
  items: ExchangeRateReportRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

const MOCK_ROWS: ExchangeRateReportRow[] = Array.from({ length: 40 }, (_, i) => {
  const day = new Date(Date.UTC(2026, 11, 20 - Math.floor(i / 2))).toISOString().slice(0, 10)
  const usd = i % 2 === 1
  return {
    exchangeRateGuid: `mock-er-${i}`,
    currencyGuid: usd ? 'mock-cur-usd' : 'mock-cur-eur',
    currencyCode: usd ? 'USD' : 'EUR',
    currencyName: usd ? 'US Dollars' : 'Euro',
    exDate: `${day}T00:00:00`,
    exRate: usd ? 3900 - i : 4200 - i,
  }
})

// GET /finance/reports/exchange-rates/preview. Rows come newest date first,
// then currency code — shown as received.
export function getExchangeRateReportPreview(filters: ExchangeRateReportFilters, pageNumber: number, pageSize = EXCHANGE_RATE_REPORT_PAGE_SIZE): Promise<ExchangeRateReportPage> {
  if (MOCK_AUTH) {
    const rows = MOCK_ROWS.filter(r =>
      (!filters.fromDate || r.exDate.slice(0, 10) >= filters.fromDate)
      && (!filters.toDate || r.exDate.slice(0, 10) <= filters.toDate)
      && (!filters.currencyGuids.length || filters.currencyGuids.includes(r.currencyGuid)))
    const start = (pageNumber - 1) * pageSize
    return new Promise(resolve => setTimeout(() => resolve({ items: rows.slice(start, start + pageSize), totalCount: rows.length, pageNumber, pageSize }), 500))
  }
  const params = new URLSearchParams()
  if (filters.fromDate) params.set('fromDate', filters.fromDate)
  if (filters.toDate) params.set('toDate', filters.toDate)
  filters.currencyGuids.forEach(g => params.append('currencyGuids', g))
  params.set('pageNumber', String(pageNumber))
  params.set('pageSize', String(pageSize))
  return apiGet<ExchangeRateReportPage>(`/api/v1/finance/reports/exchange-rates/preview?${params.toString()}`)
}

// POST /finance/reports/exchange-rates/export (202). Only the filters that
// were set; {} for the full history.
export function exportExchangeRateReport(filters: ExchangeRateReportFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('EXCHANGE_RATE_HISTORY', 'Exchange Rate History'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  const body: { fromDate?: string; toDate?: string; currencyGuids?: string[] } = {}
  if (filters.fromDate) body.fromDate = filters.fromDate
  if (filters.toDate) body.toDate = filters.toDate
  if (filters.currencyGuids.length) body.currencyGuids = filters.currencyGuids
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/finance/reports/exchange-rates/export', body)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
