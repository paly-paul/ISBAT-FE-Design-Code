# Finance Dashboard: Unit Test Cases

**Page:** Finance → General → Dashboard

A one-page overview of the current academic intake: what was collected today, who is cleared,
blocked or still owing, what needs attention, trends over a date range, collection by fee type and
the latest payments. Two cards open a list of students in a pop-up.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions: `lib/reportFormat.ts`)

*The page's own number and date helpers aren't exported, so they're checked through the page in
part 3. These shared report helpers are checked on their own.*

| Test | What should happen |
|---|---|
| Date (`fmtReportDate`) | "2026-09-24" becomes "24/Sep/2026" |
| Date with a time | "2026-09-24T00:00:00" also becomes "24/Sep/2026", with no time-zone shift |
| Not a date | Returned unchanged |
| Amount (`fmtReportAmount`) | 1234.5 becomes "1,234.50" |
| Count (`fmtReportCount`) | 12345 becomes "12,345" |
| Payment methods (`REPORT_PAYMODE_LABEL`) | 1 Cash, 2 Cheque, 3 Bank, 4 Demand draft, 5 Online |
| Row sources (`REPORT_SOURCE_LABEL`) | 1 Direct payment, 2 Advance adjustment, 3 Advance deposit, 4 Other payment, 5 Refund |
| Chip for one choice (`reportChipValue`) | The choice's name |
| Chip for one choice not in the list | "1 selected" |
| Chip for several choices | "{n} {noun}", e.g. "3 ledgers" |
| Error text (`reportErrorMessage`) | The error's message, or the fallback when there is none |

## 2. The forms and pop-ups (Components)

### Student list (`dashboard/_components/StudentListModal.tsx`)

*Opened from the Students Fully Cleared and Access Blocked cards.*

| Test | What should happen |
|---|---|
| Opened from Students Fully Cleared | Title "Students Fully Cleared" and the intake name |
| Opened from Access Blocked | Title "Access Blocked" |
| Close | The ✕ button closes it |
| Search | Sent after a 0.4 s pause in typing, and the list goes back to page 1 |
| Campus filter | Lists the campuses |
| Programme filter before a campus | Reads "Choose a campus first" and can't be used |
| Semesters before a programme | Reads "Choose a programme first" |
| Batches before a semester | Reads "Choose a semester first" |
| Change the campus | Programme, semesters and batches are cleared |
| Registration status | Registered (1), Yet to Register (2), Yet to Clear (4) |
| Filters on | A count badge, and a "Clear all" link that clears search and filters |
| Count | "{n} students", or "{n} match" with filters on |
| Totals | Per currency: Fee, Discount and Collected |
| Totals on the blocked list | Also "Total owed" |
| While loading | "Loading students…" and "The first load can take a few seconds." |
| Loading fails | "Couldn’t load the students" with the server's message and a "Try again" button |
| Click Try again | Loads the list again |
| Nobody cleared yet | "No student is fully cleared yet" |
| Nobody blocked | "No student is blocked" |
| Filters match nobody | "No students match these filters" and a "Clear filters" button |
| Cleared list columns | Student, Programme, Fee, Discount, Collected |
| Blocked list columns | Student, Programme, Clearance, Fee, Collected, This sem., Earlier, Total owed |
| Programme column | "{code} — {name}"; just the one it has if the other is missing; "—" if both are |
| Clearance column | A bar with the paid share |
| More than 15 students | Page buttons, 15 per page |
| 15 or fewer | No page buttons |
| Footer | "As of HH:MM", when the server last worked the figures out |

## 3. The whole page (Page: `app/finance/dashboard/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and where each
card and button leads.*

### Picking the intake

| Test | What should happen |
|---|---|
| A current intake is set | Its figures are shown, labelled "{description} ({code})" |
| No current intake | The newest intake from the intake list is used |
| No intakes at all | "No intake is set up yet" and "Add one in Intake Master." |
| Both intake lookups fail | "Couldn’t load the intake" with a "Try again" button |
| No permission (any part refused) | "You don’t have permission to view the Finance Dashboard" |

### Header

| Test | What should happen |
|---|---|
| Normal | "Live" with the last-updated time |
| Today's figures or recent payments failed | "Updates paused" |
| A past day picked on the Collected card | "Past day" |
| Click refresh | Reloads every dashboard figure |
| Exchange Rates button | Goes to Exchange Rates |
| Collect Payment button | Goes to the Payment Console |

### Summary cards

| Test | What should happen |
|---|---|
| Collected card, default | "Collected Today", one line per currency |
| Pick an earlier day | "Collected {dd Mon yyyy}" and that day's figures |
| Date picker | Can't pick a day after today ("Pick today or an earlier day") |
| Pick today again | Back to "Collected Today" |
| Change against the day before | Up or down percentage, "vs yesterday" (or "vs day before" for a past day) |
| No figure for the day before | "—" |
| Nothing collected | "Nothing collected today or yesterday" (or "…that day or the day before") |
| Large amounts | Spelt out, e.g. "UGX 57.4 million", with the full figure on hover |
| Students Fully Cleared | Count; clicking opens the cleared student list |
| Access Blocked | Count; clicking opens the blocked student list |
| Outstanding Balances | Owed per currency; clicking switches to the Outstanding tab |
| Nothing owed | "Nothing owed" |
| A card fails to load | "Couldn’t load" with a Retry |

