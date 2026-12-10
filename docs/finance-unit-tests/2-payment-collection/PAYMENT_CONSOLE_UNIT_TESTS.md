# Payment Console: Unit Test Cases

**Page:** Finance → Payment Console

The Payment Console is where cashiers collect money from a student. They search for the student,
see what they owe, and record a payment. The Semester Payment tab takes tuition: the server
decides which fees the money settles, and anything left over is kept as an advance. It can also
settle fees from an advance deposit the student already has (Apply Advance). The Other Payment
tab takes other fees, such as library fines, resit exams or grievance fees.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Format a balance figure | Always 2 decimal places (e.g. `500` → **500.00**) |
| Format money with a currency | "UGX 1,234.00"; with no code, just the number |
| Student's name from first and last name | "Alice Tumukunde"; both missing gives "—" |
| Name in the search results | The full student name, else the first name, else "—" |
| Initials for the avatar | First letter of the first two words, in capitals (e.g. "alice tumukunde" → **AT**) |
| Is the student self-paid (`isSelfPaidStudent`) | The student's own self-paid flag wins; if it's missing, category 1 means self-paid; nothing at all gives "unknown" |
| Category shown in the header (`sponsorCategoryLabel`) | The sponsor's name (e.g. "HESFB") if there is one, else "Self-paid" or "Sponsored", else "—" |
| Refugee shown in the header (`refugeeLabel`) | 1 gives "Refugee"; anything else gives "No" |
| Receipt book for a payment method (`PAY_TYPE_TO_RECEIPT_CATEGORY`) | Cash uses Cash books; Cheque, Bank, Demand Draft and Online use Bank books |
| Is it a payment-date error (`isPayDateError`) | Yes for messages about "payment date", "pay date" or "must be dated today" |
| Is it the resit ledger (`isResitLedger`) | Yes only for "Resit Exam Fee" (any case, spaces trimmed) |
| Find the grievance ledger (`findGrievanceLedger`) | The one ledger whose name or code contains "griev"; none or several gives nothing |
| Find a penalty ledger (`findPenaltyLedger`) | Class test: "Penalty-CBT" or code "CBT"; Coursework: "Penalty for Coursework" or code "CW1P"; only when exactly one matches |
| Penalty amount check | An amount that isn't a multiple of the unit fee gives "Enter a multiple of {unit}." |
| Balance after this payment | Total payable minus this payment's amount; coverage is capped at 100% |

## 2. The forms and pop-ups (Components)

*Each part of the form tested on its own: does it show the right things, and react correctly when
the user types, picks or clicks?*

### Student search

| Test | What should happen |
|---|---|
| Click Search with nothing typed | "Please enter a student number or name." |
| Fewer than 3 characters | "Search term must be at least 3 characters."; the list reads "Type at least 3 characters to search." |
| While searching | "Searching…" |
| No matches | "No matching applications found." |
| The search fails | "Search failed. Please try again." |
| The user has no search access (403) | "You don't have access to search students. Please contact an administrator." |
| Scroll to the bottom of the results | The next page of results loads |
| Pick a student | Their details load, the tabs reset to Semester Payment, and "Loaded: {name}" is shown |

### Student details

| Test | What should happen |
|---|---|
| While loading | "Loading applicant profile…" |
| It fails | "Couldn't load this applicant's profile." |
| The profile is refused (403) | "You don't have access to view this student's details. Please contact an administrator." |
| Loaded | Shows student/reg. no., semester, batch and year, fee structure, refugee and category |

### Semester Payment form

| Test | What should happen |
|---|---|
| Click Save with nothing filled in | "Amount is required.", "Please select the currency received.", "Please select a receipt book." |
| Amount is negative | "Amount must be zero or greater." |
| Amount is 0 | Accepted: it books a discount-only settlement |
| Date cleared | "Payment date is required." |
| Method isn't Cash, with no bank | "Bank account is required for non-cash payments." |
| Method is Cash | No Bank Name or Bank Transaction Ref fields |
| Receipt book list | Only active books that match the method |
| Click Cancel | The form goes back to its defaults; nothing is sent |
| User can't add payments | "Save & Generate Receipt" is hidden |
| Saving is in progress | The button reads "Saving…" and can't be clicked again |

### Currency Received

| Test | What should happen |
|---|---|
| A student is loaded | The balance is loaded without a currency first; the fee structure's currency is then picked and the balance loads again in it |
| The fee structure has no currency, or the balance isn't found (404) | No currency is picked |
| The fee structure's currency isn't in the list | No currency is picked |
| The cashier picks a currency | Their pick is kept, even if the balance loads afterwards |
| New student, New Payment, or a payment is saved | Goes back to the fee structure's currency |

### Amount shortcut button

