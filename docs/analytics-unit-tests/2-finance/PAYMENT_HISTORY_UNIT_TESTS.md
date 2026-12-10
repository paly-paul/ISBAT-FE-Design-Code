# Payment History: Unit Test Cases

**Page:** Analytics → Finance → Payment History

Payment History lists every receipt in the system: tuition, other fees, NCHE, guild and advance
deposits. Staff can search and filter the whole list, print a receipt, open the student in the
Payment Console, edit a tuition payment, or cancel a payment.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Colour of the fee-type badge | Tuition green, Other blue, NCHE and Guild purple, Advance amber; any other category grey |
| Colour of the method pill | Cash blue, Cheque amber, Bank cyan, Demand Draft purple, Online green; anything else blue |
| Format an amount | Thousands separators, at most 2 decimal places (e.g. `1234567.891` → **1,234,567.89**) |
| Which payment kinds can be cancelled (`isCancellableCategory`) | Categories 1 to 5 can; 0, 6 and anything else can't |
| Is a cancel error worth retrying (`isRetryableVerifyError`) | Yes for "… could not be verified. Please try again."; no for any other message or an empty one |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Cancelled badge (`CancelledBadge`)

| Test | What should happen |
|---|---|
| A live payment | Nothing is shown |
| A cancelled payment | A red "Cancelled" badge, with the reason and "{who} · {date}" underneath |
| Hover over the badge | The tooltip reads "Reason: {reason}" and "Cancelled by {who} · {date}" |
| Compact badge | Only the "Cancelled" badge; no reason or who/date lines |

### Edit Payment pop-up (`EditPaymentModal`)

| Test | What should happen |
|---|---|
| Open it on a payment | Title "Edit Payment — {label}"; the amount and date are filled in from the payment; the remarks are empty |
| Amount empty or negative | "Amount must be 0 or greater." |
| Amount is 0 | Accepted |
| Date cleared | "Please select a payment date." |
| Date before 20-Oct-2016 or in the future | "Payment date must be between 20-Oct-2016 and today." |
| Tick "Also change currency" but pick none | "Please select a currency, or turn off "Also change currency"." |
| Tick "Also change payment type / bank / receipt book", pick no receipt book | "Please select a receipt book for the new payment type." |
| Change to a non-cash type with no bank | "Please select a bank for the new payment type." |
| Payment type is Cash | No Bank field |
| Receipt book list | Only books that match the type: Cash books for Cash, Bank books for every other type |
| Change the payment type | The receipt book and bank are cleared |
| Save with nothing extra ticked | Currency, receipt book, pay type and bank are all sent as empty (left unchanged) |
| Remarks left blank | Sent as empty |
| Save succeeds | "Payment Updated!" pop-up: "Payment {label} has been updated." |
| Server says the date is wrong | The message is shown under Payment Date |
| Server says the base currency isn't set up | "Couldn't Update Payment" with the message and "Please contact an administrator." |
| Any other server error | "Couldn't Update Payment" pop-up with the server's message, or "Failed to update payment. Please try again." |
| Saving is in progress | The button reads "Saving…" and can't be clicked again |

### Cancel Payment pop-up (`CancelPaymentModal`)

| Test | What should happen |
|---|---|
| Open it on a payment | Title "Cancel Payment", the payment's label, and the warning "Cancelling recalculates this student's later payments." |
| No reason typed | The "Cancel Payment" button is disabled |
| Reason is only spaces | "Please enter a reason for cancelling." |
| Type a reason | The counter reads "{n}/200"; typing stops at 200 characters |
| Confirm | The reason is sent trimmed |
| Cancel succeeds | "Payment Cancelled!" pop-up: "{label} has been cancelled." |
| Server refuses (e.g. already cancelled) | The server's message is shown in the pop-up; the typed reason is kept |
| Server says "… could not be verified. Please try again." | The button changes to "Try Again" |
| Cancelling is in progress | "Cancelling…"; "Keep Payment" and ✕ don't close it |
| Click "Keep Payment" | The pop-up closes and the reason is cleared |

