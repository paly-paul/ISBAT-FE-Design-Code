# Outstanding Report: Unit Test Cases

**Page:** Analytics → Finance → Outstanding Report

Students who still owe fees: billed, paid, discount and balance for the current semester, plus
arrears, per currency. It works like the other two reports, but the first page is slow, so it says
so while it loads.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The page's helpers aren't exported, so they're checked through the page in part 3.*

## 2. The forms and pop-ups (Components)

*The page has no pop-ups. The Export button and the summary are shared; see
[Shared Report Parts](SHARED_REPORT_PARTS_UNIT_TESTS.md).*

## 3. The whole page (Page: `app/finance/reports/outstanding/page.tsx`)

*The page with its server calls replaced by stand-ins.*

### Filters

| Test | What should happen |
|---|---|
| Page opens | Intakes, campuses and sponsors load |
| Intake | The current intake picked once the list arrives, labelled "(current)" |
| Picked another intake before the list arrived | Kept |
| Status | Registered, Yet to Register and Yet to Clear picked to begin with; Dropout and Passout also offered |
| Campus → Programme → Semesters → Batches | Each waits for the one before; changing one clears the ones after |
| Semesters picked | "Students currently in any of these semesters." |
| Batches picked | Intake can't be used: "The chosen batches decide who is checked." |
| Over a limit | "Select at most 20 semesters" or "50 batches", with "(now {n})"; nothing sent |
| Search box | Stops at 100 characters |
| Press Enter in the search box | Same as Process, but not while a report is loading |
| Note | "Every filter is optional. Empty checks the current intake with the default statuses." |
| Reset | Back to the current intake and the default statuses, and the loaded report is cleared |

### Process

| Test | What should happen |
|---|---|
| Nothing changed | Page 1 with the default statuses (1, 2, 4) and no intake (the server uses the current one) |
| Another intake | Sent |
| Batches picked | Intake not sent |
| Every filter filled in | Campus, programme, semesters, batches, sponsor, statuses (as sorted numbers) and search (trimmed) |
| No statuses ticked | No status filter |
| While loading | "Processing…", the button can't be clicked, and "This can take several seconds for a whole intake." |
| Showing line | Campus, Programme, Semesters, Batches or Intake ("Current intake" when none), Sponsor, Status (names), Search in quotes |

### Result

| Test | What should happen |
|---|---|
| Before Process | "Set your filters, then Process" |
| Loading fails | "Couldn’t load the report", the server's message and "Try again" |
| Nothing found | "No students with outstanding fees for these filters" and "Try another intake, more statuses or fewer filters." |
| Count | "{n} students" |
| Row | Student No, Student Name, Campus, Programme, Semester, Batch, Sponsor, Status, Currency, Fee, Paid, Discount, Outstanding, Previous Outstanding, Total Outstanding |
| Programme column | "{code} — {name}"; just the one it has if the other is missing; blank if both are |
| Billed in two currencies | One line per currency in the amount cells, the student once |
| A currency with nothing billed or owed | Hidden, unless that's all the student has |
| More to come | "Loading more…" |
| All loaded | "End of report · {n} students" |
| Next page fails | "Couldn’t load more students." and Retry |
| Summary | Students, Fee, Paid, Discount, Outstanding, Previous and Total outstanding per currency; "Totals per programme are in the Excel file" |
| Export | The shared Export to Excel button |

## 4. Data loading (Custom hooks)

*The report loads directly; the scope lists are covered in [Shared Report Parts](SHARED_REPORT_PARTS_UNIT_TESTS.md).*

## 5. Server requests (API calls: `lib/api/finance/outstandingReport.ts`)

| Test | What should happen |
|---|---|
| Statuses offered (`REG_STATUS_OPTIONS`) | 1 Registered, 2 Yet to Register, 3 Dropout, 4 Yet to Clear, 5 Passout; default 1, 2, 4 |
| Page 1 (`getOutstandingReportPreview`) | GET `/api/v1/finance/reports/outstanding/preview?pageNumber=1&pageSize=15` plus the filters |
| Later pages | `includeSummary=false` |
| Lists | Semesters, batches and statuses repeated once per item |
| Export (`exportOutstandingReport`) | POST `/api/v1/finance/reports/outstanding/export`; every empty filter as null (lists too) |
| The server returns an error | The error is passed back to the page |
