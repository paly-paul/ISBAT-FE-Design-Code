# Finance Module: Filter API Requirements

**Date:** 2026-12-07
**For:** Backend team
**Scope:** Finance module pages, as listed in the current menu

## Why

We are adding column filters (the funnel dropdown in a table header) to the Finance tables, as
already done for Academic and Admission. Each filter needs two things:

1. **A parameter on the table's list API**, so the filter covers every page of results, not only the
   rows on screen.
2. **An API for the filter's options.** Options must come from a `/dropdown` endpoint, an
   `/enums/...` endpoint or a `filter-options` response. These need no permission beyond login.
   The frontend will **not** fill a filter from another page's list API (e.g. `GET /finance/ledgers`
   or `GET /academic/batches`): those are tied to that page's permission, so a user without it
   would get a 403 and an empty filter.

This document lists what is missing for each.

## General rules for every new parameter

- **Query parameters on the existing list API:** every "new parameter" below is a query-string
  parameter on that page's **existing** `GET` endpoint, the same request that returns the table rows.
- **Several values:** where a parameter says "several values", repeat it in the query string, the same
  way the transaction report already takes `payTypes`: `?payTypes=1&payTypes=3`.
- **Optional:** leaving it out returns everything, as today.
- **Combines with the rest:** works together (AND) with the existing filters, `search` and paging.
- **Accurate totals:** `totalCount` (and the report `summary`) reflect the filtered result.
- **No match:** an unknown value returns an empty list, not an error.

## General rules for every new options API

- **Login only:** no permission beyond being an authenticated user, like the existing `/dropdown`
  endpoints.
- **Unpaged:** returns the full list in one response.
- **Enums:** same shape as the existing `GET /finance/enums/{enum-name}` (`value` + `name`).

---

## Priority 1: Advanced Payments

**API:** `GET /api/v1/finance/advance-payment`
**Page:** Finance → Advanced Payments

Today the API takes only `page`, `pageSize`, `studentGuid` and `applicationGuid`. The page's search
box can only search the 10 rows on screen, and the Currency filter has no parameter to use.

| New parameter | Type | Meaning | Filter it brings back | Options from |
|---|---|---|---|---|
| `currencyGuid` | guid, ideally several values | Deposits in this currency (`currency.currencyGuid`) | Cur. column | `GET /finance/currencies/dropdown` (exists) |
| `payTypes` | int, several values (`1` Cash … `5` Online) | Matches `payType` | Method column | `GET /finance/enums/payment-types` (exists) |
| `search` | string | Contains-match on student name, student number, `advPaymentCode` and `receipt` | Search box (whole list) | — |

**`currencyGuid` is already sent:** the frontend sends `?currencyGuid=` when a currency is picked
(requested on 2026-12-01). The docs don't list it yet, so we think the API ignores it and returns
the unfiltered list. Please add it, or tell us if it already works.

**Also needed in the response:** `studentName` and `studentNum` on each item. The page now looks up
each row's student profile separately (one extra request per row), and those lookups return 403 for
users without the student-profile permission.

---

## Priority 2: report columns that have no filter

These three reports already have a filter bar at the top, and every documented parameter is in use
there. The columns below are shown in the table but have no parameter. Please add each one to the
`GET …/preview` query **and** as the same field in the `POST …/export` body, so the downloaded file
matches what's on screen.

### 1. Transaction report

**API:** `GET /api/v1/finance/reports/transaction/preview` and `POST …/export`
**Page:** Finance → Reports → Transaction

| New parameter | Type | Meaning | Filter it adds | Options from |
|---|---|---|---|---|
| `sources` | int, several values (`1`…`5`, as in `source.value`) | Rows of these sources only | Source column | **New:** `GET /finance/enums/transaction-report-sources` (see item A below) |
| `currencyGuids` | guid, several values | Rows paid in these currencies | Currency column | `GET /finance/currencies/dropdown` (exists) |

### 2. Discount report

**API:** `GET /api/v1/finance/reports/discount/preview` and `POST …/export`
**Page:** Finance → Reports → Discount

| New parameter | Type | Meaning | Filter it adds | Options from |
|---|---|---|---|---|
| `sources` | int, several values (`1` DirectPayment, `2` AdvanceAdjustment) | Matches `source.value` | Source column | **New:** `GET /finance/enums/discount-report-sources` (item B) |
| `payTypes` | int, several values (`1`…`5`) | Matches `payMode.value` | Paymode column | `GET /finance/enums/payment-types` (exists) |
| `currencyGuids` | guid, several values | Rows in these currencies | Currency column | `GET /finance/currencies/dropdown` (exists) |

Assigned rows (`NotApplied` / `Cancelled`) have no source, pay mode or currency, so they would drop
out while one of these filters is set, the same way the transaction report handles refunds and
`payTypes`.

