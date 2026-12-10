# NCHE & Guild Payment: Unit Test Cases

**Page:** Student → Operations → NCHE & Guild Payment

Staff look up a student, see which semesters' NCHE or Guild fee is paid or due, and record a
payment. Two tabs, NCHE and Guild, share the same student. Each tab has its own payment history,
where a payment can be viewed, edited or cancelled.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and check values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Keep digits only (`digitsOnly`) | `"12a-34 5"` → **12345**; an empty box stays empty |
| Check the reference (`validateReference`), NCHE PNR with letters | "PNR number must contain digits only." |
| PNR with digits only, or left empty | Accepted |
| Editing a payment whose saved PNR already has letters | The unchanged old PNR is accepted; a changed one must be digits only |
| Guild bank deposit slip number with letters | Accepted (only NCHE is digits-only) |
| Required and 20-character rules | *Switched off for now* (`REFERENCE_REQUIRED` is false): an empty or long reference is accepted |
| Which field a server error belongs to (`regulatoryErrorField`) | Mentions PNR, bank deposit or slip number → reference; currency or Uganda Shilling → currency; multiple, exceed, outstanding, balance or amount → amount; pay date → date; anything else → none |
| A reference error that also says "exceed" | Goes to the reference, not the amount ("must not exceed 20 characters") |
| Format a total paid (`formatTotalAmount`) | Thousands separators, at most 2 decimals |
| Colour of a semester's status | Paid green, Due red, anything else grey |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

The Cancelled badge and the Cancel Payment pop-up are already covered in the Payment History doc (docs/analytics-unit-tests/2-finance).

### View payment pop-up (`ViewRegulatoryPaymentModal`)

| Test | What should happen |
|---|---|
| Open on an NCHE payment | Title "NCHE Payment"; Amount, Payment Date, PNR Number and Remarks |
| Open on a Guild payment | Title "Guild Payment"; Amount, Payment Date, Bank Deposit Slip Number and Receipt |
| A field with no value | Shows "—" |
| Click Close or ✕ | The pop-up closes |

### Edit payment pop-up (`EditRegulatoryPaymentModal`)

