# Student Master: Unit Test Cases

**Page:** Student → Student Records → Student Master

The list of every enrolled student. Staff search it, filter it by column, and use each row's Actions
menu to open the student's profile, ask for a learning mode change, or manage refugee status and
sponsor.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and check values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Work out the requests for the filters (`getStudentsFilterCombinations`), nothing picked | One request with no filters |
| Two programmes and two statuses picked | Four requests, one for each pair |
| A semester picked with a programme | Sent as the semester code with that programme |
| A semester picked without a programme | One request for each programme's own semester with that code |
| A semester code with no semesters loaded | No requests |
| Combine filter options from several answers (`mergeStudentFilterOptions`) | Each option once. Programmes and batches A to Z, semesters by number, intakes by date |
| A semester with no name | "Semester {number}" |
| Order intakes (`compareIntakeLabels`), both with a code | By code |
| Without codes | By year, then Spring, Summer, Fall, Winter |
| Programme as code and name (`codeName`) | "BIT22 — BSc IT"; whichever half exists when the other is missing (covered in `tests/lib/codeName.test.ts`) |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Column filter (`GuidColumnFilter`)

| Test | What should happen |
|---|---|
| Open it | Its options with the current choice ticked, a search box and "Select All" |
| Search | Only matching options; "No matches" when there are none |
| Select All while searching | Ticks only the options shown |
| Tick options and click OK | The choice is applied |
| Click Cancel or outside | Closes and the choice stays as it was |
| Click Reset | The filter is cleared |
| Options still loading | A loading line instead of "No matches" |

### Learning Mode pop-up (`StudentLearningModeModal`)

| Test | What should happen |
|---|---|
| Open it | Student, Programme, Semester and Current Mode ("Not set" if they never had one) |
| Submit with nothing filled in | "Please select a learning mode.", "Remarks are required." and "A supporting document is required." |
| Pick the mode the student already has | "The student is already in this learning mode." |
| Type remarks | A count out of 500 |
| Submit a valid request | Sends the mode, remarks and document, then opens Learning Mode Approval for that student |
| A request is already waiting | "A change to {mode} is awaiting approval…" and "Review Request" instead of the form |
| The user can't submit learning mode requests | "Submit for Approval" is hidden |
| The student's learning mode can't be loaded | "This student’s learning mode couldn’t be loaded.", or the no-permission message; the form still shows |
| The server refuses the request | "Couldn't Submit Request" with the server's message |
| Close with something filled in | Asks "Discard changes?" |

### Refugee Status pop-up (`StudentRefugeeModal`)

| Test | What should happen |
|---|---|
| Open it for a student with no refugee status | An empty form with "Grant Status" |
| Save with a box empty | "Country is required.", "Refugee ID is required.", "Remarks are required." or "A supporting document is required." |
| Grant with everything filled in | Sends the request, then opens Refugee Status Approval for that student |
| Open it for a student with refugee status | Refugee ID, Remarks and "View Document", read-only |
| A request is waiting | "A refugee status request for this student is pending approval." |
| Click View Document | An image is shown as a picture, anything else in a document viewer |
| Click Edit | The form filled in with the saved details; the document must be uploaded again |
| Save the edit | Sends it, then opens Refugee Status Approval |
| Click Remove Status | Asks "Remove refugee status for {student}?" first; Cancel keeps it |
| Confirm the removal | Removed, then opens Fee Structure Transfer for that student |
| Status can't be loaded | "Couldn't load this student's refugee status" with Retry, and no form |
| The user can't add, edit or delete refugee status | Grant Status, Edit or Remove Status is hidden |
| The server refuses | "Couldn't Grant Refugee Status", "Couldn't Update Refugee Status" or "Couldn't Remove Refugee Status" with its message |
| Close or cancel an edit with changes | Asks "Discard changes?" |

### Sponsor pop-up (`StudentSponsorModal`)

| Test | What should happen |
|---|---|
| Open it for a student with no sponsor | Current Sponsor "Unassigned", with "Assign Sponsor" |
| Save with nothing picked | "Please select a sponsor category." |
| Pick a category and save | "Sponsor Category Assigned!" |
| Open it for a student with a sponsor | The current sponsor and "Update Sponsor", which stays disabled until another one is picked |
| Pick another and save | "Sponsor Category Updated!" |
| The user isn't allowed to see this campus's sponsors | The reason is shown and the form is hidden |
| The sponsor can't be loaded for any other reason | "Couldn't load this student's sponsor" with the message and Retry; no form until it loads |
| The server refuses the save | "Couldn't Save Sponsor Category" with its message |
| Close with a changed category | Asks "Discard changes?" |

