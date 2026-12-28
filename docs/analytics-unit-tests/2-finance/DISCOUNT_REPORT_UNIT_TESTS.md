# Discount Report: Unit Test Cases

**Page:** Analytics → Finance → Discount Report

Every fee discount given on a payment: who got it, on which receipt and semester, and the total per
currency. Staff set filters and press Process. The first 15 rows load with a summary, and more load
as they scroll. The result can be exported to Excel.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The page's own date and amount helpers aren't exported, so they're checked through the page in
part 3.*

## 2. The forms and pop-ups (Components)

*The page has no pop-ups. The Export button and the summary are shared; see
[Shared Report Parts](SHARED_REPORT_PARTS_UNIT_TESTS.md).*

## 3. The whole page (Page: `app/finance/reports/discount/page.tsx`)

*The page with its server calls replaced by stand-ins. Checks the filters, what Process sends, and
how the result is shown.*

### Filters

| Test | What should happen |
|---|---|
| Page opens | Intakes, programmes and discounts load |
| Intake options | "{code} — {description}" |
| Programme options | "{name} ({code})" |
| Discount options | "{name} ({code})" |
| Before Process | "Set your filters, then Process" |
| Note | "Every filter is optional. Leave them all empty to report on everything." |
| From date after To date | The pickers refuse it |
| More than 50 programmes | "Select at most 50 programmes (now {n})", nothing sent |
| Student box | Stops at 100 characters |
| Press Enter in the Student box | Same as Process |
| Reset | Clears every filter and message, and the loaded report |

### Process

| Test | What should happen |
|---|---|
| Nothing filled in | Asks for page 1 with no filters |
| Every filter filled in | Sends the dates, intake, discount, programmes and the student text (trimmed) |
| Only spaces in the Student box | No student filter |
| After Process | The filters fold into a "Showing" line with "Change filters" |
| No filters | "All discounts, all dates" |
| Dates | "Dates {dd/Mon/yyyy} – {dd/Mon/yyyy}", "Start" or "Today" for a missing end |
| Intake, discount | Their names |
| One programme | Its name; several: "{n} selected" |
| Student text | Shown in quotes |
| Change filters | Opens the filters again, as they were |
| Editing a filter without Process | The result and later pages keep using the filters it was built from |
| Process again with the same filters | Loads a fresh result |
| While loading | "Building the report…" and the button reads "Processing…" |

### Result

| Test | What should happen |
|---|---|
| Loading fails | "Couldn’t load the report", the server's message and "Try again" |
| Nothing found | "No discounts match these filters" and "Try a wider date range or fewer filters." |
| Count | "{rows} rows · {students} students" |
| Row | Date, Receipt, Student No, Student Name, Programme, Semester, Discount, Source, Paymode, Currency, Discount Amount |
| Programme column | "{code} — {name}"; just the one it has if the other is missing; blank if both are |
| Date | "dd/Mon/yyyy"; "—" when missing |
| "Unknown discount" | Shown muted |
| Source | Direct payment (grey) or Advance adjustment (amber); "—" when missing |
| Paymode | Cash, Cheque, Bank, Demand draft or Online; "—" when missing |
| Amount | Two decimals with the currency; "—" when missing |
| More rows to come | "Loading more…", and the next page loads near the bottom |
| All loaded | "End of report · {n} rows" |
| Next page fails | "Couldn’t load more rows." and Retry |
| Summary | One line per currency: total, "{rows} rows · {students} students", and "Totals per discount are in the Excel file" |
| Export | The shared Export to Excel button, sending the filters from the last Process |

## 4. Data loading (Custom hooks)

*The page loads its report directly, with no custom hook. Paging is checked in part 3.*

## 5. Server requests (API calls: `lib/api/finance/discountReport.ts`)

| Test | What should happen |
|---|---|
| Page 1 (`getDiscountReportPreview`) | GET `/api/v1/finance/reports/discount/preview?pageNumber=1&pageSize=15` plus the filters |
| Later pages | Also `includeSummary=false` |
| Programmes | Repeated once per programme |
| Empty filters | Left out |
| Export (`exportDiscountReport`) | POST `/api/v1/finance/reports/discount/export` with every filter (empty ones as null, programmes as a list) |
| Export answer | The job, tidied, and the server's message |
| Discounts list (`getDiscountDropdown`) | GET `/api/v1/finance/discounts/dropdown`; empty answer gives an empty list |
| The server returns an error | The error is passed back to the page |
