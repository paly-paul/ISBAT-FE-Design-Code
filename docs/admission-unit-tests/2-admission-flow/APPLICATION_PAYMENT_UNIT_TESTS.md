# Application Payment: Unit Test Cases

**Page:** Admission → Admission Flow → Application Payment

Application Payment is stage 1 of admission. Staff collect the application fee (or record an
exemption), either for a new applicant or one picked from an existing enquiry. Saving records the
payment, generates a receipt, and lets staff go straight on to Application Filing.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Format the payment date for the server (`formatPaymentDate`) | `2026-12-08` is sent as **08/Dec/2026** |
| Format an exchange rate (`formatRate`) | Shown with 2 decimal places and thousands separators |
| Work out the earliest payment date | Today minus 3 months |
| Find a label for a picked value (`labelFor`) | Returns the option's label; an unknown value returns empty |
| Match an enquiry's country (`findMatchingCountry`) | Finds the country in the list by the enquiry's country |
| Can this payment's receipt be printed (`hasPrintableReceipt`) | Yes when there's a receipt number and no exemption; no when exempted or the receipt number is 0 or missing |
| Work out how much of the form is filled | Shown as a percentage, e.g. "60% filled"; "Ready to submit" at 100% |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Payment form (on the page)

| Test | What should happen |
|---|---|
| Click Submit with nothing filled in | "Intake is required", "First Name is required", "Last Name is required", "Phone is required", "Country is required", "Campus is required", "Programme is required", "Fee Structure is required", "Semester is required", "Batch Time is required", "Batch is required", "Payment Method is required", "Receipt Book is required", "Application Fee Amount is required", "Currency is required", "Payment Date is required" |
| Payment Method is Bank, with no bank picked | "Bank Name is required" |
| An exemption type is picked | Payment Method, Receipt Book, Amount and Currency are disabled and no longer required; the amount area reads "Fee waived — exemption applied." |
| First and last name too long together | "First and last name together must be 50 characters or fewer (now N)" |
| Phone has letters or symbols | "Phone must contain digits only" |
| Phone starts with 0 | "Phone must not start with 0. Drop the leading 0; the country code is picked separately" |
| Email typed wrongly | "Enter a valid email" |
| Email left empty | No error: email is optional |
| Amount is 0 | "Application Fee Amount must be greater than 0" |
| Payment date in the future or older than 3 months | "Payment date must be within the last 3 months and not in the future." |
| Pick a different campus | Programme, Semester, Batch and Fee Structure are cleared |
| Pick a different programme | Semester, Batch and Fee Structure are cleared |
| Pick a different semester or batch time | Batch is cleared |
| No intake is open for admission | The Intake box reads "No intake open for admission" |
| Pick an enquiry | Name, phone, email, country, campus and programme are filled in from it |
| Clear the enquiry | Those fields are emptied again |
| Several fields wrong | The page scrolls to the first one |

### Exchange rate check

| Test | What should happen |
|---|---|
| Foreign currency picked, rate being checked | "Checking the {code} rate for {date}…" |
| A rate exists for the payment date | "Rate on {date}: 1 {code} = {rate} UGX", with the converted amount |
| No rate for the payment date | "No exchange rate for this currency on this date." and Submit is disabled |
| The rate can't be loaded | "Couldn't load the exchange rate. The server will still check it on save." and Submit stays enabled |
| Today's USD or KSH rate is missing | The rate bar shows "Set USD rate" / "Set KSH rate" |
| Click "Set Exchange Rate" when both rates are set | A note says the rates are already set; no pop-up opens |
| Click "Set Exchange Rate" with a rate missing | The rate pop-up (`TodayExchangeRateModal`) opens on the missing currency |

### Import from Enquiry pop-up (`ImportSourceModal`)

| Test | What should happen |
|---|---|
| Open "Import from Enquiry" | The list of enquiries is shown, with "No record selected" |
| Search by name, phone, email, ref or programme | Only matching rows are listed |
| Pick a row | "Selected: {name} — {programme}" |
| Import | "Enquiry Imported!" pop-up: "{name} ({programme}) has been imported to Application Payment." |

### Save result pop-ups

| Test | What should happen |
|---|---|
| Save succeeds | "Payment Saved!" pop-up: "{ref} has been recorded and a receipt generated below." |
| Save succeeds with an email | The pop-up adds "A confirmation is being sent to {email} — it can take up to about two minutes." |
| The intake isn't the current one | The server's message is shown under Intake |
| The enquiry is from a previous intake | Shown under Enquiry, with "Clear the enquiry and enter the payment manually, or create a new enquiry in the current intake." |
| The enquiry was already converted | Shown under Enquiry, with "Pick another enquiry, or clear it and enter the payment manually." |
| The currency isn't found | The server's message is shown under Currency |
| Any other server error (e.g. duplicate applicant) | "Couldn't Save Payment" pop-up with the server's message, or "Failed to save payment. Please try again." |

## 3. The whole page (Page: `app/admission/payment/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | Title "Stage 1 · Application Payment" and the rate bar are shown |
| Open with `?enquiryGuid=` (from Convert) | The enquiry is picked and the form is filled from it |
| Save succeeds | The receipt panel appears and the form is cleared for the next applicant |
| The receipt panel | Shows ref no, receipt no, name, programme, campus, intake, amount, rate, method and date |
| User has print permission and the receipt is printable | "Print Receipt" opens the receipt PDF |
| The receipt service is down | A message with a Retry button: "… The receipt service may be temporarily unavailable." |
| User can file applications | "Proceed to Filing" opens Application Filing on this applicant |
| User can't file applications | "Proceed to Filing" is hidden |
| Leave the page with unsaved changes | "Discard changes?" pop-up. "Keep editing" stays and loses nothing; "Discard & leave" leaves |
| Leave the page with nothing entered | Leaves straight away |
| Click Clear | The form, receipt and messages are reset, and Country goes back to Uganda even if it was emptied |
| Saving is in progress | Submit can't be clicked again |

## 4. Data loading (Custom hooks: `hooks/admission/useApplicationPayments.ts`)

*The code that fetches and saves payment data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading exemption types and payment types | Asks the server once and keeps the result |
| Loading enquiries to pick from (`useUnconvertedEnquiriesInfinite`) | Only loads once an intake is picked and the picker is open; loads more as the user scrolls |
| Loading the picked enquiry (`usePaymentEnquiry`) | Loads only once an enquiry is picked |
| Saving a payment (`useCreateApplicationPayment`) | Sends the payment, then refreshes the payment lists |

## 5. Server requests (API calls: `lib/api/admission/applicationPayment.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Saving a payment (`createApplicationPayment`) | POST to `/api/v1/admissions/application-payments` as form data, with the receipt file if one is picked |
| Exempted payment | Payment type, amount and currency are sent as empty |
| Phone with spaces | Only the digits are sent |
| Loading enquiries (`getUnconvertedEnquiries`) | GET `/api/v1/admissions/application-payments/unconverted-enquiries` with intake, page and search |
| Loading one enquiry (`getPaymentEnquiry`) | GET `/api/v1/admissions/application-payments/enquiries/{guid}` |
| Loading batches, fees, exemption types, payment types, banks | GET the matching `/application-payments/dropdowns/…` address |
| A dropdown comes back wrapped in an object | The list inside it is used; nothing at all gives an empty list |
| Opening a receipt (`getApplicationPaymentReceiptPdf`) | GET `/api/v1/admissions/application-payments/{guid}/receipt` as a file |
| The server returns an error | The error's message is passed back to the page |
