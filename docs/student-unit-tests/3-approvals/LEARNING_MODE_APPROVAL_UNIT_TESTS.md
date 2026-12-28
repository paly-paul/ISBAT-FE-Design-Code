# Learning Mode Approval: Unit Test Cases

**Page:** Student → Approvals → Learning Mode Approval

Lists every student waiting for a learning mode change (for example Campus Mode to Blended Mode).
Staff open a request, read the remarks and supporting document, and approve it. A request can't be
rejected here: the server has no reject option.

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
| Initials (page) | "Kato Samuel" → **KS**; one name gives one letter; no name gives **?** |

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

## 3. The whole page (Page: `app/student/learning-mode-approval/page.tsx`)

*The full page as staff use it, with a fake server behind it.*

### The approval list

| Test | What should happen |
|---|---|
| Open the page | Student, student number, programme, semester and batch, current mode → requested mode, and remarks |
| How many are waiting | "{n} pending" at the top; hidden when there are none |
| A row has no remarks | "No remarks" |
| The current mode isn't known | Only the requested mode is shown |
| Search | Waits for a pause in typing, then searches from page 1 |
| No match | "No matches" |
| Nothing is waiting | "Nothing to approve" |
| More than 10 requests | 10 to a page, with Previous and Next. With 10 or fewer, there are no page buttons |
| Change page | The current rows stay until the new ones arrive |
| The last request on the last page is approved | Goes back a page instead of showing an empty one |
| The list can't be loaded | "Couldn't load pending requests. Please try again." |

### Reviewing a request

| Test | What should happen |
|---|---|
| Click Review, or anywhere on the row | Opens that request |
| Arrive from Learning Mode or Student Master | Opens that student's request |
| Arrive after submitting a change | "Learning mode change submitted — pending approval" |
| The details | Student, student number, programme, semester, requested mode and "Applied — pending approval" |
| The programme or semester is missing | Taken from the list row, otherwise "—" |
| No remarks, or no document | "No remarks provided." and "No document found" |
| Click View Document | Opens it in the document viewer |
| Click Download | Downloads it |
| Click Download without the download permission | Nothing is downloaded, and a message says why |
| Already approved | "No Pending Request", saying the change has already been approved |
| The student has no request | "No Pending Request", saying nothing is awaiting approval |
| The request can't be loaded | "Couldn't Load Request" with the reason |
| Click Back to Approval List or Cancel | Back to the list; a request that came from a link doesn't open again |

### Approving

| Test | What should happen |
|---|---|
| Before approving | Says which mode becomes active, and that it applies to attendance, finance and exam eligibility |
| Click Approve | Sent straight away; "Request Approved!" with the student and their new mode, then back to the list |
| While it's sending | "Approving…", and Approve and Cancel can't be clicked |
| The server refuses | "Couldn't Approve Request" with its message, and the request stays open |
| User has no approve permission | Approve can't be clicked |

## 4. Data loading (Custom hooks)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| Approval list (`usePendingLearningModeApprovals`) | Loaded fresh each time the page opens; keeps the current rows until the new page or search arrives |
| One request (`useLearningModeApprovalDetail`) | Loads only once a student is chosen, and again each time the request is opened |
| After an approval (`useApproveLearningModeChange`) | That student's details, the approval list and the Learning Mode Report are loaded again |

## 5. Server requests (API calls)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Approval list | GET `/api/v1/students/learning-mode/pending-approvals` with the page, page size and search |
| One request | GET `/api/v1/students/learning-mode/{student}/approval-view` |
| Approving | POST `/api/v1/students/learning-mode/{student}/approve`, with nothing else sent |
| Mock mode | Requests made in the same visit, and nothing is sent |
