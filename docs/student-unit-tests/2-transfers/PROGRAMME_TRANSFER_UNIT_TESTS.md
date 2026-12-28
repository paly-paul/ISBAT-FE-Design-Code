# Programme Transfer: Unit Test Cases

**Page:** Student → Transfers → Programme Transfer

Moves a student to a different programme. Staff search for a student or arrive from Student Profile,
pick the new programme, semester, batch and fee structure, and confirm. The old programme is kept as
history.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and check values. The ones marked "page" live
inside the page, so they're checked through what it shows.*

| Test | What should happen |
|---|---|
| Fill in the student from a link (`normalizeStudentDetail`) | Reg no., programme, semester and batch are taken from the server's other field names when the usual ones are missing |
| Reason for a failure (`readableError`, `studentLoadErrorMessage`, `optionsLoadError`) | The server's words; a plain sentence when it gave none |
| Server warning after a transfer (`transferWarning`) | Only a message that describes a problem counts; "… successfully." doesn't |
| Transfer date (`formatDate`) | dd/mm/yyyy |
| Programme name (`codeName`) | "{code} — {name}" |
| Discount (page) | "{name} — 20%" from the transfer details; the student's own discount when there's none; "None" with neither |

## 2. The forms and pop-ups (Components)

*Each piece tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

| Test | What should happen |
|---|---|
| Student search (`StudentLookup`): type and pick | Searches by reg no. or name, and loads the picked student |
| Current details (`BaselinePanel`) | Shows each label with its value |

## 3. The whole page (Page: `app/student/prog-transfer/page.tsx`)

*The full page as staff use it, with a fake server behind it.*

### Loading a student

| Test | What should happen |
|---|---|
| Open the page | "No Student Loaded" and the search |
| Pick a student | "{name} loaded", with their current programme and transfer history |
| Arrive from Student Profile | The student is loaded without searching |
| Arrive from Student Profile, and the student can't be loaded | "Couldn't load this student." with the reason |
| Pick another student | Their form starts empty; nothing stays from the last student |
| The current details | Name, programme, campus, semester, intake, fee structure and admission type; "—" when missing |
| Click Clear or Cancel | Back to "No Student Loaded"; a student that came from a link doesn't load again |

### Transferring

| Test | What should happen |
|---|---|
| Before a programme is picked | New Semester, New Batch and New Fee Structure are locked |
| Pick a programme | New Semester and New Fee Structure open, with that programme's options |
| Pick a semester | New Batch opens, with that semester's batches |
| Change the programme | Semester, batch and fee structure are emptied |
| Change the semester | The batch is emptied |
| No programmes to pick from | "No programmes available" |
| The programmes, semesters, batches or fee structures can't be loaded | Says so under that box, with the reason |
| Something still missing | Execute Transfer can't be clicked |
| Remarks | Optional; stop at 100 characters |
| Discount | Shown, but can't be changed here |
| Click Execute Transfer | Asks to confirm, showing the student, both programmes, the new batch and the new semester |
| Cancel the confirmation | Nothing is sent, and the form keeps what was picked |
| Confirm | Sends the choices; "Programme Transfer Done!" with the transfer code, and the form is emptied |
| The student moves to another campus | Their new registration and student numbers stay on the page until another student is loaded |
| The transfer is saved but the finance update fails | Stays on the page as a warning with the server's message, until another student is loaded |
| While it's sending | "Executing…", and it can't be clicked twice |
| The server refuses | "Couldn't Transfer Programme" with its message, and the form keeps what was picked |
| User has no execute permission | Execute Transfer can't be clicked |

### Transfer history

| Test | What should happen |
|---|---|
| Past transfers | Transfer code, date, old and new programme, new batch and new semester |
| None | "No transfers on record" |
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
| Details and history (`useProgramTransferDetail`, `useProgramTransferHistory`) | Load only once a student is chosen |
| Batches (`useProgramTransferBatches`) | Load only once a programme and a semester are picked |
| Fee structures (`useProgramTransferFeeStructures`) | Load only once a programme is picked |
| After a transfer (`usePostProgramTransfer`) | That student's details and history are loaded again |

## 5. Server requests (API calls)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| The student's details | GET `/api/v1/students/{student}/program-transfer/detail` |
| Their history | GET `/api/v1/students/{student}/program-transfer/history` |
| Batches | GET `/api/v1/students/program-transfer/batches` with the programme and semester |
| Fee structures | GET `/api/v1/students/program-transfer/fee-structures` with the programme |
| Transferring | POST `/api/v1/students/{student}/program-transfer` with the new programme, batch, semester, fee structure and remarks |
| Mock mode | Sample data, and nothing is sent |