| Test | What should happen |
|---|---|
| Open on a payment | Title "Edit NCHE Payment" (or Guild); amount, date, reference and remarks filled in from the payment |
| Guild tab | No Remarks box; the reference box is "Bank Deposit Slip Number" |
| Amount empty, 0 or negative | "Amount must be greater than 0." |
| Date cleared | "Please select a payment date." |
| Type letters into an NCHE PNR | They are dropped as they're typed |
| Reference left blank | Sent as empty (it's optional for now) |
| Save succeeds | "NCHE Payment Updated!" with "Remaining balance: {amount}." |
| Server says the reference is wrong | The message shows under the reference box |
| Server says "… could not be verified. Please try again." | Shown inside the pop-up with a "Try again" button that saves again |
| Any other server error | "Couldn't Update NCHE Payment" pop-up with the server's message, or "Failed to update NCHE payment. Please try again." |
| No application picked | The pop-up doesn't open |

### Payment recorded pop-up (`PaymentSuccessModal`)

| Test | What should happen |
|---|---|
| Open with a title and rows | The title, then each label and value in order |
| Click OK or ✕ | The pop-up closes |

## 3. The whole page (Page: `app/finance/nche-guild-payment/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they search, switch tabs and save.*

### Finding a student

| Test | What should happen |
|---|---|
| Click into the search box | The results list opens |
| Type 1 character | "Type at least 2 characters to search." |
| NCHE tab: results | Each shows the name, then "Reg. No {no} · {programme} · {semester}" |
| NCHE result with no application | Greyed out and can't be picked ("No active application on file — cannot be selected here.") |
| Guild tab: results | Each shows the name, then "{ref no} · {phone} · {email}" |
| While searching | "Searching…" |
| No results | "No applications found." |
| Search fails | The error message; "You don't have access to search students…" when access is refused |
| Scroll to the bottom of the results | The next page of results loads, with "Loading more…" |
| Click outside the search box | The results list closes |
| Pick a student | The profile loads and the payment form is cleared |
| Profile won't load | The error message under the search box |
| Click "New Search" | The student is cleared, the form is reset, and "Form cleared." shows |

### The student card

| Test | What should happen |
|---|---|
| Student loaded | Name, programme, application number, intake and registration status |
| Student and registration numbers are the same | Shown once, as "Student / Reg. no." |
| They differ | Shown as two separate facts |
| Some semesters due | "{NCHE} semesters due" with the count and the first due semester's name |
| Paid figure | The percentage paid and "{paid} of {total} semesters" |
| Every semester paid | "Fully settled" |

### Tabs

| Test | What should happen |
|---|---|
| Open the page | The NCHE tab is active |
| Switch to Guild | The same student stays; the payment form is reset; Guild's status and history load |
| Click the tab that's already active | Nothing changes |

### Outstanding balance

| Test | What should happen |
|---|---|
| While loading | "Checking outstanding balance…" |
| No semester schedule | "No NCHE schedule" card and no payment form |
| Every semester paid | "Fully settled" card and no payment form |
| Some semesters not paid | One row per semester with its fee and status ("Not Yet Due" when blank) |
| Summary | "Semesters paid {n} of {total}", "Semesters due" and "Amount due" (the due semesters' fees added up) |
| Older data with no fee amounts | The fee shows "—" and there's no "Amount due" line |
| The status can't be loaded | "Couldn't load the outstanding balance." and the payment form still shows |

### Recording a payment

| Test | What should happen |
|---|---|
| Currency | Read-only, set to the default currency; "Loading…" while it loads, "Not available" if there is none |
| No default currency | "No default currency is available. Ask an administrator to check Currency Master." |
| Amount empty | "Amount is required." |
| Amount 0 | "Amount must be greater than 0." |
| Type e, E, + or − in the amount | Nothing is typed |
| Date cleared | "Payment date is required." |
| The "Amount to collect" summary | Updates with the amount, date and reference as they're typed ("No PNR number yet" when blank) |
| NCHE form | PNR Number (digits only, at most 20) and optional Remarks |
| Guild form | Bank Deposit Slip Number (at most 20); no Remarks |
| Save an NCHE payment | Sends the application, student, amount, currency, date, PNR and remarks (blank remarks as empty) |
| Save a Guild payment | Sends the bank deposit slip number instead of PNR and remarks |
| Save succeeds | "NCHE Payment Recorded" with the amount and remaining balance; the form is reset |
| Server says the amount is wrong (not a multiple of the rate, more than owed) | The message shows under Amount |
| Server says the reference or currency is wrong | The message shows under that field |
| Any other server error | "Couldn't Record NCHE Payment" pop-up with the server's message |
| While saving | The button reads "Saving…" and can't be clicked |
| Click Cancel | The form goes back to blank with today's date |
| No `add` permission | No Save Payment button |

### Payment history pop-up

| Test | What should happen |
|---|---|
| Open it | From the header or the Record Payment card |
| While loading | "Loading payment history…" |
| No payments | "No NCHE payments recorded yet." |
| NCHE columns | Payment Date, PNR Number, Amount, Remarks |
| Guild columns | Payment Date, Bank Deposit Slip Number, Amount |
| More than 10 payments | Split into pages of 10 |
| Total paid | One row per currency, "· all pages" added when there is more than one page |
| A cancelled payment | Shows the Cancelled badge; Edit is disabled and Cancel isn't offered |
| No `edit` permission | No Edit action |
| No NCHE & Guild `cancel` permission | No Cancel action |
| Click Cancel on a payment | Cancel pop-up for "NCHE payment of {amount} dated {date}"; confirming cancels it as category 3 (Guild: 4) |

## 4. Data loading (Custom hooks: `hooks/finance/useNcheGuildPayment.ts`)

*What each data hook loads, when it is allowed to run, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| Payment history (`useRegulatoryPaymentHistory`) | Runs only once there is a student |
| Semester status (`useRegulatorySemesterStatus`) | Runs only once there is an application |
| NCHE search (`useNcheStudentSearchInfinite`) | Asks for the next page only while fewer results have loaded than the total |
| Recording a payment (`useCreateRegulatoryPayment`) | Refreshes this student's balance and payment history in Payment Console, plus this tab's history and semester status |
| Editing a payment (`useUpdateRegulatoryPayment`) | Refreshes the same lists |
| NCHE and Guild data | Kept apart, so switching tabs never shows the other tab's data |

## 5. Server requests (API calls: `lib/api/finance/ncheGuildPayment.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Record a payment (`createRegulatoryPayment`) | POST `/api/v1/finance/nche/payment-nche` (Guild: `/guild/payment-guild`) |
| Edit a payment (`updateRegulatoryPayment`) | PUT `…/nche/payment-nche/{guid}` (Guild: `…/guild/payment-guild/{guid}`) |
| The server's payment id | `paymentNcheGuid` or `paymentGuildGuid` is passed back as `paymentGuid` |
| Payment history (`getRegulatoryPaymentHistory`) | GET `…/nche/payment-history/{studentGuid}`; each row's id is passed back as `paymentGuid` |
| History comes back empty | An empty list and no totals |
| Semester status (`getRegulatorySemesterStatus`) | GET `…/nche/semester-status/{applicationGuid}`, with `?studentGuid=` when there is one |
| Semester status fails | Passed back as "nothing" rather than an error |
| NCHE search (`searchNcheStudents`) | GET `/api/v1/students/nche-search` with page and pageSize; searchTerm only when typed |
| NCHE search comes back empty | An empty list |
| The server returns an error | The error's message is passed back to the page |
