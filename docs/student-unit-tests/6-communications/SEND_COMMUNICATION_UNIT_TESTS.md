# Send Communication: Unit Test Cases

**Page:** Student → Communications → Send Communication

Emails a chosen group of students. The page has three views: the list of emails already sent, the
details of one email, and Compose, where staff filter students, pick who gets the email and write it.
Emails go out in the background, so the list and details show progress while they're being sent.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and check values.*

| Test | What should happen |
|---|---|
| Progress (`jobProgress`) | Sent, failed and suppressed added up against the total; 0% when there's no total yet |
| Status names (`JobStatusBadge`) | Draft "Queued", Resolving "Preparing", Processing "Sending", PartiallyFailed "Partially failed"; Completed and Failed as they are |
| Still being sent (`isJobActive`) | Yes for Draft, Resolving and Processing; no for the other three |
| Server times (`parseUtc`) | Read as UTC even when the server leaves the "Z" out |
| Full date (`formatStamp`) | "28 Sep 2026, 11:16"; "—" when there's none |
| Short date in the list (`formatWhen`) | The time for today, "Sep 12" for this year, "12/09/24" for earlier years |
| Empty message (`isHtmlEmpty`) | Blank lines and spaces count as empty |
| Filters sent to the server (Compose) | Filters left empty aren't applied; Male is 0 and Female is 1; refugees only is 1 and non-refugees is 0 |

## 2. The forms and pop-ups (Components)

*Each piece tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### List of emails (`MailList`)

| Test | What should happen |
|---|---|
| Open the list | 20 emails to a page, with "1–20 of 45" |
| Each row | Status, subject, progress, sent and failed counts, and date; a paperclip when there's an attachment |
| No subject | "(no subject)" |
| Queued or being prepared | A moving bar, and "—" instead of a count |
| Suppressed count | Shown only when an email on the page has some |
| Search by subject | Searches shortly after the typing stops |
| Status, From and To | Load the matching emails; the To day is included in full |
| Any filter change | Goes back to page 1 |
| Each filter set | Shown as a chip; its ✕ removes that filter |
| Newer and Older | Move one page; can't be clicked on the first and last page |
| Nothing sent yet | "No bulk emails have been sent yet.", with Compose for those allowed |
| Nothing matches | "No bulk emails match these filters" |
| Loading fails | "Could not load bulk emails" with the reason and a Retry button |
| An update fails while emails are being sent | The last figures stay, and the page says updates have stopped and offers a way to refresh |

### Email details (`MailDetail`)

| Test | What should happen |
|---|---|
| Open an email | Subject, status, created, started and completed times, counts and progress |
| Still being sent | "Live", and "—" for Completed |
| Being prepared | "Preparing the recipient list…", and "—" for Recipients and Pending |
| The message | Shown in a sealed frame where scripts can't run |
| It had an attachment | The file name, with nothing saying it was left out of the email |
| The recipient list couldn't be prepared | A red box with the server's reason |
| Finished with no recipients | "None of the selected students had an email address on file, so nothing was sent." |
| The email doesn't exist | "This bulk email was not found.", with Back to list |
| Loading fails | "Could not load this bulk email" with the reason and a Retry button |
| An update fails while it's being sent | The last figures stay, and the page says updates have stopped and offers a way to refresh |
| Sending finishes | The recipients load one last time |

### Recipients table (`MailDetail`)

| Test | What should happen |
|---|---|
| Open the table | 50 recipients to a page, with email, status, attempts, error and processed time |
| Pick a status, or search an email address | Loads the matching recipients from page 1 |
| Waiting for another attempt | "2 / 5" attempts, and "Retrying:" before the error |
| Not sent yet | "—" for Processed |
| Nothing matches | "No recipients match" |
| The table can't be loaded | "Could not load recipients" with the reason and a Retry button; the rest of the page stays |

### Compose: filters

| Test | What should happen |
|---|---|
| Open Compose | Intake is set to the current intake, and no students are loaded |
| No filter set | Apply can't be clicked; pressing Enter in a text box says "Select at least one filter." |
| Change a filter | Clears those that depend on it: Campus → School → Programme → Semester → Batch |
| Semester and Batch | Semester is locked until a programme is picked, and Batch until a semester is |
| Reg. No and Name | Stop at 50 characters |
| Schools, programmes, semesters or batches can't be loaded | Says so under the dropdown, with the reason |
| Click Reset | Back to the current intake only, and the students are hidden until Apply is clicked |

