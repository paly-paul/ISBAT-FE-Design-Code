# Terminate Student: Unit Test Cases

**Page:** Student → Operations → Terminate Student

Ends a student's studies early, for example for a fake certificate. Staff search for the student, check
their details, pick a reason and confirm. It can't be undone from this page. Reasons come from
Termination Reason Master.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and check values. The ones marked "page" live
inside the page, so they're checked through what the page shows.*

| Test | What should happen |
|---|---|
| Refugee (`refugeeLabel`) | "Refugee" or "No" |
| Category (`sponsorCategoryLabel`) | The sponsor's name; otherwise "Self-paid", "Sponsored" or "—" |
| Reason for a failure (`readableError`, `optionsLoadError`) | The server's words; a plain sentence when it gave none |
| Student name (page) | First and last name; "—" when both are missing |
| Initials (page) | "Alice Tumukunde" → **AT** |
| Status colour (page) | Dropped out or terminated is red, pending is amber, passed out is blue, anything else is green |

## 2. The forms and pop-ups (Components)

*Each piece tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Student photo (`StudentAvatar`)

| Test | What should happen |
|---|---|
| The student has a photo | Shows it |
| No photo, or it can't be loaded | Shows their initials |

### Success message (`SuccessPopup`)

| Test | What should happen |
|---|---|
| It opens | The title, the message and a countdown |
| Click Continue or ✕ | Closes it |
| Leave it alone | Closes by itself after 5 seconds |

## 3. The whole page (Page: `app/student/terminate-student/page.tsx`)

*The full page as staff use it, with a fake server behind it.*

### Searching

| Test | What should happen |
|---|---|
| Click the search box | Lists students, 20 at a time |
| Type | Waits for a pause, then searches. Enter searches straight away |
| Fewer than 3 characters | "Type at least 3 characters to search." |
| Each match | Name, reference number, phone and email |
| Scroll to the bottom | Loads more |
| No match | "No matching applications found." |
| The search fails | "Search failed. Please try again." |
| Click outside the list | The list closes |

### The student

| Test | What should happen |
|---|---|
| Pick a student | Photo or initials, name, programme, reference number and registration status |
| The details | Semester, intake, batch, reg no., phone, email, status, refugee and category; "—" for anything missing |
| The application was never registered as a student | "No linked student record", with no termination form |
| The student can't be loaded | "Couldn't load this student's profile." with the reason, and no termination form |
| Click New Search | Clears the page |

### Terminating

| Test | What should happen |
|---|---|
| Termination Reason | The reasons from Termination Reason Master |
| No reasons set up | "No termination reasons configured yet — add one in Termination Reason Master first." |
| The reasons can't be loaded | Says so under the box, with the reason |
| No reason picked | Terminate Student can't be clicked |
| Remarks | Optional; stops at 100 characters |
| Click Terminate Student | Asks to confirm, with the student's name and the reason, and warns that it can't be undone |
| Cancel the confirmation | Nothing is sent, and the form keeps what was entered |
| Confirm | Sends the reason and remarks, or no remarks when blank; "Student Terminated" with the name and reason |
| Close the success message | The student stays on the page, with "This student has already been terminated" and no form |
| While it's sending | "Terminating…", and the confirmation can't be closed or sent twice |
| The server refuses | "Couldn't Terminate Student" with its message |
| User has no execute permission | No Terminate Student button |

### Leaving with unsaved changes

| Test | What should happen |
|---|---|
| Pick a reason or type remarks, then click New Search or Cancel, or pick another student | Asks "Discard changes?" first |
| Nothing entered | Clears straight away |

## 4. Data loading (Custom hooks)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| Search (`useSearchStudentsInfinite`) | Runs only while the search box is in use; asks for the next 20 until there are no more |
| The student (`useStudentProfile`) | Loads only once a student is chosen |
| Reasons (`useTerminationReasonsDropdown`) | Loaded when the page opens |
| After a termination (`useTerminateStudent`) | That student's details, the search results and the refund search are loaded again |

## 5. Server requests (API calls)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Search | GET `/api/v1/students/termination/search` with the search, page and page size |
| The student | GET `/api/v1/students/termination/student-profile/{application}`, with the student when it's known |
| Reasons | GET `/api/v1/students/termination-reasons/dropdown` |
| Terminating | POST `/api/v1/students/{student}/terminate` with the reason and remarks |
| Mock mode | Sample data, and nothing is sent |
