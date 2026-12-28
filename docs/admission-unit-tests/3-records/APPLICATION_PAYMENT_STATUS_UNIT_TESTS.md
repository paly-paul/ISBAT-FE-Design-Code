# Application Payment Status: Unit Test Cases

**Page:** Admission → Records → Application Payment Status

This page (titled "Paid Students") lists the applicants who paid, or were exempted from, the
application fee for an intake. It shows where each application stands now and lets staff reprint the
payment receipt.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Show an amount (`fmtMoney`) | `150000` → **150,000**; no amount → empty |
| Show a payment date (`fmtDate`) | `2026-12-08T00:00:00` → **08 Dec 2026**; invalid or empty → **—** |
| Tidy a stored value (`clean`) | Spaces at the ends are removed; blank counts as missing |
| Is the currency Ugandan shillings (`isUgx`) | "Uganda Shilling" or "UGX" → yes; "US Dollar" → no |
| Can this receipt be printed (`canPrintPaidReceipt`) | Yes when not exempted and it has a receipt number, amount and currency; no otherwise |
| Stage badge colour | Payment received → grey, Application in progress → blue, Waiting → amber, Vetting → cyan, Registrar desk → purple, Rejected → red, Registered → green |

## 2. The forms and pop-ups (Components)

*This page has no pop-ups of its own; the receipt opens as a PDF in a new tab.*

| Test | What should happen |
|---|---|
| Printable row | Shows the printer button |
| Exempted row | Shows **—** with the hint "Exempted — no receipt" |
| No receipt issued | Shows **—** with the hint "No receipt was issued for this payment" |

## 3. The whole page (Page: `app/admission/paid-students/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | Title "Paid Students", the four filters and the "Applicants" table are shown |
| Default filters | Intake is the current admission intake; Payment is "Paid" |
| Intake list | The current admission intake is marked "(current admission)" |
| Pick Payment "Exempted" or "Paid & Exempted" | Only those applicants are listed |
| Pick an Application Stage | Only applicants at that stage are listed |
| Type in Search (ref no, name, email or mobile) | The list updates shortly after the user stops typing, from page 1 |
| Use the "Programme · Campus" filter | Only that programme's applicants are listed |
| The list loads | Each row shows Ref No, Student (with email and mobile), Programme and Campus, Amount, Paid On, Receipt No, Payment and Stage; and "N applicants" |
| Paid in a foreign currency | The amount shows its currency, with "≈ UGX {amount}" below |
| Exempted row | Amount is **—**; Payment shows "Exempted · {type}" |
| Stage is "Application in progress" | The current form step is shown under the badge |
| No name | Shown as "Unnamed" |
| Programme column | "{code} — {name}"; just the one it has if the other is missing; "—" if both are |
| Filters match nothing | The empty message with a "clear filters" option; clicking it resets Payment to "Paid" and clears the rest (the intake stays) |
| The list fails to load | The server's message, or "Could not load the paid students." |
| Click the printer button | The receipt PDF opens in a new tab; the button spins while it loads |
| A receipt is already opening | Other printer buttons are disabled |
| The receipt service is down | "The receipt couldn’t be generated just now. Please try again in a moment." |
| Any other receipt error | The server's message, or "Could not load the receipt." |
| User has no print permission | Clicking the printer explains the permission is missing |

## 4. Data loading (Custom hooks: `hooks/admission/usePaidStudents.ts`)

*The code that fetches the list, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page (`usePaidStudents`) | Asks the server with the intake, payment kind, stage, search, programme, page and page size |
| Moving to the next page | The previous page stays on screen until the new one arrives |
| Programme filter list | Only loaded once the filter is opened or in use |

## 5. Server requests (API calls: `lib/api/admission/paidStudents.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the list (`getPaidStudents`) | GET `/api/v1/admissions/application-payments/paid-students` with the filters; empty ones are left out |
| Opening a receipt (`getPaidStudentReceiptPdf`) | GET `/api/v1/admissions/application-payments/{guid}/print-receipt` as a file |
| The server sends back nothing | The page shows an empty list instead of crashing |
| The server returns an error | The error's message is passed back to the page |
