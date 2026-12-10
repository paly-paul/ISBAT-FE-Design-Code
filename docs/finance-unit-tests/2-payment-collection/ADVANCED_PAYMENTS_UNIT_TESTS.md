# Advanced Payments: Unit Test Cases

**Page:** Finance → Payment Collection → Advanced Payments

Advanced Payments lists every advance deposit: money a student paid ahead of any specific fee,
held as credit and later used against fees. Staff can record a new deposit, edit one, or cancel one.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Deposit status | Nothing left → "Fully Drawn"; all of it left → "Available"; some left → "Partially Drawn" |
| Format an amount | Thousands separators, at most 2 decimals |
| Default currency (`getDefaultFinanceCurrencyGuid`) | The one marked default; if none, UGX; if no UGX, the first; an empty list gives none |

## 2. The forms and pop-ups (Components)

*The Cancelled badge and the Cancel Payment pop-up are already covered in the Payment History doc (docs/analytics-unit-tests/2-finance).*

### New Advance Deposit pop-up (`NewAdvanceDepositModal`)

| Test | What should happen |
|---|---|
| Open it | Only the student search shows; Save Deposit is disabled until a student is picked |
| Type 2 or more characters | After a short pause the matching applications show: name, then "{ref no} · {phone} · {email}" |
| No results | "No matching applications found." |
| Search fails | The error message |
| Pick a student | "Selected: {name}" and the deposit form appears |
| Type in the search again | The picked student is cleared |
| Currency | Set to the default currency once the list loads |
| Payment Method | Starts on Cash |
| Receipt book list | Only the books that match the method: Cash books for Cash, Bank books for the others |
| Change the method | The receipt book is cleared |
| Method other than Cash | A Bank Name field appears |
| Deposit date | Today by default; can't be after today |
| Save with an amount of 0 or nothing | "Amount must be greater than 0." |
| No currency | "Please select a currency." |
| No receipt book | "Please select a receipt book." |
| Non-cash method with no bank | "Please select a bank." |
| Save | Sends the application, student, amount, currency, receipt book, date, method, bank (empty for Cash) and remarks (blank as empty) |
| Save succeeds | "Deposit Saved!" with "Receipt {receipt} (code {code}). Balance available to draw down: {currency} {balance}." |
| Server says the date is wrong (e.g. "Cash payments must be dated today.") | The message shows under Deposit Date |
| Any other server error | "Couldn't Save Deposit" pop-up with the server's message |
| Close and reopen | The form is blank again |
| No `create` permission | Save Deposit is disabled |

### Edit Deposit pop-up (`EditAdvanceDepositModal`)

| Test | What should happen |
|---|---|
| Open on a deposit | Title "Edit Deposit — {code}"; the student; amount, date, bank and remarks filled in |
| Amount label | "Amount ({currency})" when the currency is known |
| Some of the deposit already used | The amount is locked: "Funds have already been drawn from this deposit, so its amount can't change. The date, bank and remarks still can." |
| Save a locked deposit | Sends the original amount |
| Amount empty or 0 | "Amount must be greater than 0." |
| Date cleared | "Please select a payment date." |
| Save | Sends amount, date, bank (blank as empty) and remarks (blank as empty) |
| Save succeeds | "Deposit Updated!" with "Advance deposit {code} has been updated." |
| Server says the date is wrong | The message shows under Payment Date |
| Any other server error | "Couldn't Update Deposit" pop-up with the server's message |
| Click Cancel or ✕ | The pop-up closes |

## 3. The whole page (Page: `app/finance/advanced-payments/page.tsx`)

*The page with its data loading and pop-ups replaced by stand-ins.*

| Test | What should happen |
|---|---|
| While loading | The loading row |
| No deposits | The empty message |
| Each deposit | Student name and number, deposit code, date, amount, currency, method, remaining and receipt |
| Student name | Looked up from the student's profile; "—" until it loads |
| No access to student details | One warning above the table instead of a column of "—" |
| Remaining when fully drawn | "—" |
| Method | Its name; an unknown one shows "Type {n}" |
| Type 1 character in the search | The table isn't narrowed |
| Type 2 or more | Only matching rows on this page (name, student no, deposit code, receipt) |
| No rows match | The empty message with a "Clear filters" button that clears the search and currency |
| Filter by currency | Asks the server for that currency and goes back to page 1 |
| Clear the currency filter | All currencies again, back to page 1 |
| More than 10 deposits | Split into pages of 10 |
| No `create` permission | No New Deposit button |
| Click New Deposit | The New Advance Deposit pop-up opens |
| Click Edit on a deposit | The Edit Deposit pop-up opens with that deposit's details |
| No Advanced Payments `cancel` permission | No Cancel action |
| Click Cancel on a deposit | Cancel pop-up for "Advance deposit {code} · {receipt} · {amount} {currency} · {name}"; confirming cancels it as category 5 |
| A cancelled deposit | The Cancelled badge, and no Actions menu |

## 4. Data loading (Custom hooks: `hooks/finance/usePayments.ts`, `hooks/finance/useAdvancePayment.ts`, `hooks/finance/usePaymentConsole.ts`)

*What each data hook loads, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| The deposit list (`usePaymentAdvances`) | Loads the page asked for, with the currency filter when there is one |
| New deposit (`useCreateAdvanceDeposit`) | Refreshes the deposit list (already covered in the Payment History doc) |
| Edit a deposit (`useUpdateAdvanceDeposit`) | Refreshes the deposit list, the student's deposits and their deposit balance |

## 5. Server requests (API calls: `lib/api/finance/payments.ts`, `lib/api/finance/advancePayment.ts`, `lib/api/finance/paymentConsole.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Load the list (`getPaymentAdvances`) | GET `/api/v1/finance/advance-payment` with page and pageSize |
| Student or currency filter | Added as `studentGuid` / `currencyGuid` only when set |
| The server returns nothing | An empty page |
| New deposit (`createAdvanceDeposit`) | POST `/api/v1/finance/advance-payment` with the details |
| Edit a deposit (`updateAdvanceDeposit`) | PUT `/api/v1/finance/advance-payment/{guid}` with amount, date, bank and remarks |
| Is it a date error (`isPayDateError`) | Already covered in the Payment History doc |
| The server returns an error | The error's message is passed back to the page |
