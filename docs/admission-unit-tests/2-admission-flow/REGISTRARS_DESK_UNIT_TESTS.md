# Registrar's Desk: Unit Test Cases

**Page:** Admission → Admission Flow → Registrar's Desk

The Registrar's Desk covers stages 4 and 5 of admission: checking the registration payment and
registering the student. It lists the provisionally admitted applicants for the current admission
intake. Registering one creates the student record, issues the admission letter and shows the new
student number.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Show an empty value | Shown as **—** |
| Show a fee amount | Shown with thousands separators |
| Work out the letter type from the registration type (`admissionLetterEntryType`) | Each registration type gives its matching letter type |
| Name a downloaded letter | e.g. `ProvisionalLetter_{guid}.pdf` |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Complete Registration pop-up (`CompleteRegistrationModal`)

| Test | What should happen |
|---|---|
| Open "Register" | The applicant's photo, details and fees (Registration Fee, Admission Fee) are shown |
| Review summary | Shows "Reg. fee confirmed" or "Reg. fee not confirmed", "Provisional letter issued" or "Letter not issued", and "Documents verified" or "Documents pending" |
| The details can't be loaded | "Couldn't Load Registration Detail" pop-up with the server's message, or "Failed to load registration details." |
| Register with no registration type | "Please select a Registration Type" |
| Refugee applicant with no Refugee ID | "Please enter the Refugee ID" |
| Fix a field | Its message disappears |
| Register correctly | The pop-up closes and the Onboard pop-up opens |
| The server rejects it | "Couldn't Register Student" with the server's message |
| Registering is in progress | Button reads "Registering…" and can't be clicked again |
| Click Cancel or ✕ | The pop-up closes and nothing is saved |
| Click outside the pop-up | The pop-up stays open |

### Letters (`RegistrarLetters`)

| Test | What should happen |
|---|---|
| Letters shown | Provisional Letter always; Admission Letter once documents are verified |
| Click "Print / Preview" | The letter PDF opens ("Loading…" while it loads) |
| The letter can't be loaded | "Couldn't Load {letter}" pop-up |
| Click Email on a letter not yet sent | "{letter} Queued" pop-up: "{letter} mail has been queued. It is usually delivered within a few moments." |
| Click Email on a letter already sent | "Send {letter} Again?" asks first, showing when it was last queued |
| Confirm "Send Again" | The letter is sent again |
| Sending fails | "Couldn't Send {letter}" pop-up |
| User has no print permission | The print button is hidden |

### Registration success pop-up (`OnboardModal`)

| Test | What should happen |
|---|---|
| After registering | Shows the new Student Number and "Admission Letter Issued" |
| Activation email sent | "Activation Link Emailed" |
| No activation email sent | "No Activation Email Sent" |
| Acceptance Letter, ID Card and Biometrics | Not shown |

## 3. The whole page (Page: `app/admission/registration/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | Title "Registrar's Desk — Stage 4–5", three count cards and the "Provisionally Admitted — Awaiting Final Registration" table are shown |
| The count cards | Ready to Register (reg. fee paid), Awaiting Reg. Payment (fee outstanding), Registered This Intake |
| Current intake badge | Shows "Intake: {code} — {description}" |
| No current admission intake | "No current admission intake is configured, so there's nothing to register. Set one in Academic › Intake Master." |
| The list loads | Each row shows App. Ref, Student Name, Programme and Reg. Fee (Paid / Not Paid) |
| Reg. fee not paid | Register is still offered (the fee is information only) |
| Search by App. Ref or student | Only matching rows are listed, shortly after the user stops typing; picking a suggestion opens that registration |
| Programme column | "{code} — {name}"; just the one it has if the other is missing; "—" if both are |
| Use the Programme or Reg. Fee filter | Only matching rows are listed |
| Nobody to register | "No one waiting to register" — "Applicants approved at vetting for this intake will show here." |
| User has register permission | Register and the clickable name are shown |
| User has no register permission | Register is hidden and the name is plain text |
| A student is registered | The list and counts refresh |

## 4. Data loading (Custom hooks: `hooks/admission/useRegistrarDesk.ts`)

*The code that fetches and saves registrar data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading the list (`useRegistrarDeskApplications`) | Asks the server for the right page and filters |
| Loading the counts (`useRegistrarDeskCounts`) | Asks the server once and keeps the result |
| Loading one registration (`useRegistrationDetail`) | Loads only once the pop-up is open |
| Loading registration types (`useRegistrationTypes`) | Asks the server once and keeps the result |
| Registering (`useRegisterStudent`) | Saves, then refreshes the list and counts |
| Sending a letter | Sends it, then refreshes that registration so the sent date updates |

## 5. Server requests (API calls: `lib/api/admission/registrarDesk.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the list (`getRegistrarDeskApplications`) | GET `/api/v1/admissions/registrar-desk/applications` with page and filters |
| Asking for the counts (`getRegistrarDeskCounts`) | GET `/api/v1/admissions/registrar-desk/applications/counts` |
| Asking for one registration (`getRegistrationDetail`) | GET `/api/v1/admissions/registrar-desk/applications/{guid}/registration-detail` |
| Registering (`registerStudent`) | POST to `/api/v1/admissions/registrar-desk/applications/{guid}/register` |
| Opening a letter | GET the matching `/admission-letter`, `/provisional-letter` or `/acceptance-letter` address, with the letter type, as a file |
| Sending a letter | POST to the matching `…/send` address with the letter type |
| The server sends back nothing | The page shows an empty list instead of crashing |
| The server returns an error | The error's message is passed back to the page |
