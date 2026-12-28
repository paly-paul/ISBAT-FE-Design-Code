# Enquiry Followup Master: Unit Test Cases

**Page:** Admission → Enquiry → Enquiry Followup Master

The Enquiry Followup Master shows the follow-up status and next contact date for every enquiry, across
all advisors. Staff can log a new follow-up, view an enquiry, or convert it into an application
payment.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Show the next follow-up date | Shown in the app's short date format |
| No next follow-up date | Shown as **—** |
| Filter rows by several statuses at once | Rows matching any picked status are kept |
| Work out today's date for the form | Always today's UTC date, the same date the server checks against |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Log Follow-up form (`NewFollowUpLogModal`)

| Test | What should happen |
|---|---|
| Open "Add Follow-up" | An empty form opens; Follow-up Date shows today and can't be changed |
| Search for the enquiry in "Add Follow-up" | "Type at least 3 characters to search", then "Loading results…", then matches as "{ref} — {name}" (first 100), once typing pauses |
| Nothing matches | "No matches" |
| The enquiry search fails | "Could not load enquiries" |
| Pick an enquiry and save | The follow-up is saved against that enquiry |
| Open "Log follow-up" from a row | The enquiry is filled in and locked ("Enquiry cannot be changed") |
| Click Save with nothing picked | "Please select a valid Enquiry", "Please select a Follow-up Status", "Please select a Follow-up Mode", "Please select an Enquiry Status", "Remarks are required" |
| Next follow-up date before today | "Next follow-up date can’t be before the follow-up date ({today})" |
| Remarks too long | "Remarks can be at most N characters" |
| Leave Interest Level empty | No error: it's optional |
| The user's advisor record can't be found | "Advisor identity could not be resolved from your account." |
| The form was left open past midnight | "The day changed while this form was open. Close it, reopen, and save again." |
| Fill everything correctly and click "Save Follow-up" | "Follow-up Logged!" pop-up, and the list refreshes |
| The server rejects the save | "Couldn't Log Follow-up" with the server's message |
| Saving is in progress | The button can't be clicked again |
| Click Cancel or ✕ | The form closes and nothing is saved |
| Click outside the form | The form stays open |

## 3. The whole page (Page: `app/admission/enquiry-followup-master/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | Title, the subtitle "Follow-up status & next contact date across all enquiries", the "Enquiries in Follow-up" card and the "Follow-up Register" table are shown |
| Search by name, ref, mobile or email | Only matching rows are listed |
| Use the Programme Interest filter | One programme can be picked; only its rows are listed |
| Use the Enquiry Status, Follow-up Status or Source filter | Several values can be picked; rows matching any of them are listed |
| Filters match nothing | The empty message with a "clear filters" option |
| The user can add follow-ups | "Add Follow-up" and "Log follow-up" are shown |
| The user can't add follow-ups | Both buttons are hidden |
| Click Convert | Goes to Application Payment with that enquiry picked |
| Click View | Opens the enquiry's details |

## 4. Data loading (Custom hooks: `hooks/admission/useEnquiryFollowUps.ts`)

*The code that fetches and saves follow-up data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of follow-ups (`useEnquiryFollowUps`) | Asks the server for the right page, search and programme |
| A multi-value filter is in use (`useAllEnquiryFollowUps`) | Loads every row once, so the page can filter them itself |
| No multi-value filter is in use | The full list isn't loaded |
| Logging a follow-up (`useCreateEnquiryFollowUp`) | Saves, then refreshes the follow-up lists |

## 5. Server requests (API calls: `lib/api/admission/enquiryFollowUp.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the list (`getEnquiryFollowUps` / `getAllEnquiryFollowUps`) | GET `/api/v1/admissions/enquiry-followup-master` with page, search and programme |
| Searching enquiries (`getEnquiryDropdown`) | GET `/api/v1/admissions/enquiries/dropdown?search=…`; an empty list if the server sends nothing |
| Logging a follow-up (`createEnquiryFollowUp`) | POST to `/api/v1/admissions/{scope}` for the page it came from |
| Mock mode is on | Returns a new fake follow-up and sends nothing |
| The server sends back nothing | The page shows an empty list instead of crashing |
| The server returns an error | The error's message is passed back to the page |