## 3. The whole page (Page: `app/finance/payment-history/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | Title "Payment History", the filters and the Transactions table |
| The table columns | Receipt #, Date, Student No., Student Name, Programme, Fee Type, Paid, Cur., UGX Value, Rate, Method |
| Programme column | "{code} — {name}"; just the one it has if the other is missing; "—" if both are |
| A value is missing (receipt, currency, method, UGX value) | "—" is shown |
| Type 1 character in the search | Nothing is sent to the server |
| Type 2 or more characters | Sent after a short pause (0.4 seconds), not on every key |
| While the search is waiting to be sent | The table shows its loading state, not the old rows |
| Type a receipt number | Sent after the same short pause |
| Pick a From date after the To date | "From date must not be after To date" |
| Pick Status = Cancelled | The Cancelled reason, Cancelled from/to and Cancelled by filters appear |
| Change Status away from Cancelled | Those filters are hidden and cleared |
| Change any filter or the page size | Goes back to page 1 |
| Page size options | 10, 20, 50 and 100 per page; 20 by default |
| No rows, no filters | The plain empty state |
| No rows with a Fee Type filter | "No transactions match. Advance, NCHE and guild payments are left out by the Fee Type, Cur. or Method filters; clear them to see everything." |
| No rows with a Cur. or Method filter | The same message, naming only NCHE and guild payments |
| No rows with other filters | "No transactions match the active filters. Try adjusting or clearing them." |
| Click "Clear filters" | Every filter and the search are reset |
| The server returns an error | "Couldn't load transactions" with the server's message, or "Could not load the payment history." |
| A cancelled row | Shows the Cancelled badge; no Cancel action; Edit is disabled |
| Print on a tuition or other-fee row | Opens the receipt PDF |
| NCHE, guild or advance row | No Print action |
| Print fails | "Couldn't Open Receipt" pop-up with the server's message, or "Could not load the receipt." |
| User has no print permission | Print is blocked |
| Click "View student" | Searches by student number and opens the Payment Console on that student |
| View student finds no match | "Couldn't Open Student": "{studentNo} can't be opened in the Payment Console. The student may have passed out." |
| View student search is refused (403) | "You don't have access to search students. Please contact an administrator." |
| Row with no student number | No "View student" action |
| Edit on a tuition row, user can edit | Opens the Edit Payment pop-up |
| Edit on other categories, or user can't edit | No Edit action |
| Cancel on any live row | Opens the Cancel Payment pop-up, labelled "{fee type} · {receipt} · {amount} {currency} · {student}" |

## 4. Data loading (Custom hooks: `hooks/finance/usePaymentConsole.ts`, `hooks/finance/usePaymentCancel.ts`)

*The code that fetches and saves data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading the list (`usePaymentHistoryList`) | Asks for the filter lists only on the first load of each set of filters |
| Moving to another page | The filter lists aren't asked for again; the ones already loaded stay |
| Changing the filters | The old filter lists stay on screen until the new ones arrive |
| Editing a payment (`useUpdatePayment`) | Refreshes the Payment History list and the Registrar's Desk |
| Editing from the Payment Console | Also refreshes that student's history and balance |
| Cancelling a payment (`useCancelPayment`) | Refreshes every finance list that shows this student's money (console, payments, other payments, NCHE, guild, advance) |
| Who can cancel (`useCancelPermissions`) | Tuition and Other need Payment Console's `cancel`; NCHE and Guild need NCHE & Guild's; Advance needs Advanced Payments'. *Not in use yet: the page doesn't check it.* |

## 5. Server requests (API calls: `lib/api/finance/paymentConsole.ts`, `lib/api/finance/paymentCancel.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Loading the list (`getPaymentHistoryList`) | GET `/api/v1/finance/payment-console/payment-history` with pageNumber and pageSize |
| Filters with several values | Each value is sent as its own repeated parameter |
| Empty filters | Left out of the request |
| First load of a set of filters | Adds `includeFilterOptions=true` |
| The server returns nothing | An empty list with no filter options |
| Editing a payment (`updatePayment`) | PUT `/api/v1/finance/payment-console/payments/{guid}` |
| Cancelling tuition, other or advance | POST to `…/payment-console/payments/{guid}/cancel`, `/other-payment/{guid}/cancel` or `/advance-payment/{guid}/cancel` with the trimmed reason |
| Cancelling NCHE or guild | POST to `/nche/payment-nche/{guid}/cancel` or `/guild/payment-guild/{guid}/cancel`; a bare `true` answer counts as success |
| Tuition receipt (`getPaymentReceiptPdf`) | GET `/api/v1/finance/payment-console/payments/{guid}/receipt` as a file |
| The server returns an error | The error's message is passed back to the page |