| Test | What should happen |
|---|---|
| The student has a discount | Only "Due after discount · {currency} {amount}" |
| No discount | Only "Full semester balance · {currency} {amount}" |
| Click the button | Amount Received is filled with its figure and any error on it clears |
| The amount matches the button | The button shows as picked |
| An exchange rate is missing | The button can't be clicked |
| Its figure is missing or 0 | No button |
| Paying an upcoming semester | The figure is that semester's, after discount |

### Total payable

| Test | What should happen |
|---|---|
| Total payable | The server's after-discount figure (`currentSemesterNetPayable`), in the picked currency |
| Paying an upcoming semester | That semester's after-discount figure (`semesterNetPayable`) |
| The server sends no figure, or a new date or currency is loading | "—" |
| Upcoming Semesters pop-up | Each semester's after-discount figure; "—" with the exchange rate message when there is none |

### Exchange rate check

| Test | What should happen |
|---|---|
| No rate for the currency on the payment date | The server's message is shown and "Save & Generate Receipt" is disabled |
| The user may add the rate | An "Add exchange rate · {code} for {date}" box for each missing currency |
| Add a rate with nothing typed | "Enter the {code} rate." |
| Rate saved | "{code} rate saved for {date}." and the check runs again |
| Someone else already added it | "A {code} rate for {date} was already added." and the check runs again |
| Saving the rate fails | The server's message, or "Could not save the {code} rate." |
| Click "Exchange Rates" | Today's USD and KSH rates are shown or hidden |
| A rate for today is missing | "No {code} rate for today — click to enter it" |

### Saving a tuition payment

| Test | What should happen |
|---|---|
| Save succeeds | The receipt card appears with the receipt, code, name, ref, programme, method, date, amount, applied amount and balance |
| Date and time on the receipt | Hours and minutes only, no seconds |
| Part of the money is left over | The receipt shows "Recorded as Advance" with the leftover amount |
| The server adds an advance or re-registration note | The note is shown on the receipt |
| Student is behind on results (409) | A confirm box with the server's message and "Proceed with this payment anyway?"; OK sends it again with the override |
| No exchange rate (`exchange_rate_missing`) | "Couldn't Save Payment" with the message; the rate check runs again |
| Base currency isn't set up | "Couldn't Save Payment": "{message} Please contact an administrator." |
| Amount is more than the programme owes | The message is shown under Amount |
| Receipt book, bank, currency, payment type or date problem | The message is shown under that field |
| Another cashier paid first (`concurrent_update`) | "Couldn't Save Payment" with the message; the balance is reloaded |
| Any other error | "Couldn't Save Payment" with the message, or "Failed to save payment. Please try again." |

### Apply Advance (on the Semester Payment tab)

| Test | What should happen |
|---|---|
| The student has no advance deposits | No "Apply Advance" box |
| Tick "Apply Advance" | The form changes to draw from a deposit |
| No deposit picked | "Please select an advance deposit to draw from." |
| Amount empty or 0 | "Amount must be greater than 0." |
| Applied | "Adjustment Recorded" pop-up with the adjustment code, amount applied, receipt and remaining deposit balance |
| It fails | "Couldn't Apply Advance" with the server's message, or "Failed to record adjustment. Please try again." |
| Pick a deposit | Its adjustment history is shown; empty gives "No adjustments recorded against this deposit yet." |

### Other Payment form

| Test | What should happen |
|---|---|
| Open the tab | One empty ledger row; currency set to the default (UGX); today's date |
| Add and remove rows | A row can be added; the last row can't be removed |
| No ledger with an amount | "Add at least one ledger with an amount greater than 0." |
| A ledger already used in another row | It isn't offered in this row's list |
| A ledger with no amount | "Every ledger row needs an amount greater than 0." |
| An amount with no ledger | "Every amount entered needs a ledger selected." |
| No currency | "Please select a currency." |
| No date | "Payment date is required." |
| Not from an advance, no receipt book | "Please select a receipt book." |
| Non-cash method with no bank | "Please select a bank." |
| Resit row for a student not yet registered | "The resit fee can only be collected from a registered student." |
| Resit row while the fee is loading | "Still fetching the resit fee — please wait a moment." |
| Resit row when the student owes nothing | "This student has no resit fee to pay. Remove the resit ledger row." |
| Resit row in a currency other than UGX | "The resit fee is in UGX — switch the currency to UGX." |
| Resit row amount | Filled in automatically and can't be edited |
| Grievance amount not a multiple of the unit fee | "Enter a multiple of {fee} (one unit is UGX {fee})." under that row |
| Penalty amount not a multiple of the unit fee | "Enter a multiple of {unit}." under that row |
| Tick "Advance Payment" | The deposit table appears; receipt book and bank are no longer needed |
| Pick a deposit | The currency changes to the deposit's currency; clicking it again unpicks it |
| Total more than the deposit's balance | "Total exceeds this deposit's remaining balance ({balance})." |
| Save with several rows | One payment is sent per row, one after another |
| All rows saved | The receipt card lists each row with its own receipt number, and the form is cleared |
| A row fails half way | Rows already saved are removed from the form; the rest stay for a retry |
| Server says the date is wrong | The message is shown under the date |
| Server rejects the grievance amount | The message is shown under that row |
| Any other error | "Couldn't Save Payment" with the server's message |

