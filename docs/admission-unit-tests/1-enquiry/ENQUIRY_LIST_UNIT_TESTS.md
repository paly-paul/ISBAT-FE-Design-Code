# Enquiry List: Unit Test Cases

**Page:** Admission → Enquiry → Enquiry List

The Enquiry List shows every enquiry recorded, with summary counts at the top. Staff can search and
filter the list, open an enquiry to assign an advisor or correct its programme, campus or gender, and
convert an enquiry into an application payment.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Show an enquiry date | Shown in the app's short date format |
| Show an empty value | Shown as **—** |
| Email marked as verified | Shown with a ✓ |
| Email not verified | Shown with a ⚠ |
| Work out the page count | e.g. 45 enquiries at 10 a page → 5 pages; 0 enquiries → 1 page |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Enquiry details pop-up (`EnquiryAssignModal`)

| Test | What should happen |
|---|---|
| Open "View" | Title "Enquiry Details — {code}", with the enquiry's details loaded |
| Read-only details | Name, Phone, Email, Enquiry Date, Source, Isbat Source, Intake, Campus, Status and Remarks are shown but can't be changed |
| Editable fields | Advisor, Programme, Campus and Gender can be changed |
| Clear the campus and save | "Please select a Campus" |
| Clear the gender and save | "Gender is required." |
| Save correctly | "Enquiry Updated!" pop-up, and the list refreshes |
| The user isn't allowed to assign | "Couldn't Update Enquiry": "You do not have permission to assign enquiries." |
| The server rejects the save | "Couldn't Update Enquiry" with the server's message |
| The enquiry can't be loaded | "Couldn't Load Enquiry" pop-up |
| The user has no assign or edit permission | All fields are locked; only a Close button is shown |
| Saving is in progress | "Save Assignment" can't be clicked again |
| Click Cancel or ✕ | The pop-up closes and nothing is saved |
| Click outside the pop-up | The pop-up stays open |

## 3. The whole page (Page: `app/admission/enquiry-list/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Enquiry List", five count cards and the "Enquiry Register" table are shown |
| The count cards | Total Enquiries, Converted, Pending Follow-up, ODL Specific and Closed |
| Pick an intake, campus, programme or source, or search | The cards and the table both update |
| Pick a status | Only the table updates; the cards stay the same |
| The list loads | Each row shows Enq. Ref, Name, Phone, Email, Programme, Channel, Date and Status, and the "N total" count |
| Search with just 1 letter | Nothing happens yet (needs at least 2) |
| Type a search quickly | Only one request is sent, after the user stops typing |
| Use the Programme Interest, Channel or Status column filter | Only matching enquiries are listed |
| Filters match nothing | The empty message with a "clear filters" option; clicking it resets every filter |
| Change page | "Page X of Y · N enquiries" updates; Previous is disabled on page 1 and Next on the last page |
| The user can add application payments | Convert is shown on each row |
| The user can't add application payments | Convert is hidden |
| Click Convert | Goes to Application Payment with the enquiry already picked |
| Click View | Opens the Enquiry Details pop-up for that row |

## 4. Data loading (Custom hooks: `hooks/admission/useEnquiries.ts`)

*The code that fetches and saves enquiry data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of enquiries (`useEnquiries`) | Asks the server for the right page, search, status, intake and other filters |
| Loading the counts (`useEnquiryCounts`) | Sends the same filters except status |
| Opening an enquiry (`useEnquiry`) | Loads only that enquiry, and only once the pop-up is open |
| Saving an enquiry (`useUpdateEnquiry`) | Saves, then refreshes the list and the counts |

## 5. Server requests (API calls: `lib/api/admission/enquiry.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the list (`getEnquiries`) | GET `/api/v1/admissions/enquiries` with page, page size and filters; empty filters are left out |
| Asking for the counts (`getEnquiryCounts`) | GET `/api/v1/admissions/enquiries/counts` |
| Asking for one enquiry (`getEnquiryById`) | GET `/api/v1/admissions/{scope}/enquiries/{guid}` |
| Saving an enquiry (`updateEnquiry`) | Sent to the right address with only the editable fields |
| The server sends back nothing | The page shows an empty list instead of crashing |
| The server returns an error | The error's message is passed back to the page |
