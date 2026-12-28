# Fee Structure Transfer: Unit Test Cases

**Page:** Student → Transfers → Fee Structure Transfer

Moves a student to another fee structure of the same programme. Staff search for a student, or are
sent here after a refugee status is approved or removed. They pick the new fee structure, choose
whether earlier semesters change too, write a remark and confirm.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and check values.*

| Test | What should happen |
|---|---|
| Fill in the student from a link (`normalizeStudentDetail`) | Reg no., programme, semester and batch are taken from the server's other field names when the usual ones are missing |
| Reason for a failure (`readableError`, `studentLoadErrorMessage`, `optionsLoadError`) | The server's words; a plain sentence when it gave none |

## 2. The forms and pop-ups (Components)

*Each piece tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

| Test | What should happen |
|---|---|
| Student search (`StudentLookup`): type and pick | Searches by reg no. or name, and loads the picked student |
| Current details (`BaselinePanel`) | Shows each label with its value |

## 3. The whole page (Page: `app/student/fee-structure-transfer/page.tsx`)

*The full page as staff use it, with a fake server behind it.*

### Loading a student

| Test | What should happen |
|---|---|
| Open the page | "No Student Loaded" and the search |
| Pick a student | "{name} loaded", with their current details and transfer history |
| Sent here after a refugee approval or removal | The student is loaded, with "Refugee status approved" or "Refugee status removed — review the fee structure below" |
| Sent here, and the student can't be loaded | "Couldn't load this student." with the reason |
| Pick another student | Their form starts empty; nothing stays from the last student |
| The current details | Name, student number, programme, campus, semester, batch, intake and fee structure; "—" when missing |
| Click Clear or Cancel | Back to "No Student Loaded"; a student that came from a link doesn't load again |

### Transferring

| Test | What should happen |
|---|---|
| New Fee Structure | Lists the programme's fee structures, without the student's current one |
| The student's details or the fee structures can't be loaded | Says so under New Fee Structure, with the reason |
| "Fee change apply to previous semester also" | Not ticked to start with |
| Remarks | Required; stop at 500 characters |
| Something still missing | Submit can't be clicked |
| Click Submit | Asks to confirm, showing the student, both fee structures and whether previous semesters change |
| Previous semesters ticked | The confirmation warns "Previous semesters will change too." |
| Cancel the confirmation | Nothing is sent, and the form keeps what was picked |
| Confirm | Sends the choices; "Transfer Successful" with the transfer code, and the form is emptied |
| While it's sending | "Executing…", and it can't be clicked twice |
| The server refuses | "Couldn't Transfer Fee Structure" with its message, and the form keeps what was picked |
| User has no execute permission | No Submit button |

### Transfer history

| Test | What should happen |
|---|---|
| Past transfers | Transfer code, date, old fee and new fee, 10 to a page |
| Load another student | Starts from page 1 again |
| Still loading | "Loading transfer history…" |
| None | "No transfers found" |
| Can't be loaded | "Couldn't load transfer history" with Retry |

### Leaving with unsaved changes

| Test | What should happen |
|---|---|
| Change something, then click Clear or Cancel, or pick another student | Asks "Discard changes?" first |
| Nothing changed | Clears straight away |

## 4. Data loading (Custom hooks)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| Details and history (`useFeeTransferContext`, `useFeeTransferHistory`) | Load only once a student is chosen |
| Fee structures (`useProgramTransferFeeStructures`) | Load only once the student's programme is known |
| After a transfer (`useExecuteFeeTransfer`) | That student's details and history are loaded again |

## 5. Server requests (API calls)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| The student's details | GET `/api/v1/students/{student}/fee-transfer/student-context` |
| Their history | GET `/api/v1/students/{student}/fee-transfer/history` |
| Fee structures | GET `/api/v1/students/program-transfer/fee-structures` with the programme |
| Transferring | POST `/api/v1/students/{student}/fee-transfer` with the new fee structure, whether earlier semesters change, and the remarks |
| Mock mode | Sample data, and nothing is sent |