### Payment History pop-up

| Test | What should happen |
|---|---|
| Open it from the Semester Payment tab | Opens on "Semester Payments"; from the Other Payment tab, on "Other Payments" |
| No tuition payments | "No payment history for this application." |
| No other payments | "No other payments recorded for this application." |
| More than 10 tuition payments | Shown 10 per page |
| Total paid | Added up per currency; cancelled payments aren't counted |
| Click a row | Opens the payment's details |
| A payment funded from an advance deposit | Shows an "Advance" badge; Edit is disabled with "Linked to an advance deposit — adjust the deposit instead." |
| A cancelled payment | Shows the Cancelled badge; Edit is disabled; no Cancel action |
| User can't edit | No Edit action |
| Print / Reprint | Opens the receipt PDF in a new tab; if the tab is blocked, it downloads instead |
| Print fails | A message with the server's text, or "Could not load the receipt." |

## 3. The whole page (Page: `app/finance/payment-console/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | Title "Payment Collection Console" and the Student Search card; no student loaded |
| A student is loaded | "Payment History" and "Change Student" buttons appear in the header |
| Click "Change Student" | Jumps to the search box with it focused |
| Open with `?applicationGuid=…&name=…` (from Student Statement) | That student is loaded |
| Click "Next Student" on the receipt | The student, forms and receipt are cleared and the search box is focused |
| Click "← New Payment" on the receipt | Same student, blank form |
| Switch between Semester Payment and Other Payment | Each tab shows its own form and balance |
| Nothing owed this semester | "Current semester fully paid" or "Fully settled" |
| No tuition fees at all | "This application has no outstanding tuition ledgers — there is nothing to bill right now." |
| Change the payment date or currency | The balance is reloaded for that date and currency |
| Other Payment's balance fails to load | "Couldn't load the outstanding balance." |

## 4. Data loading (Custom hooks: `hooks/finance/usePaymentConsole.ts`)

*The code that fetches and saves payment data, tested without the page.*

| Test | What should happen |
|---|---|
| Searching (`useSearchStudentsInfinite`) | Loads page 1, then the next page while more results remain |
| Loading the profile, balance and history | Only once a student is picked |
| Loading the semester balance (`useCurrentSemesterPayable`) | The old figures stay on screen while a new date or currency loads |
| Checking the exchange rate (`useExchangeRateCheck`) | Only once all its details are known; never reused from earlier |
| Previewing the allocation (`usePayableLedgers`) | Never reused from earlier |
| Saving a tuition payment (`useCreatePayment`) | Refreshes this student's balance, history and the Registrar's Desk |
| Another cashier paid first | Refreshes the balance and the preview |
| Saving an other payment (`useCreatePaymentOther`) | Refreshes the student's balances, history, the Other Payments list and the Registrar's Desk |
| Saving an advance deposit (`useCreateAdvanceDeposit`) | Refreshes the Advanced Payments list |
| Ledger list for Other Payment (`useLedgerOthers`) | Loaded once and kept |

## 5. Server requests (API calls: `lib/api/finance/paymentConsole.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Searching (`searchStudents`) | GET `/api/v1/admissions/application-filling/payment-console/search` with searchTerm, pageNumber and pageSize |
| Searching for Terminate Student | The same search under `/api/v1/students/termination` |
| Loading the semester balance (`getCurrentSemesterPayable`) | GET `/api/v1/finance/payment-console/current-semester-payable/{guid}` with studentGuid, payDate and currencyGuid when known |
| The balance comes back as a plain list | Treated as the ledger list, with every total at 0 |
| The balance says "not found" (404) | Treated as nothing owed, not an error |
| Loading all fees owed (`getAllOutstandingLedgers`) | GET `…/payment-console/outstanding-all/{guid}`; a 404 gives an empty list |
| Loading the history (`getPaymentHistory`) | GET `…/payment-console/payment-history/{guid}` |
| Checking the exchange rate (`getExchangeRateCheck`) | GET `…/payment-console/exchange-rate-check` with application, currency and date |
| Previewing the allocation (`getPayableLedgers`) | GET `…/payment-console/payable-ledgers` with application, amount, currency and date |
| Saving a tuition payment (`createPayment`) | POST `/api/v1/finance/payment-console/payments` |
| Saving an other payment (`createPaymentOther`) | POST `/api/v1/finance/other-payment` |
| Saving an advance deposit (`createAdvanceDeposit`) | POST `/api/v1/finance/advance-payment` |
| Loading the ledger list (`getLedgerOthers`) | GET `…/payment-console/ledger-others` |
| Other payment receipt (`getPaymentOtherReceiptPdf`) | GET `/api/v1/finance/other-payment/{guid}/receipt` as a file |
| The server returns an error | The error's message is passed back to the page |
