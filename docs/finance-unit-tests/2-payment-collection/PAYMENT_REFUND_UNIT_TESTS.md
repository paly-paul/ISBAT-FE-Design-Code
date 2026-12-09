# Payment Refund: Unit Test Cases

**Page:** Finance → Payment Console - Refund

Payment Refund returns money for the three cases where a refund is allowed:
- a passed-out student's library deposit
- an application the Registrar rejected
- a student terminated for a fake certificate

Staff search for the person, pick what to refund and record it. Library deposits can also be
refunded for many students at once.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Format an amount (`fmtAmt`) | Thousands separators, at most 2 decimal places (e.g. `50000` → **50,000**) |
| Initials for the student card (`initialsFor`) | First letter of the first two words, in capitals |
| Today's date (`todayYmd`) | Today as YYYY-MM-DD |
| Library deposit lines for a student | Main-ledger lines first, then other-ledger lines, each tagged with its source |
| Total of the selected lines | Added up per currency, e.g. "UGX 50,000 + USD 20" |
| Picked programme or batch is missing from a new list | It's kept at the top of the list so the pick still shows |

## 2. The forms and pop-ups (Components)

*Each tab and form tested on its own: does it show the right things, and react correctly when the
user types, picks or clicks?*

### Searching (all three tabs)

| Test | What should happen |
|---|---|
| Click into the search box | The list opens and loads |
| Type 1 character | Nothing is sent to the server |
| Type 2 or more characters | Sent after a short pause (0.4 seconds); Enter sends it straight away |
| While searching | "Searching…" |
| The search fails | "Search failed. Please try again." |
| Nothing found | "No rejected applications found." / "No passout students found." / "No fake-certificate terminations found." |
| Click outside the list | The list closes |
| Pick a result | The student card is shown and a Clear button appears |
| Click Clear | The pick and the search are cleared |

### Student card (`RefundStudentCard`)

| Test | What should happen |
|---|---|
| Rejected application | Status "Rejected by Registrar", with the application ref, email and phone |
| Fake-certificate termination | Status "Terminated — Fake Certificate", with the reg. no. and termination remarks |
| Fake-certificate student with no application | "Application record not found": "Couldn't resolve this student's application record — refunding isn't possible without it." |
| Passout student | Programme, reg. no., batch and campus, with the photo if there is one |

### Refunding one payment (Rejected and Fake-Certificate tabs, `RefundLedgerPicker`)

| Test | What should happen |
|---|---|
| While loading | "Loading unrefunded payments…" |
| Loading fails | "Couldn't load payment ledger lines." |
| Nothing left to refund | "Nothing to refund": "No unrefunded ledger payments found for this application." |
| No line picked | The amount, currency and remarks are disabled and Submit is disabled |
| Pick a line | It's marked "Selected"; the amount and currency are filled in from the total paid |
| Several payments on the same ledger | The note says it covers every unrefunded payment on that ledger, "({n} payments, highlighted on the left)", and "a ledger can only be refunded once, ever" |
| Amount empty or 0 | "Refund amount must be greater than 0." |
| Amount more than was paid (same currency) | "Refund amount exceeds the total paid into this ledger ({total})." |
| No currency | "Please select a currency." |
| No refund date | "Please select a refund date." |
| User can't create refunds | Submit is disabled; trying anyway gives "You do not have permission to create refunds." |
| Refund succeeds | "Refund Recorded" pop-up with the ledger, amount and refund date; the form is cleared |
| Refund fails | "Couldn't Record Refund" pop-up with the server's message, or "Failed to record refund. Please try again." |
| Click Cancel | The form is cleared |
| Click "Refund History" | A pop-up lists each refund's ledger, amount, currency, date and remarks; empty gives "No records found." |
| Refund history fails to load | "Couldn't load refund history." |

### Passout / Library Deposit tab