The existing `status` parameter (Applied / NotApplied / Cancelled) also has no options API. See
item C below.

### 3. Outstanding report

**API:** `GET /api/v1/finance/reports/outstanding/preview` and `POST …/export`
**Page:** Finance → Reports → Outstanding

| New parameter | Type | Meaning | Filter it adds | Options from |
|---|---|---|---|---|
| `currencyGuids` | guid, several values | Students with an outstanding balance in these currencies, showing only those currency lines | Currency column | `GET /finance/currencies/dropdown` (exists) |

---

## Priority 3: options APIs that don't exist yet

The filters above and below need these. Each one is a small, login-only endpoint.

| # | New API | Returns | Used by |
|---|---|---|---|
| A | `GET /finance/enums/transaction-report-sources` | `1` DirectPayment, `2` AdvanceAdjustment, `3` AdvanceDeposit, `4` OtherPayment, `5` Refund | Transaction report → Source |
| B | `GET /finance/enums/discount-report-sources` | `1` DirectPayment, `2` AdvanceAdjustment | Discount report → Source |
| C | `GET /finance/enums/discount-report-statuses` | `1` Applied, `2` NotApplied, `3` Cancelled | Discount report → Status (`status` parameter already exists) |
| D | `GET /finance/gen-sets/types` | The distinct `type` codes (e.g. `LEF`) | General Settings → Type |

For D, `type` is a free-text code, so there's no enum to reuse. If a Type filter isn't worth an
endpoint for a short list, tell us and we'll leave that filter out.

### Please document these two dropdowns

The frontend already calls these, and they work, but neither has a page in the API docs. Please add
the docs and confirm they need no permission beyond login:

- `GET /api/v1/finance/cooperates/dropdown?search=` (Discount Allocation → Cooperate)
- `GET /api/v1/students/sponsor-categories/dropdown?search=` (report filters → Sponsor)

---

## Questions to confirm

1. **Transaction report `programGuid` returns nothing.** The doc's "Known limitation" says the lookup
   of a programme's semesters is refused (403), so `programGuid` on its own returns an empty result.
   The page sends `programGuid` whenever a Programme is picked, so picking only a Programme shows an
   empty report today. Is a fix planned? Until then, should the frontend require at least one
   semester when a Programme is picked?
2. **Advance deposits status.** The page shows each deposit as Available, Partially Drawn or Fully
   Drawn, worked out from `balance` and `amount`. Is a filter on this wanted? If so it would need a
   `drawStatus` parameter and a `GET /finance/enums/advance-draw-statuses` options API.

---

## No backend change needed

The parameter and the options API both exist already. On the master pages the page loads its own
full list (the same permission as the page), so the filter narrows those rows in the browser.

| Page | Column filter | Parameter | Options from |
|---|---|---|---|
| Payment History | Programme, Fee Type, Cur., Method (done) | `programGuids`, `ledgerGuids`, `intCurrencies`, `payTypes` | `GET /academic/program-master/dropdown`; the register's own `filterOptions` |
| Exchange Rates → history | Currency | `currencyGuid` | `GET /finance/currencies/dropdown` |
| Outstanding report | Status (already above the table) | `regStatuses` | `GET /students/enums/reg-statuses` |
| Bank Master | Status | own list | `GET /finance/enums/proc-bank-statuses` |
| Bank Branch Master | Bank, Status | own list | `GET /finance/banks/dropdown`; `GET /finance/enums/proc-bank-statuses` |
| Discount Master | Calculation Type, Carry Forward | own list | `GET /finance/enums/discount-calc-types`; Carry Forward is Yes / No |
| Ledger Master | GL Account | own list | `GET /finance/proc-gl-accounts/dropdown` |
| Ledger Others | GL Account | own list | `GET /finance/proc-gl-accounts/dropdown` |
| Processing Banks | Status, Blocked | own list | `GET /finance/enums/proc-bank-statuses`; Blocked is Yes / No |
| Processing GL Accounts | Type, Status, Blocked | own list | `GET /finance/enums/proc-gl-account-types`, `…/proc-gl-account-statuses`; Blocked is Yes / No |
| Receipt Books | Category, Book Category, Status | own list | `GET /finance/enums/receipt-categories`, `…/receipt-book-categories`, `…/receipt-book-statuses` |

**Frontend fix, no backend change:** Payment Refund → Passout Library Deposit fills its Batch picker
from `GET /academic/batches` (the Batch Management list, which returned 403 for a non-academic user).
It will move to `GET /academic/batches/dropdown`, which takes the same `intakeGuid` and `programGuid`.

No column filters are planned for the single-student tables (Payment Console, Student Statements,
NCHE / Guild history, refund history), the Dashboard summary tables, Cooperates or Currency Master
(code and name only). Ledger Adjustments is not connected to an API yet.
