# Dropout Rejoin: Unit Test Cases

**Page:** Student → Transfers → Dropout Rejoin

Brings a student who dropped out back into an active batch. Staff pick the student from the dropout
list or arrive from Student Profile, review their academic and financial record, then choose the
semester, batch and fee head to rejoin. A student can only rejoin once their fees are paid.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and check values. The one marked "page" lives
inside the page, so it's checked through what the page shows.*

| Test | What should happen |
|---|---|
| Programme name (`codeName`) | "{code} — {name}" |
| Reason for a failure (`readableError`, `optionsLoadError`) | The server's words; a plain sentence when it gave none |
| Initials (page) | "Okello Moses" → **OM** |

## 2. The forms and pop-ups (Components)

*Each piece tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Academic Record tab (`StudentAcademicRecord`)

| Test | What should happen |
|---|---|
| Open it | The same record as on Student Profile, loaded for a dropped-out student |

### Financial Record tab (`StudentFinancialRecord`)

| Test | What should happen |
|---|---|
| Open it | Total Paid, Current Outstanding and Future Payments, with each currency on its own |
| Payment History, Outstanding Items, Future Payments | Each shows its own list and how many it has |
| A list is empty | "No payment history.", "Fully settled — no outstanding items." or "No future payments scheduled." |
| Click PDF | Opens the statement in a new tab |
| Can't be loaded | "Couldn't Load Financial Record" with the reason |

## 3. The whole page (Page: `app/student/intake-transfer/page.tsx`)

*The full page as staff use it, with a fake server behind it.*

### The dropout list

| Test | What should happen |
|---|---|
| Open the page | Student, reg no., programme, semester, batch and "Fees Cleared" or "Fees Pending" |
| Search | Waits for a pause in typing, then searches from page 1 |
| Pick from the search suggestions | Opens that student |
| No match | "No matching students", with a note that reg no. and student no. must match exactly |
| Nobody has dropped out | "No dropout students" |
| Change page | Shows "Loading page {n}…" over the current rows until the new ones arrive |
| The last student on the last page rejoins | Goes back a page instead of showing an empty one |
| The list can't be loaded | "Couldn't load the dropout list. Please try again." |

### Reviewing a student

| Test | What should happen |
|---|---|
| Click Rejoin | Opens the student on Academic Record |
| The banner | Initials, name, reg no., programme, semester, batch, "Dropped Out" and fee status |
| Arrive from Student Profile | Opens that student, even when they aren't on the page of the list being shown |
| The student can't be loaded | "Couldn't Load Candidate" with the server's reason, for example "Student is terminated." |
| Click Back to Dropout List | Back to the list; a student that came from a link doesn't open again |

### Rejoining

| Test | What should happen |
|---|---|
| Open the Rejoin tab | The current semester and first fee head are already picked |
| Target Semester | Only the student's current semester and the next one |
| Before Batch Time is picked | Target Batch is locked |
| Change the semester or batch time | The batch is emptied |
| The batch times or batches can't be loaded | Says so under that box, with the reason |
| Something still missing | Rejoin Student can't be clicked |
| Fees not paid | "Payment must be completed before the student can rejoin.", and Rejoin Student can't be clicked |
| Fee status still loading | "Checking the student’s fee status…" |
| Fee status can't be confirmed | "The student’s fee payment couldn’t be confirmed, so they can’t rejoin yet." |
| Click Rejoin Student | Asks to confirm, showing the student, semester, batch and fee head |
| Cancel the confirmation | Nothing is sent, and the form keeps what was picked |
| Confirm | Sends the choices; "Student Rejoined!", then back to the list |
| While it's sending | "Rejoining…", and it can't be clicked twice |
| The server refuses | "Couldn't Rejoin Student" with its message |
| User has no execute permission | No Rejoin Student button |

### Leaving with unsaved changes

| Test | What should happen |
|---|---|
| Change something, then click Back to Dropout List or Cancel | Asks "Discard changes?" first |
| Nothing changed | Goes straight back to the list |

## 4. Data loading (Custom hooks)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| Dropout list (`useDropoutStudents`) | Keeps the current rows until the new page or search arrives |
| The student's details (`useRejoinCandidate`) | Load only once a student is chosen |
| Batches (`useRejoinBatches`) | Load only once a semester and a batch time are picked |
| After a rejoin (`useRejoinStudent`) | The dropout list is loaded again, and the student's old details are dropped |

## 5. Server requests (API calls)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Dropout list | GET `/api/v1/students/dropout-rejoin` with the page, page size and search |
| The student's details | GET `/api/v1/students/dropout-rejoin/{student}/candidate` |
| Batches | GET `/api/v1/students/dropout-rejoin/{student}/batches` with the semester and batch time |
| Rejoining | POST `/api/v1/students/dropout-rejoin/{student}/rejoin` with the semester, batch and fee head |
| Mock mode | Sample data, and nothing is sent |
