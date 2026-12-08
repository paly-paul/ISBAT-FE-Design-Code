# Enquiry Followup: Unit Test Cases

**Page:** Admission → Enquiry → Enquiry Followup

The Enquiry Followup page shows the follow-ups allocated to the signed-in advisor. The advisor can log
a follow-up against an enquiry, view it, or convert it into an application payment.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Show the next follow-up date | Shown in the app's short date format |
| No next follow-up date | Shown as **—** |
| Work out today's date for the form | Always today's UTC date, the same date the server checks against |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Log Follow-up form (`NewFollowUpLogModal`)

The same form as on the Enquiry Followup Master; it saves through this page's own address.

| Test | What should happen |
|---|---|
| Open "Log" from a row | The enquiry is filled in and locked ("Enquiry cannot be changed"); Follow-up Date shows today |
| Click Save with nothing picked | "Please select a Follow-up Status", "Please select a Follow-up Mode", "Please select an Enquiry Status", "Remarks are required" |
| Next follow-up date before today | "Next follow-up date can’t be before the follow-up date ({today})" |
| Remarks too long | "Remarks can be at most N characters" |
| The user's advisor record can't be found | "Advisor identity could not be resolved from your account." |
| The form was left open past midnight | "The day changed while this form was open. Close it, reopen, and save again." |
| Save correctly | "Follow-up Logged!" pop-up, and the list refreshes |
| The server rejects the save | "Couldn't Log Follow-up" with the server's message |
| Click Cancel or ✕ | The form closes and nothing is saved |
| Click outside the form | The form stays open |

## 3. The whole page (Page: `app/admission/enquiry-followup/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The subtitle "Track & log follow-ups allocated to staff" and the "Allocated Follow-ups" table are shown |
| The list loads | Only the signed-in advisor's follow-ups are listed |
| Each row | Shows Enq. Ref, Student Name, Programme, Enquiry Status, Follow-up Status, Source and Next Follow-up |
| Search by name, ref, mobile or email | Only matching rows are listed |
| Use the Programme filter | Only that programme's rows are listed |
| Filters match nothing | The empty message with a "clear filters" option |
| The user can edit follow-ups | Log is shown on each row |
| The user can't edit follow-ups | Log is hidden |
| Click Convert | Goes to Application Payment with that enquiry picked |
| Click View | Opens the enquiry's details |

## 4. Data loading (Custom hooks: `hooks/admission/useEnquiryFollowUps.ts`)

*The code that fetches and saves follow-up data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading the advisor's follow-ups (`useEnquiryFollowUpsByAdvisor`) | Asks the server for the right page, search and programme |
| Logging a follow-up (`useCreateEnquiryFollowUp`) | Saves through this page's address, then refreshes the list |

## 5. Server requests (API calls: `lib/api/admission/enquiryFollowUp.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the list (`getEnquiryFollowUpsByAdvisor`) | GET `/api/v1/admissions/enquiry-followups/getbyadvisor` with page, search and programme |
| Logging a follow-up (`createEnquiryFollowUp`) | POST to `/api/v1/admissions/{scope}` for this page |
| The server sends back nothing | The page shows an empty list instead of crashing |
| The server returns an error | The error's message is passed back to the page |
