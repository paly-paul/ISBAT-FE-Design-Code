import { apiPost, apiPostWithMessage } from '../client'
import { REPORT_STATUS, mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Service Ticket Management Report
// (erp-docs/pages/students/service-ticket-management-report-page.md).
// Docs: academic-service/students/service-ticket-management/post-mgmt-report.md
// and post-mgmt-report-export.md. Status options come from
// GET /students/enums/ticket-statuses (getTicketStatuses in serviceTickets.ts).

// Saved on Generate; the export sends the same filters. Every field is
// optional: a missing date is no bound, a missing status is all statuses.
export interface ServiceTicketReportFilters {
  fromDate?: string   // yyyy-MM-dd, inclusive
  toDate?: string     // yyyy-MM-dd, inclusive
  status?: number     // TicketStatus value
}

export interface ServiceTicketReportRow {
  date: string | null           // already dd/MMM/yyyy
  studentNumber: string | null
  studentName: string | null
  ticketId: string | null
  service: string | null
  programme: string | null
  semester: string | null
  category: string | null
  username: string | null       // null until a staff member responds
  status: string | null         // Open, InProgress, Closed, Pending
}

function body(filters: ServiceTicketReportFilters) {
  return { fromDate: filters.fromDate ?? null, toDate: filters.toDate ?? null, status: filters.status ?? null }
}

const MOCK_STATUS = ['Open', 'Closed', 'InProgress', 'Pending'] as const
const MOCK_ROWS: (ServiceTicketReportRow & { ymd: string; statusValue: number })[] = Array.from({ length: 23 }, (_, i) => {
  const day = new Date(Date.UTC(2026, 11, 21 - i))
  const ymd = day.toISOString().slice(0, 10)
  const [y, m, d] = ymd.split('-')
  const statusValue = (i % 4) + 1
  return {
    ymd,
    statusValue,
    date: `${d}/${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1]}/${y}`,
    studentNumber: String(2022100001 + i),
    studentName: ['TUSINGWIRE DRAKE', 'NAKATO AMINA', 'OKELLO JOHN', 'NAMPIJJA GRACE'][i % 4],
    ticketId: `TICK2026/${40 - i}`,
    service: i % 3 === 0
      ? 'Request for an official transcript to be sent to the embassy for my visa application, with a stamped copy for my own records'
      : ['Request for transcript', 'Fee statement correction', 'Hostel room change'][i % 3],
    programme: i % 2 ? 'BSCS' : 'BBA',
    semester: `Semester ${(i % 6) + 1}`,
    category: ['Registry', 'Finance', 'Accommodation'][i % 3],
    username: statusValue === 1 ? null : 'John Doe',
    status: MOCK_STATUS[statusValue - 1],
  }
})

// POST /students/service-ticket-management/report: the whole list, unpaged.
export function getServiceTicketReport(filters: ServiceTicketReportFilters): Promise<ServiceTicketReportRow[]> {
  if (MOCK_AUTH) {
    const rows = MOCK_ROWS
      .filter(r => (!filters.fromDate || r.ymd >= filters.fromDate) && (!filters.toDate || r.ymd <= filters.toDate))
      .filter(r => filters.status === undefined || r.statusValue === filters.status)
      .map(({ ymd: _ymd, statusValue: _sv, ...row }) => row)
    return new Promise(resolve => setTimeout(() => resolve(rows), 500))
  }
  return apiPost<ServiceTicketReportRow[] | null>('/api/v1/students/service-ticket-management/report', body(filters))
    .then(data => data ?? [])
}

// POST /students/service-ticket-management/report/export (202). An identical
// export already Queued or Processing returns the same reportJobGuid.
// Unlike the other report exports, the 202 sends only reportJobGuid and
// status as a string ("Pending"), so the job is added as Queued under this
// report's name; reportStatus events and GET /notifications/reports fill in
// the rest.
type ExportAccepted = { reportJobGuid: string; status?: number | string | { value: number; name: string }; statusName?: string; reportType?: string; reportName?: string }
export function exportServiceTicketReport(filters: ServiceTicketReportFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('SERVICE_TICKET_MGMT', 'Service Ticket Report'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  return apiPostWithMessage<ExportAccepted>('/api/v1/students/service-ticket-management/report/export', body(filters))
    .then(({ data, message }) => ({
      job: normalizeReportJob({
        ...data,
        status: typeof data.status === 'number' || typeof data.status === 'object' ? data.status : REPORT_STATUS.Queued,
        statusName: typeof data.status === 'number' ? data.statusName : 'Queued',
        reportType: data.reportType ?? 'SERVICE_TICKET_MGMT',
        reportName: data.reportName ?? 'Service Ticket Report',
      }),
      message,
    }))
}
