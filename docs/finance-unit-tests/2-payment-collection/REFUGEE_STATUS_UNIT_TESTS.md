# Refugee Status: Unit Test Cases

**Page:** Finance → Payment Collection → Refugee Status

Staff look up a student and see whether they have refugee status. They can request it, edit it or
remove it. A request or an edit only takes effect once it's approved on the Refugee Approval page.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The page has no helper functions of its own.*

## 2. The forms and pop-ups (Components)

### Student lookup (`StudentLookup`)

| Test | What should happen |
|---|---|
| Type digits only | Searches by registration number |
| Type a name | Searches by name |
| Results | Each shows the name, then "{student no} · {reg no}" |
| No results | "No students found" |
| Pick a student | The student is loaded |
| Click Clear | The search box and the student are cleared |

## 3. The whole page (Page: `app/finance/refugee-status/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they request, edit and remove refugee status.*

### Before and after picking a student

| Test | What should happen |
|---|---|
| No student picked | "No Student Loaded" |
| Student picked | Student, Reg No., Programme and Semester, read-only |
| The lookup has no programme or semester | Taken from the refugee record instead |
| Refugee status while loading | "…" and "Loading refugee status…" |
| No refugee record | "Not a refugee" and the "Grant Refugee Status" form |
| A request waiting for approval | "Pending approval" and "A refugee status request for this student is pending approval." |
| An approved record | "Refugee" and "This student already has refugee status on record." |

### Requesting refugee status

| Test | What should happen |
|---|---|
| Save with nothing filled in | "Country is required.", "Refugee ID is required.", "Remarks are required." and "A supporting document is required." |
| Refugee ID box | Stops at 20 characters |
| Pick a file | Its name is shown |
| Fix a field | Its message goes away |
| Save | Sends the country, refugee ID and remarks (trimmed) and the document |
| Save succeeds | Goes to Refugee Approval for this student with the "submitted" notice |
| Save fails | "Couldn't Grant Refugee Status" pop-up with the server's message |
| While saving | The button reads "Saving…" and can't be clicked |
| No `add` permission | No Grant Status button |

### A record on file

| Test | What should happen |
|---|---|
| Record shown | Refugee ID and Remarks, read-only |
| There's a document | A View Document button |
| No document | "—" |
| View an image document | Shown as a picture, with "Open in New Tab" and Close |
| View any other document | Shown in a frame |

### Editing

| Test | What should happen |
|---|---|
| Click Edit | "Edit Refugee Status" form with the country, refugee ID and remarks filled in, and no file |
| The saved country isn't in the country list | It's added to the list so it still shows |
| Document | Must be uploaded again: "Required — upload the document again, it replaces the one on record" |
| Save succeeds | Goes to Refugee Approval with the "updated" notice |
| Save fails | "Couldn't Update Refugee Status" pop-up with the server's message |
| Click Cancel | Back to the read-only record |
| No `edit` permission | No Edit button |

### Removing

| Test | What should happen |
|---|---|
| Click Remove Status | Removes it straight away (no confirmation) |
| Remove succeeds | Goes to Fee Structure Transfer for this student with the "refugee-removed" notice |
| Remove fails | "Couldn't Remove Refugee Status" pop-up with the server's message |
| While removing | The button reads "Removing…" |
| No `delete` permission | No Remove Status button |

## 4. Data loading (Custom hooks: `hooks/student/useRefugee.ts`)

*What each data hook loads, when it is allowed to run, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| The student's record (`useStudentRefugeeDetails`) | Runs only once there is a student |
| Request (`useAssignRefugeeStatus`) | Refreshes the student's record, the eligible list, the refugee list and the approvals list |
| Edit (`useUpdateRefugeeStatus`) | Refreshes the student's record, the refugee list and the approvals list |
| Remove (`useRemoveRefugeeStatus`) | Refreshes the student's record, the eligible list, the refugee list and the approvals list |

## 5. Server requests (API calls: `lib/api/student/refugee.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Load the record (`getStudentRefugeeDetails`) | GET `/api/v1/students/refugee/{guid}` |
| No record (not found) | Passed back as "nothing", not an error |
| Request (`assignRefugeeStatus`) | POST `/api/v1/students/refugee/{guid}` as a form with CountryGuid, RefugeeId, Remarks and document |
| Edit (`updateRefugeeStatus`) | PUT `/api/v1/students/refugee/{guid}` as a form with countryGuid, refugeeId, remarks and document |
| Remove (`removeRefugeeStatus`) | DELETE `/api/v1/students/refugee/{guid}` |
| The server returns an error | The error's message is passed back to the page |
