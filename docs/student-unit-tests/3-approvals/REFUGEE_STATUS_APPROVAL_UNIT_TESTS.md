# Refugee Status Approval: Unit Test Cases

**Page:** Student → Approvals → Refugee Status Approval

Lists every student waiting for refugee status. Staff open a request, check the refugee ID, country
and supporting document, and approve it. Approving goes on to Fee Structure Transfer, because
refugee status changes the student's fees. A request can't be rejected here: the server has no reject
option.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and check values. The one marked "page" lives
inside the page, so it's checked through what the page shows.*

| Test | What should happen |
|---|---|
| Programme name (`codeName`) | "{code} — {name}" |
| Reason for a failure (`readableError`) | The server's words; a plain sentence when it gave none |
| Permission message (`permissionDeniedMessage`) | "You don’t have permission to download this document. Ask an administrator to grant it." |
| Initials (page) | "John Doe" → **JD**; one name gives one letter; no name gives **?** |

## 2. The forms and pop-ups (Components)

*Each piece tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Document viewer (`DocumentPreviewModal`)

| Test | What should happen |
|---|---|
| Open a PDF, picture, Word file or text file | Shown in the pop-up |
| Any other file type | "Preview Not Available" |
| The document can't be loaded | "Couldn't Load Document. The link may have expired. Try downloading it instead." |
| Click Download | Downloads the document |
| Click Close | Closes the pop-up |

## 3. The whole page (Page: `app/student/refugee-approval/page.tsx`)

*The full page as staff use it, with a fake server behind it.*

### The approval list

| Test | What should happen |
|---|---|
| Open the page | Student, student number, programme, semester, batch, refugee ID, country and remarks |
| The country name isn't known | The country is left out |
| How many are waiting | "{n} pending" at the top; hidden when there are none |
| Search | Waits for a pause in typing, then searches from page 1 |
| No match | "No matches" |
| Nothing is waiting | "Nothing to approve" |
| Change page | The current rows stay until the new ones arrive |
| The last request on the last page is approved | Goes back a page instead of showing an empty one |
| The list can't be loaded | "Couldn't load pending requests. Please try again." |

### Reviewing a request

| Test | What should happen |
|---|---|
| Click Review | Opens that request |
| Arrive from Student Master or Finance's Refugee Status page | Opens that student's request |
| Arrive after submitting or updating a request | "Refugee status request submitted — pending approval" or "Refugee status update submitted — pending approval" |
| The details | Student, student number, programme, semester, refugee ID, country of origin and "Applied — pending approval" |
| Something is missing | Taken from the list row, otherwise "—" |
| No remarks, or no document | "No remarks provided." and "No document found" |
| Click View Document | Opens it in the document viewer |
| Click Download | Downloads it |
| Click Download without the download permission | Nothing is downloaded, and a message says why |
| Already approved | "No Pending Request", saying the status has already been approved |
| The student has no request | "No Pending Request", saying nothing is awaiting approval |
| The request can't be loaded | "Couldn't Load Request" with the reason |
| Click Back to Approval List or Cancel | Back to the list; a request that came from a link doesn't open again |

### Approving

| Test | What should happen |
|---|---|
| Before approving | Says refugee status becomes active, and the country is copied to the student's admission record |
| Click Approve | Sent straight away, then opens Fee Structure Transfer for that student, with "Refugee status approved — review the fee structure below" |
| While it's sending | "Approving…", and Approve and Cancel can't be clicked |
| The server refuses | "Couldn't Approve Request" with its message, and the request stays open |
| User has no approve permission | Approve can't be clicked |

## 4. Data loading (Custom hooks)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| Approval list (`usePendingRefugeeApprovals`) | Loaded fresh each time the page opens; keeps the current rows until the new page or search arrives |
| One request (`useRefugeeApprovalDetails`) | Loads only once a student is chosen, and again each time the request is opened |
| After an approval (`useApproveRefugeeStatus`) | That student's refugee details, the refugee list and the approval list are loaded again |

## 5. Server requests (API calls)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Approval list | GET `/api/v1/students/refugee/pending-approvals` with the page, page size and search |
| One request | GET `/api/v1/students/refugee/{student}/approval-view`; "not found" counts as no request, not an error |
| Approving | POST `/api/v1/students/refugee/{student}/approve`, with nothing else sent |
| Mock mode | Requests made in the same visit, and nothing is sent |
