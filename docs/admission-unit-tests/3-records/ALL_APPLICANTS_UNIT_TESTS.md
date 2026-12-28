# All Applicants: Unit Test Cases

**Page:** Admission → Records → All Applicants

All Applicants is the complete list of applications on file, whatever their stage, from "Yet to
Submit" through to "Registered". Staff can search and filter it, view an applicant's full record,
open a registered applicant's Student Profile, and export the list as CSV.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Show a status badge (`renderApplicantStatus`) | Yet to Submit → grey, Waiting → amber, Submitted → blue, Vetted → cyan, Rejected → red, Registered → green |
| No status | No badge is shown |
| Convert a row for the View pop-up (`toModalRow`) | The ref no, name, phone, email, programme, intake, date and status are carried over |
| Show the application date | Only the date part is shown (e.g. `2026-12-08`) |
| Show an empty value | Shown as **—** |
| Row numbers | Carry on across pages (page 2 starts at 11) |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### View Applicant pop-up (`ViewApplicantModal`)

| Test | What should happen |
|---|---|
| Open "View" | The applicant's full record is loaded, in three tabs: Personal Information, Application & Academic, Documents & Sponsor |
| Personal Information | Identity Details and Contact Information |
| Application & Academic | Academic Application and Verification |
| Documents & Sponsor | Uploaded Documents, Sponsor Details and References |
| An application still being filled in | The basic details from the list are shown instead |
| No status yet | Shown as "Pending" |
| Click a document | It opens in the preview |
| Click ✕ | The pop-up closes |
| Click outside the pop-up | The pop-up stays open |

## 3. The whole page (Page: `app/admission/applicants/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | Title "All Applicants", subtitle "Complete list of all applications on file", the search box, "Export CSV" and the table are shown |
| The list loads | Each row shows #, App. Ref, Applicant Name, Phone, Email, Programme, Intake, Status and Date |
| Search with just 1 letter | Nothing happens yet (needs at least 2) |
| Search by ref no., name, phone, email or reg no. | The list and the suggestions show matches; picking a suggestion opens View |
| Programme column | "{code} — {name}"; just the one it has if the other is missing; "—" if both are |
| Use the Programme, Intake or Status filter | One value can be picked; only matching applicants are listed and the page goes back to 1 |
| Filters match nothing | The empty message with a "clear filters" option; clicking it resets everything |
| Change page | The next 10 applicants are shown |
| Registered applicant, user can open Student Profile | "Student Profile" is offered and opens their profile |
| Not registered, or user can't open Student Profile | "Student Profile" is hidden |
| Click "Export CSV" | "Exporting…", the file downloads and "CSV exported successfully" is shown |
| Export fails | The server's message, or "Failed to export CSV. Please try again." |
| User has no export permission | The button stays visible; clicking it explains the permission is missing |

## 4. Data loading (Custom hooks: `hooks/admission/useApplicationFiling.ts`)

*The code that fetches applicant data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of applicants (`useApplicants`) | Asks the server for the right page, search, programme, intake and status |
| Moving to the next page | The previous page stays on screen until the new one arrives |
| Loading one applicant (`useApplicationAllDetail`) | Loads only once the View pop-up is open |
| Exporting (`useExportApplicationsCsv`) | Returns the file and its name |
| Programme and intake filter lists | Only loaded once that filter is opened or in use |

## 5. Server requests (API calls: `lib/api/admission/applicationFiling.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for applicants (`getApplicants`) | GET `/api/v1/admissions/application-filling/applicants` with page, page size, search and filters; empty ones are left out |
| Programme filter | Sent as the programme's name (`programName`) |
| Intake filter | Sent as the intake code (`intakeCode`) |
| Asking for one applicant (`getApplicationAllDetail`) | GET `/api/v1/admissions/all-applicants/{guid}/all-detail` |
| The server sends back nothing | The page shows an empty list instead of crashing |
| The server returns an error | The error's message is passed back to the page |
