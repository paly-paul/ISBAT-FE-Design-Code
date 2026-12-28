# Transaction Report: Unit Test Cases

**Page:** Analytics → Finance → Transaction Report

Every money movement: fee payments, advance adjustments, advance deposits, other payments and
refunds. Each comes with its discount, net amount and totals per currency. Cancelled payments can be
listed separately. It works like the Discount Report: Process, scroll, export.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The page's own helpers (dash for empty cells, minus sign on refunds) aren't exported, so they're
checked through the page in part 3.*

## 2. The forms and pop-ups (Components)

*The page has no pop-ups. The Export button and the summary are shared; see
[Shared Report Parts](SHARED_REPORT_PARTS_UNIT_TESTS.md).*

## 3. The whole page (Page: `app/finance/reports/transaction/page.tsx`)

*The page with its server calls replaced by stand-ins.*

### Filters

| Test | What should happen |
|---|---|
| Page opens | Intakes, receipt book categories, receipt books, fee ledgers, other ledgers, payment types, campuses and sponsors load |
| Opened with `?date=yyyy-mm-dd` (from the dashboard) | Both dates set to that day |
| A badly formed date in the address | Ignored |
| Student box | Searches from 2 characters, after a short pause; options "{first} {last} ({ref})" |
| Pick a student, then search again | The picked student stays listed |
| Receipt book category | Reloads the receipt books for that category and clears the books picked |
| Receipt books | Used-up books shown as "{code} (used)" |
| Ledgers | One list with "Fee ledgers" and "Other ledgers" groups; the Discount ledger (DA) is left out |
| Payment types | Cash, Cheque, Bank, Demand draft, Online |
| Campus → Programme → Semesters → Batches | Each waits for the one before; changing one clears the ones after |
| Programme without semesters | "A programme on its own currently shows no fee payments. Pick its semesters to see them." |
| Semesters picked | "Fee payments for these semesters only. Deposits, other payments and refunds are left out." |
| Payment types picked | "Refunds have no payment type, so they’re left out." |
| Receipt books picked | "Refunds have no receipt, so they’re left out." |
| Fee ledgers only | "Advance deposits have no ledger, so they’re left out. Other payments are left out too." |
| Other ledgers only | "… Fee payments are left out too." |
| Campus, Batches or Sponsor picked | The note changes to "Campus, Batches and Sponsor use the student’s current record…" |
| Show cancelled | Ticked to begin with |
| Over a limit | "Select at most 50 receipt books", "20 fee ledgers", "20 other ledgers", "20 semesters" or "50 batches", each with "(now {n})"; nothing sent |
| Reset | Clears every filter, the student and its search, and the loaded report; Show cancelled ticked again |

### Process

| Test | What should happen |
|---|---|
| Nothing changed | Page 1 with only Show cancelled |
| Every filter filled in | All of them sent; payment types and the category as numbers |
| Programme and semesters both picked | Only the semesters are sent |
| Show cancelled unticked | Not sent |
| Showing line | A chip per filter: Dates, Intake, Student, Receipt book category, Receipt books, Fee ledgers, Other ledgers, Campus, Programme, Semesters, Batches, Sponsor, Payment types |
| No filters | "All transactions, all dates" |

### Result

| Test | What should happen |
|---|---|
| Before Process, loading, failed, nothing found | Same as the Discount Report, with "No transactions match these filters" |
| Count | "{rows} rows · {receipts} receipts · {students} students" |
| Row | Date, Receipt, Receipt Book, Student No, Student Name, Programme, Semester, Ledger, Paymode, Source, Currency, Amount, Discount, Net |
| Programme column | "{code} — {name}"; just the one it has if the other is missing |
| Missing receipt, book, programme or semester | "—" |
| Ledger | "{code} - {name}", or the name alone |
| Source badge | Direct payment grey, Advance adjustment amber, Advance deposit blue, Other payment purple, Refund red |
| Refund | Amount and net with a minus sign, in red |
| No discount | "0.00", muted |
| Advance adjustment | Net muted with "Paid from an advance deposit. Already counted when it was deposited." |
| Paging | Loading more, end of report and Retry, as the Discount Report |
| Summary | Rows, Receipts, Gross, Discount and Net per currency; "Totals per ledger are in the Excel file" |
| Extra summary columns | "Unallocated discount", "Refunded" and "Settled from advance (not in totals)" only when some currency has them; "—" for a currency without |
| Export | Hidden without `export` permission |

### Cancelled transactions

| Test | What should happen |
|---|---|
| Show cancelled on | A "Cancelled transactions" card with the count and "Not counted in any total" |
| None | "No cancelled payments match these filters." |
| Row | Date, Receipt, Receipt Book, Student No, Student Name, Ledger, Source, Amount, Cancelled On, Cancelled By, Reason |
| Show cancelled off | No card |

## 4. Data loading (Custom hooks)

*The report loads directly; the scope lists are covered in [Shared Report Parts](SHARED_REPORT_PARTS_UNIT_TESTS.md).*

## 5. Server requests (API calls: `lib/api/finance/transactionReport.ts`)

| Test | What should happen |
|---|---|
| Page 1 (`getTransactionReportPreview`) | GET `/api/v1/finance/reports/transaction/preview?pageNumber=1&pageSize=15` plus the filters |
| Show cancelled | `showCancelled=true` on page 1 only |
| Later pages | `includeSummary=false`, no showCancelled |
| Lists | Receipt books, ledgers, other ledgers, semesters, batches and payment types repeated once per item |
| Export (`exportTransactionReport`) | POST `/api/v1/finance/reports/transaction/export`; empty single filters as null, lists as empty lists, showCancelled true/false, the category only when set |
| Payment types (`getFinancePaymentTypes`) | GET `/api/v1/finance/enums/payment-types`; empty answer gives an empty list |
| Receipt book categories (`getReceiptBookCategories`) | GET `/api/v1/finance/enums/receipt-book-categories`; empty answer gives an empty list |
| The server returns an error | The error is passed back to the page |
