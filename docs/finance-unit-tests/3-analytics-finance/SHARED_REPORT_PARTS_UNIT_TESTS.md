# Shared Report Parts: Unit Test Cases

**Used by:** Finance → Reports → Discount Report, Transaction Report and Outstanding Report

All three reports share these: the Export to Excel button, the per-currency summary table, the list
of export jobs behind the header's Downloads icon, and the filter lists for Campus, Programme,
Semesters, Batches and Sponsor. They're tested once here, and each report's own doc only checks
that it uses them.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

### Export jobs (`lib/api/finance/discountReport.ts`)

| Test | What should happen |
|---|---|
| Job with a plain number status (`normalizeReportJob`) | Becomes `{ value, name }`, the name taken from `statusName` |
| Job with a `{ value, name }` status | Passed through as is |
| Missing fields | Filled in: not expired, no file, no row count, no error |
| UTC time without a "Z" (`parseUtcNoZ`) | Read as UTC, not local time |
| UTC time with a "Z" or an offset | Read as given |
| No time | Nothing |
| Local link on http port 44310 (`fixLocalDownloadUrl`) | Switched to https |
| An `/api/` link on another host | Opened on this site instead (path and query only) |
| Any other link | Unchanged |

### The jobs list (`lib/reportDownloads.ts`)

| Test | What should happen |
|---|---|
| Add a new job (`upsertReportJob`) | Put at the top, and the total goes up by one |
| Add a job already in the list | Replaced in place, the total unchanged |
| A finished job and a later "queued" answer for it | The finished one is kept (the status never goes backwards), and missing details are filled in |
| A pushed download link still valid (`getValidLiveLink`) | Returned |
| A link with under 15 seconds left | Not returned |
| Download (`downloadReportJob`) | Uses the pushed link when still valid, else asks the server for a fresh one, and marks the file as seen |
| Download | Opens the link in the same window |
| Tracking a job shown on the page (`trackInline`) | Tracked until the page lets it go |

## 2. The forms and pop-ups (Components)

### Export to Excel (`components/finance/ReportExportControls.tsx`)

| Test | What should happen |
|---|---|
| Before exporting | "Export to Excel" |
| Click it with `export` permission | Starts the export with the filters from the last Process |
| Click it without permission | "You don’t have permission to export this report. Ask an administrator to grant it.", nothing starts |
| Hidden-without-permission version (Transaction Report) | No button at all without permission |
| While building | "Building the Excel file…" and a "Processing…" button that can't be clicked |
| Started | The job is added to the Downloads list |
| File ready | "Ready · {n} rows" (or "Ready") and the file downloads by itself, once |
| Click Download Excel | Downloads it again; "Download started." |
| Job failed | Its reason as a message (or "The report could not be generated."), and the button reads "Try again" |
| Account not linked to an employee | "Your account isn’t linked to an employee record, so it can’t export. Ask an administrator to link it." |
| Export refused for another reason | The server's message, or "Couldn’t start the export. Please try again." |
| Download link expired | "This report has expired. Please export it again." and back to Export to Excel |
| Download link fails for another reason | The server's message, or "Couldn’t get the download link. Please try again." |
| A new Process | Back to "Export to Excel" |

### Summary by currency (`components/finance/ReportCurrencySummary.tsx`)

| Test | What should happen |
|---|---|
| Heading | The title and the note |
| Rows | One per currency, with the currency first |
| Columns | The labels given, in order; the headline column marked |

## 3. The whole page

*Covered in each report's own doc.*

## 4. Data loading (Custom hooks: `hooks/finance/useReportScopeOptions.ts`)

*What each filter list loads and when.*

| Test | What should happen |
|---|---|
| Campus and Sponsor | Load straight away |
| Sponsor turned off | Not loaded |
| Programme | Only once there is a campus |
| Programme list | The approved-programme dropdown when asked for, else the campus's programme list |
| Semesters | Only once there is a programme |
| Batches | Only once there are semesters; the same semesters in another order use the same list |
| Options | Campus by name, programme as "{name} ({code})", semester by name, batch by code, sponsor by category |

## 5. Server requests (API calls: `lib/api/finance/discountReport.ts`)

| Test | What should happen |
|---|---|
| Downloads list (`getReportJobs`) | GET `/api/v1/notifications/reports?pageNumber&pageSize`; every job tidied as above |
| Empty answer | No jobs |
| Download link (`getReportJobDownload`) | GET `/api/v1/notifications/reports/{guid}/download` |
