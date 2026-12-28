# Passout Confirmation: Unit Test Cases

**Page:** Student → Approvals → Passout Confirmation

Marks PCSE and PCIM students as Passout. The system holds no marks for these two programme groups, so
staff confirm by hand that a student has finished. The list shows every registered PCSE and PCIM
student, not only those in their final semester. It can't be undone from this page.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and check values.*

| Test | What should happen |
|---|---|
| Programme name (`codeName`) | "{code} — {name}" |
| Reason for a failure (`readableError`) | The server's words; a plain sentence when it gave none |

## 2. The forms and pop-ups (Components)

*Each piece tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Success message (`SuccessPopup`)

| Test | What should happen |
|---|---|
| It opens | The title, the message and a countdown |
| Click Continue or ✕ | Closes it |
| Leave it alone | Closes by itself after 5 seconds |

## 3. The whole page (Page: `app/student/passout-confirmation/page.tsx`)

*The full page as staff use it, with a fake server behind it.*

### The candidate list

| Test | What should happen |
|---|---|
| Open the page | Student, reg no., programme, group and batch, 10 to a page |
| Programme Group | "PCSE & PCIM (all)", PCSE or PCIM; picking one searches from page 1 |
| Search | Waits for a pause in typing, then searches from page 1. Enter searches straight away |
| Nobody matches | "No Passout candidates", with Clear filters |
| Click Clear filters | Empties the search and the programme group |
| Change page | Asks the server for that page |
| The last student on the last page is confirmed | Goes back a page instead of showing an empty one |
| The list can't be loaded | "Couldn't load Passout candidates. Please try again." |

### Reviewing a student

| Test | What should happen |
|---|---|
| Click Review | Student, reg no., programme, group, semester, campus, batch and "Registered" |
| Something is missing | "—" |
| Open the page from a link to a student | Opens that student |
| The student can't be loaded | "Couldn't Load Candidate" with the reason |
| Remarks | Optional; stops at 500 characters |

### Confirming

| Test | What should happen |
|---|---|
| Click Confirm Passout | Asks to confirm, warning that it can't be undone, with the student, programme and new status |
| Cancel the confirmation | Nothing is sent, and the remarks stay |
| Confirm | Sends the remarks, or none when they're blank; "Passout Confirmed" with the student's name and reg no., over the candidate list |
| Close the success message | The list is ready for the next student |
| While it's sending | "Confirming…", and it can't be clicked twice |
| The server refuses | "Couldn't Confirm Passout" with its message |
| User has no approve permission | No Confirm Passout button |

### Leaving with unsaved changes

| Test | What should happen |
|---|---|
| Type remarks, then click Back to Candidates or Cancel | Asks "Discard changes?" first |
| Nothing typed | Goes straight back to the list; a student that came from a link doesn't open again |

## 4. Data loading (Custom hooks)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| Candidate list (`usePassoutCandidates`) | Loaded again for each page, search and programme group |
| One student (`usePassoutCandidateDetail`) | Loads only once a student is chosen |
| After confirming (`useConfirmPassout`) | The candidate list is loaded again, and the student's old details are dropped |

## 5. Server requests (API calls)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Candidate list | GET `/api/v1/students/passout-confirmation/candidates` with the page, page size, search and programme group |
| One student | GET `/api/v1/students/passout-confirmation/{student}` |
| Confirming | POST `/api/v1/students/passout-confirmation/{student}/confirm` with the remarks |
| Mock mode | Sample data, and nothing is sent |