### Needs attention

| Test | What should happen |
|---|---|
| Nothing to flag | "Nothing needs attention" and "Rates, receipt books and banks all look fine." |
| Blocked banks used recently | "Blocked banks in use", "Payments in the last {n} days" |
| A category with no active receipt book | "No active book", "Cashiers can’t issue receipts" |
| A receipt book running low | Shown under "Receipt books running low", with a link to Receipt Books |
| A currency without today's rate | "Exchange rates not set today", "Last set {date}" and "{n} days old", with a "Set rates" link |
| A currency never given a rate | "No rate on record" and "Never set" |
| Count | The number of urgent items in the heading |

### Analysis tabs

| Test | What should happen |
|---|---|
| Default | Collection Trends tab, from the 1st of this month to today, grouped by Day |
| From after To | The pickers refuse it |
| Range over 366 days | "The date range cannot exceed 366 days." and nothing is loaded |
| Group by Day | One point per day, days with no payments at zero |
| Group by Week | Days added up into weeks, labelled "w/c {d} {Mon}" |
| Group by Month | Asked of the server by month, labelled "{Mon} {yyyy}" |
| Several currencies | A currency switch; UGX picked first, else the first one |
| Breakdown | By Category, Method, Fee type or Cashier |
| Fee type rows | "{code} · {name}" |
| Cashier breakdown | Notes "Imported payments show as “Unknown user”" |
| More than 8 rows | "Show all {n}" opens the rest |
| Nothing in the range | "Nothing in this range." |
| Discounts tab | Total given, share of tuition and a list by discount type |
| No discounts | "No discounts given in this range." |
| Discounts link | Goes to the Discount report |
| Outstanding tab | Student clearance bar (fully cleared, owing not blocked, blocked) and the total owed |
| Owed split | Current semester and earlier semesters |
| By sponsor | Hidden when every student is "Not specified" |
| By programme and top defaulters | Listed for the picked currency, with the programme as "{code} — {name}" |
| By programme with no code or name | "Unknown programme {n}" |
| Top defaulter with no programme | "—" |
| Nothing owed | "Nothing is owed by this intake’s students." |
| Outstanding link | Goes to the Outstanding report |
| A tab fails to load | "Couldn’t load {what}" with the server's message and a "Try again" button |

### Collection by fee type

| Test | What should happen |
|---|---|
| Each fee type | Expected, collected and rate, per currency |
| A section still loading | "Loading…" and "The first load can take a few seconds." |
| Overpaid by 1% or more of the expected amount | "Overpaid {currency} {amount}: check payments" |
| Overpaid by less than 1% | Not flagged |
| Registration fee | "{registered}/{students} registered" |
| NCHE and Guild | Their collected amounts in a separate strip |

### Recent payments

| Test | What should happen |
|---|---|
| Today's payments | The latest 3, headed "— Today" |
| None today | "No payments yet today · showing the latest day with payments", plus "(3 of {n})" when there are more |
| A past day picked | That day's payments |
| A payment with no method | "Unclassified" |
| Programme column | "{code} — {name}"; just the one it has if the other is missing; "—" if both are |
| Time column | "HH:MM" from the entry time, or "—" |
| A payment that arrived since the last refresh | Highlighted briefly |
| First load | Nothing highlighted |
| View all | Goes to the Transaction report for that day |

## 4. Data loading (Custom hooks: `hooks/finance/useFinanceDashboard.ts`)

*What each data hook loads, when it is allowed to run, and how often it refreshes.*

| Test | What should happen |
|---|---|
| Every hook | Saved under keys starting with "finance", "dashboard" |
| Summary (`useDashboardSummary`) | Runs only with an intake; today when no date is given |
| Summary and recent payments for today | Refresh every 60 seconds |
| Summary and recent payments for a past day | Don't refresh on their own |
| After a failed load | Stops refreshing on its own |
| Outstanding and fee type | Refresh every 5 minutes |
| Attention (`useDashboardAttention`) | Runs without an intake |
| Collections and discounts | Run only with an intake, both dates and a valid range; keep the old figures while new ones load |
| Cleared and blocked students | Run only when the list is open; keep the old page while the next loads |

## 5. Server requests (API calls: `lib/api/finance/dashboard.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Summary | GET `/api/v1/finance/dashboard/summary?fromDate&toDate&intakeGuid` |
| Outstanding | GET `…/outstanding?intakeGuid&topCount` (10 by default) |
| Fee types | GET `…/collection-by-fee-type?intakeGuid` |
| Cleared students | GET `…/cleared-students` with intakeGuid, pageNumber and pageSize |
| Student list filters | campusGuid, programGuid and search only when set; semesterGuids, batchGuids and regStatuses repeated once per choice |
| Blocked students | GET `…/blocked-students`, same filters |
| Recent payments | GET `…/recent-payments?intakeGuid&limit`, plus `date` only when given |
| Attention | GET `…/attention`, no filters |
| Collections | GET `…/collections?fromDate&toDate&intakeGuid&granularity` (Day or Month) |
| Discounts | GET `…/discounts?fromDate&toDate&intakeGuid` |
| No intake | `intakeGuid` is left out |
| The server returns an error | The error is passed back to the page |
