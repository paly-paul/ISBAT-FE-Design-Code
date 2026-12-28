# Application Filing: Unit Test Cases

**Page:** Admission → Admission Flow → Application Filing

Application Filing is stage 2 of admission. Staff pick a paid applicant, then fill in three steps:
Personal Info (applicant, programme and passport/visa details), Qualifications (with proof documents)
and Documents (photo and final submission). Submitting sends the application to the Vetting Desk.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Get initials from a name (`initials`) | "Masereka Elijah" → **ME** |
| Build an applicant's display name (`applicantName`) | First and last name joined; empty parts are skipped |
| Turn search text into a search term (`applicantSearchTerm`) | Spaces are trimmed; a ref no. is kept as it is |
| Shrink a large photo (`compressPhotoFile`) | Photos under 300 KB are left alone; larger ones are resized to at most 1200 px |
| Check a photo's file type | JPG, PNG and BMP pass; anything else fails |
| Start a new qualification row (`emptyQualRow`) | Every field is empty and the row isn't saved yet |
| Build a Filing entry from a new payment (`filingResultFromNewPayment`) | The payment's details are carried over so Filing opens on that applicant |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Personal Info step

| Test | What should happen |
|---|---|
| Save with no applicant picked | "Select an application above first" |
| Name left empty | "First Name is required", "Last Name is required" |
| Name has numbers | "First Name can’t contain numbers", "Last Name can’t contain numbers" |
| International student without passport or visa details | "Passport Number is required", "Passport Copy is required", "Visa Start Date is required", "Visa Expiry is required", "Visa Copy is required" |
| Passport or visa copy already saved | No error for that copy |
| Visa expiry before visa start | "Visa expiry can’t be before the visa start date" |
| Refugee status picked with no Refugee ID | "Refugee ID is required when refugee status is selected." |
| Campus and Programme | Shown but locked (they come from the payment) |
| Save correctly | "Application details saved", and the Qualifications step opens |
| The server rejects the save | The server's message, or "Failed to save application details" |
| No earlier completed application to copy from | "No prior completed application record found to pull extra details from" |

### Qualifications step

| Test | What should happen |
|---|---|
| Save a row with nothing filled in | "Institution is required", "University / Awarding Board is required", "Year is required", "Grade is required", "Duration is required", "Proof Document is required" |
| Institution is only numbers | "Institution name must contain letters and cannot be only numbers." |
| University is only numbers | "University / board name must contain letters and cannot be only numbers." |
| Duration outside 1–10 | "Duration must be between 1 and 10 years." |
| Save a row correctly | "Qualification saved"; the row becomes read-only |
| Save All with several unsaved rows | "N qualifications saved successfully", then the Documents step opens |
| A row fails to save | "Failed to save one or more qualifications" (or the server's message) |
| Remove a saved row | "Delete {institution}?" pop-up; Cancel keeps the row, Delete removes it with "Qualification removed" |
| Removing fails | "Failed to delete qualification" (or the server's message); the pop-up stays open |

### Documents step

| Test | What should happen |
|---|---|
| Pick a photo that isn't JPG, PNG or BMP | "Only JPG, PNG, or BMP images are accepted." |
| Pick or drop a valid photo | "Uploading photo…", then "Photo saved" |
| Uploaded documents | National ID, Passport Copy and Visa Copy are listed; missing ones offer "Add in Personal Info" |
| Click a document | It opens in the preview pop-up (`DocumentPreviewModal`) |
| Submit with personal details not saved | "Please save Personal & Programme Details first." |
| Submit with no saved qualification | "Please add and save at least one qualification before submitting." |
| Submit with no photo | "Applicant profile photo is required. Please upload the photo before submitting." |
| Submit while the photo is still uploading | Waits for the upload, then submits |
| User can't submit | The button explains "You don’t have permission to submit applications for vetting." |
| Submit succeeds | "Application Submitted!" pop-up |
| The pop-up, user has Vetting Desk access | Its button goes to the Vetting Desk |
| The pop-up, user has no Vetting Desk access | "File another application" resets the page |
| Submit fails | "Couldn't Submit Application" pop-up with the server's message, or "Failed to submit application" |

## 3. The whole page (Page: `app/admission/filing/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The applicant search and the three steps (Personal Info, Qualifications, Documents) are shown |
| Search for an applicant | "Type a name, ref no, phone or email to search.", then "Searching…", then matching applicants |
| Pick an applicant | Their saved details, qualifications and photo are loaded |
| Arrive from "Proceed to Filing" | The page opens on the applicant who just paid |
| A finished step | Shows a tick in the step bar |
| Leave the page with an applicant picked | "Discard changes?" pop-up. "Keep editing" stays and loses nothing; "Discard & leave" leaves |
| Leave the page before picking an applicant | Leaves straight away |
| After a successful submit | No unsaved-changes warning |

## 4. Data loading (Custom hooks: `hooks/admission/useApplicationFiling.ts`)

*The code that fetches and saves filing data, tested without the page.*

| Test | What should happen |
|---|---|
| Searching applicants (`useSearchApplicationsForFilingInfinite`) | Only runs once the user has typed; loads more as they scroll |
| Loading an application from a payment (`useApplicationByPaymentGuid`) | Loads only once an applicant is picked |
| Loading the photo (`useApplicationPhoto`) | Loads only when there's an application |
| Saving details, qualifications or photo | Saves, then refreshes that application |
| Removing a qualification (`useDeleteQualification`) | Deletes it, then refreshes the application |
| Submitting (`useSubmitApplication`) | Submits, then refreshes the filing and vetting lists |

## 5. Server requests (API calls: `lib/api/admission/applicationFiling.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Searching applicants (`searchApplicationsForFiling`) | GET `/api/v1/admissions/application-filling/payment-search` with search term, page and page size |
| Loading by payment (`getApplicationByPaymentGuid`) | GET `/api/v1/admissions/application-filling/by-payment/{guid}` |
| Phone number saved | Sent with its country code, e.g. "+256 772000111" |
| Saving details (`saveGeneral`) | POST to `/api/v1/admissions/application-filling/general` as form data, with any files |
| Saving a qualification (`saveQualification`) | POST to `/api/v1/admissions/application-filling/qualifications` as form data, with the proof file |
| Removing a qualification (`deleteQualification`) | DELETE `/api/v1/admissions/application-filling/qualifications/{id}` |
| Loading countries (`getFilingCountries`) | GET `/api/v1/admissions/application-filling/countries`, with the search if typed |
| The server sends back nothing | An empty list is used instead of crashing |
| The server returns an error | The error's message is passed back to the page |