### Compose: picking students

| Test | What should happen |
|---|---|
| Click Apply | Matching students, 25 to a page, with "1,240 students match" |
| Apply different filters | The old students can't be picked while the new ones load |
| A student with no email | "No email", and can't be picked |
| Click Select page | Picks everyone on the page who has an email; click again to unpick them |
| Click Select all matching | Picks everyone who matches and has an email, on every page, showing "Selecting… 600 / 1,240" |
| Unpick a student while that's running | They stay unpicked |
| Cancel while it's running | Stops, and the picked students are as before |
| Select all would pass 10,000 | Stops, says at most 10,000 students can be emailed, and the picked students are as before |
| Select all fails part-way | The reason, and the picked students are as before |
| Change filters or page | Students already picked stay picked |
| Click View | The picked students; each can be removed, or all with Clear all |
| Nobody matches | "No students match these filters." |
| Students can't be loaded | "Could not load students" with the reason and a Retry button |

### Compose: the message

| Test | What should happen |
|---|---|
| Send | Can't be clicked until there's a student, a subject and a message |
| Subject | Stops at 998 characters |
| Attach a file | PDF, JPEG, PNG or DOCX up to 8 MB; its name is shown |
| Another type of file | "Only PDF, JPEG, PNG or DOCX files can be attached." |
| A file over 8 MB | "The attachment must be 8 MB or smaller." |
| A file and more than 500 students | Send can't be clicked, and the page says an email with an attachment can go to at most 500 students |
| Take the file out, or go down to 500 | Send can be clicked again |
| The note under the attachment | The file types and size, with nothing saying the file is left out of the email |

### Compose: sending

| Test | What should happen |
|---|---|
| Click Send | Asks first, with the subject and number of students, and says it can't be cancelled once started |
| Click Cancel there | Nothing is sent |
| Confirm | Sends the subject, message, students and file |
| While it's sending | "Sending…", and it can't be clicked twice |
| The server refuses | The server's message, and everything entered is still there |
| The session has ended | "Your session has expired. Please log in again." |
| User has no send permission | No Send button |

### Compose: leaving

| Test | What should happen |
|---|---|
| Click Cancel or Back with a student, subject or message entered | Asks "Discard changes?" first |
| Nothing entered | Goes back to the list straight away |

## 3. The whole page (Page: `app/student/communications/page.tsx`)

*The full page as staff use it, with a fake server behind it.*

| Test | What should happen |
|---|---|
| Open the page | The list of emails |
| Filters in the address | Used when the page opens; an unknown status or page number is ignored |
| Click an email | Opens its details |
| Click Compose | Opens Compose |
| Go back to the list | The same filters and page as before |
| User has no add permission | No Compose button, and the Compose address shows the list instead |
| An email is sent | "Email Queued!" with the number of students, and page 1 of the list |

## 4. Data loading (Custom hooks)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| The list (`useBulkEmails`) | Updates every 5 seconds while any email on the page is still being sent |
| One email (`useBulkEmail`) | Loads only once an email is opened; updates every 5 seconds until it's finished |
| Its recipients (`useBulkEmailRecipients`) | Update along with the email |
| An update fails | The updates stop, and nothing is sent again by itself |
| Sending finishes (`useRefreshBulkEmailRecipients`) | That email's recipients are loaded again |
| Student search (`useBulkEmailStudentSearch`) | Runs only once filters have been applied |
| After sending (`useSendBulkEmail`) | The list of emails is loaded again |

## 5. Server requests (API calls)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| The list | GET `/api/v1/notifications/bulk-email` with the page and size; status, search and dates only when set |
| One email | GET `/api/v1/notifications/bulk-email/{email}` |
| Its recipients | GET `/api/v1/notifications/bulk-email/{email}/recipients` with the page and size; status and search only when set |
| Student search | POST `/api/v1/students/search/search` with the filters, page and page size |
| Sending | POST `/api/v1/notifications/bulk-email` as a file upload: subject, `body`, the students as one JSON field, and the file only when there is one |
| Missing counts | Read as 0 |
| The server sends nothing back for a list | An empty list, not a crash |
| Mock mode | Sample data, and nothing is sent. A new email moves from Queued to finished by itself |