## 3. The whole page (Page: `app/student/student-master/page.tsx`)

*The full page as staff use it, with a fake server behind it.*

### The list

| Test | What should happen |
|---|---|
| Open the page | Students of the current academic intake, 10 per page |
| While the current intake is still loading | The list waits; it doesn't show every intake first |
| No intake is marked as current | Students of every intake |
| A row | Reg No., Name, Academic Intake, Joined Intake, Programme (code and name), Semester, Batch and Status |
| A missing value | "—" |
| Status colours | Registered green, Yet to Register amber, Drop Out grey, Yet to Clear red, Passout blue |
| No students and no filters | "No data yet" |
| Nothing matches the search or filters | "No results found" with "Clear filters", which clears the search and every filter |
| The list fails to load | "Couldn't load students" with the message and Retry, which loads it again |

### Search and filters

| Test | What should happen |
|---|---|
| Type in the search box | The list is searched and goes back to page 1; matching students are listed under the box |
| Pick a student from those matches | Their name fills the search box |
| Any column filter is on | No matches are listed under the box, but the table is still searched |
| Apply a column filter | The list goes back to page 1 |
| Academic Intake picked | Programme and Joined Intake offer only that intake's options |
| Change the Programme or Semester | The Batch choice is cleared; the Semester choice stays |
| Batch filter without a Programme and Semester | The batches of the filtered intakes, or of the current admission intake if there are none |
| Several values picked in a column | One list sorted by name, with the total of all of them |
| Semester picked without a Programme, and the semester lookup fails | "Couldn't load students" with the message and Retry, which looks the semester up again |
| Clear the Academic Intake filter | Every intake; it doesn't go back to the current one |

### Coming back to the page

| Test | What should happen |
|---|---|
| Change the page, search or filters | The address changes to match |
| Open the page from such an address | The same page, search and filters |
| Click Student Master in the sidebar while on it | Back to page 1 with the default filters |

### Actions on a row

| Test | What should happen |
|---|---|
| View | Opens the Student Profile for that student |
| Learning Mode, Refugee Status, Sponsor | Opens that pop-up for that student |
| The user isn't allowed one of them | That action is hidden |
| The user is allowed none | No Actions menu |
| Arrive from Student Profile's Refugee Status or Sponsor link | That pop-up opens for the student, and refreshing the page doesn't open it again |
| The same link without the permission | The pop-up doesn't open |

## 4. Data loading (Custom hooks: `hooks/student/useStudents.ts`)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading the list (`useStudentsFilter`) | Asks for the right page and filters; nothing while switched off |
| Loading several filter combinations (`useStudentsFilterMulti`) | One request each, joined, sorted by name and cut to the page, with the totals added up |
| Moving between pages 1 to 5 of a joined list | No new requests |
| One of those requests fails | An error; Retry sends only the failed one again |
| Matches under the search box (`useStudentsInfinite`) | Only once something is typed; the next page is offered until all are loaded |
| Semester options with no programme (`useSemesterCodeGroups`) | One option per semester code; codes with no semesters are left out; codes that failed to load are reported, and Retry sends only those again |
| Batches of several intakes (`useBatchesForIntakes`) | One request per intake, joined and sorted by code |
| Saving from a pop-up (learning mode, refugee, sponsor) | That student's details are loaded again |

## 5. Server requests (API calls)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| The list (`getStudentsFilter`) | GET `/api/v1/students/filter` with the page, page size and picked filters; empty ones are left out |
| Matches under the search box (`getStudents`) | GET `/api/v1/students` with the search, page and page size |
| The server sends back nothing | An empty list instead of a crash |
| Learning mode options and a student's mode | GET `/api/v1/students/learning-mode/options` and `/learning-mode/{student}` |
| Asking for a learning mode change | POST `/api/v1/students/learning-mode/{student}/apply` with the mode, remarks and document |
| A student's refugee status | GET `/api/v1/students/refugee/{student}`; "not found" means no status, any other error is passed on |
| Granting, editing and removing refugee status | POST, PUT and DELETE on `/api/v1/students/refugee/{student}` |
| Sponsor categories and a student's sponsor | GET `/api/v1/students/sponsor-categories/dropdown` and `/sponsor-assignment/{student}/sponsor-details`; "not found" means no sponsor |
| Assigning a sponsor | POST `/api/v1/students/sponsor-assignment/{student}/sponsor-assignment` with the category |
| Mock mode | Sample students, and nothing is sent |