| Test | What should happen |
|---|---|
| Open the tab | Starts in "Single Student" mode |
| Switch between Single Student and Bulk | The selected lines and earlier results are cleared |
| Student has no linked application | "No linked application for this student — cannot refund on either ledger."; their lines are greyed out and can't be ticked |
| Student can't be loaded | "Couldn't load this student, or they're no longer marked Passout." |
| Student has no library deposit lines | "Nothing to refund": "No unrefunded Library Deposit lines found for this student." |
| Bulk filters | Intake, Campus, Programme and Batch; Programme needs a campus first and Batch needs a programme first |
| Change a bulk filter | Back to page 1 and the selection is cleared |
| Bulk: nothing matches the filters | "No unrefunded Library Deposit lines match these filters. Try clearing one." |
| Each line | Shows its source: "Main Ledger" or "Other Ledger" |
| Tick "select all" | Every line that can be refunded is ticked; some ticked shows a part-ticked box |
| Nothing ticked | "Select a line to refund it." and the Refund button is disabled |
| Lines ticked | The total per currency and "{n} lines selected"; in Bulk also "· {n} students" |
| Refund button | Reads "Refund {n} Line(s)" |
| No refund date | "Please select a refund date." |
| User can't create refunds | "You don't have permission to create refunds." and Refund is disabled |
| All lines refunded | "Refunds Recorded!": "Refunded {n} line(s) successfully."; the remarks are cleared |
| Some lines fail | "Some Refunds Failed": "{ok} of {n} line(s) refunded — {failed} failed. Failed lines are still selected; see the results below." |
| Every line fails | The same message, titled "Couldn't Record Refunds" |
| The results table | Each line marked "Refunded" or "Failed", with the error ("Unknown error" if none) |
| The whole bulk request fails | "Couldn't Record Refunds": "Bulk refund request failed. Please try again." |
| Single Student mode | Sends one refund per line, all at once |
| Bulk mode | Sends every line in one bulk request |

## 3. The whole page (Page: `app/finance/payment-refund/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | Title "Payment Console - Refund" and three tabs; "Passout / Library Deposit" is open |
| Click a tab | That tab opens: "Rejected by Registrar" or "Fake-Certificate Termination" |
| Switch tabs | The tab starts fresh, with no student picked |
| User can add | Refunds can be created on every tab |
| User can't add | Every tab blocks refunds |

## 4. Data loading (Custom hooks: `hooks/finance/usePaymentRefund.ts`, `hooks/academic/useRefundSearch.ts`)

*The code that fetches and saves refund data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading the lines for an application (`useLedgerDetailsBatch`) | Loads once and keeps the result |
| Loading the total paid (`useTotalPaid`) | Only once a ledger is picked |
| Loading the refund history (`useRefundsByApplication`) | Loads for the picked application |
| Recording a refund (`useCreateRefund`) | Refreshes that application's refund history and ledger options, the refund list and the searches |
| Recording a bulk refund (`useBulkRefundPassoutLibraryDeposit`) | Refreshes the refund history of every application in it, the refund list, the other-ledger lines and the searches |

## 5. Server requests (API calls: `lib/api/finance/paymentRefund.ts`, `lib/api/academic/refundSearch.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Searching rejected applications | GET `/api/v1/admissions/refund-search/rejected-applications` with search, page and page size |
| Searching passout students | GET `/api/v1/students/refund-search/passout-library-deposit` with the search or filters |
| Loading one passout student | GET `/api/v1/students/refund-search/passout-library-deposit/{studentGuid}` |
| Searching fake-certificate terminations | GET `/api/v1/students/refund-search/fake-certificate-terminations` |
| Loading the lines (`getLedgerDetailsBatch`) | POST `/api/v1/finance/refund/ledger-details-batch`; no applications sends nothing |
| Loading the total paid (`getTotalPaid`) | GET `/api/v1/finance/refund/total-paid` with application and ledger |
| Recording a refund (`createRefund`) | POST `/api/v1/finance/refund/applications/{guid}` |
| Loading the refund history (`getRefundsByApplication`) | GET `/api/v1/finance/refund/by-application/{guid}` |
| Recording a bulk refund (`bulkRefundPassoutLibraryDeposit`) | POST `/api/v1/finance/refund/passout-library-deposit/bulk` with every line |
| The server returns an error | The error's message is passed back to the page |
