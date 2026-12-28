# Learning Mode: Unit Test Cases

**Page:** Student → Operations → Learning Mode

Asks for a change to how a student studies: Campus, Blended or Online. Staff find the student or
arrive from Student Profile, pick the new mode, give a reason and attach a document. The change takes
effect only once it's approved on Learning Mode Approval.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and check values. The ones marked "page" live
inside the page, so they're checked through what the page shows.*

| Test | What should happen |
|---|---|
| Student details from a link (`normalizeStudentDetail`) | The student opened from Student Profile has the same details as one picked from the search |
| Reason for a failure (`studentLoadErrorMessage`, `optionsLoadError`) | The server's words; a plain sentence when it gave none |
| Form checks (page) | See "The form" below |

## 2. The forms and pop-ups (Components)

*Each piece tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Student Lookup (`StudentLookup`)

| Test | What should happen |
|---|---|
| Type a number | Searches by registration number |
| Type letters | Searches by name |
| Pick a student | Loads exactly that student |
| No match | "No students found" |
| Click Clear | Shown only once a student is loaded; empties the search and the page |

## 3. The whole page (Page: `app/student/learning-mode/page.tsx`)

*The full page as staff use it, with a fake server behind it.*

### Loading a student

| Test | What should happen |
|---|---|
| Open the page | "No Student Loaded" |
| Pick a student | Name, programme, semester and current mode |
| Arrive from Student Profile | The student is loaded without searching |
| The student can't be loaded | "Couldn't load this student." with the reason |
| Their learning mode can't be loaded | "Couldn't load this student's learning mode." with the reason, and no form |
| The student never had a mode | "Not set", and nothing is picked in the form |
| Programme or semester missing | Taken from the search result, otherwise "—" |
| Click Approvals | Opens Learning Mode Approval |

### The form

| Test | What should happen |
|---|---|
| Open the form | The student's current mode is already picked |
| Learning Mode | The modes the server offers: Campus, Blended and Online |
| The modes can't be loaded | Says so under Learning Mode, with the reason |
| No mode picked | "Please select a learning mode." |
| The current mode is still picked | "The student is already in this learning mode." |
| Remarks empty | "Remarks are required." |
| Remarks | Stop at 500 characters, with a count such as "12/500" |
| No document | "A supporting document is required." |
| Pick a document | Its name is shown |
| Fix a field | Its message goes away |

### Submitting

| Test | What should happen |
|---|---|
| Click Submit for Approval | Sends the mode, remarks and document; "Request Submitted!", and the remarks and document are emptied |
| While it's sending | "Submitting…", and it can't be clicked twice |
| The server refuses | "Couldn't Submit Request" with its message, and the form keeps what was entered |
| User has no submit permission | No Submit for Approval button |

### A change is already waiting

| Test | What should happen |
|---|---|
| The student has a request waiting | Shows the requested mode with "Pending approval", and says a new request can be made once it's approved |
| The form | Locked, and Submit for Approval can't be clicked |
| Click Review it | Opens that student's request on Learning Mode Approval |

### Leaving with unsaved changes

| Test | What should happen |
|---|---|
| Change something, then click Clear, Cancel or Approvals, or pick another student | Asks "Discard changes?" first |
| Nothing changed | Clears straight away; a student that came from a link doesn't load again |
| Pick another student | Their form starts with their own mode; nothing stays from the last student |

## 4. Data loading (Custom hooks)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| The modes (`useLearningModeOptions`) | Loaded once and kept |
| The student's mode (`useStudentLearningModeDetail`) | Loads only once a student is chosen, and again each time they're opened |
| After submitting (`useApplyLearningModeChange`) | The student shows as waiting at once; their details, the approval list and the Learning Mode Report are loaded again |

## 5. Server requests (API calls)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| The modes | GET `/api/v1/students/learning-mode/options` |
| The student's mode | GET `/api/v1/students/learning-mode/{student}` |
| Submitting | POST `/api/v1/students/learning-mode/{student}/apply` as a file upload, with the mode, remarks and document |
| Mock mode | Sample data, and nothing is sent. A second request while one is waiting is refused |
