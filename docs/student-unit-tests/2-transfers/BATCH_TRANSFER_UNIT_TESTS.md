# Batch Transfer: Unit Test Cases

**Page:** Student → Transfers → Batch Transfer

Moves a student to another batch of the same programme and semester, for example from Day to Evening.
Staff search for a student or arrive from Student Profile, pick the new batch, write a remark and
confirm. The programme, registration number and fee structure don't change.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and check values.*

| Test | What should happen |
|---|---|
| Fill in the student from a link (`normalizeStudentDetail`) | Reg no., programme, semester and batch are taken from the server's other field names when the usual ones are missing |
| Reason for a failure (`readableError`, `studentLoadErrorMessage`, `optionsLoadError`) | The server's words; a plain sentence when it gave none |
| Server warning after a transfer (`transferWarning`) | Only a message that describes a problem counts; "… successfully." doesn't |
| Transfer date (`formatDateTime`) | dd/mm/yyyy and the time; "—" when empty |

## 2. The forms and pop-ups (Components)

*Each piece tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

| Test | What should happen |
|---|---|
| Student search (`StudentLookup`): type and pick | Searches by reg no. or name, and loads the picked student |
| Current details (`BaselinePanel`) | Shows each label with its value |

## 3. The whole page (Page: `app/student/batch-transfer/page.tsx`)

*The full page as staff use it, with a fake server behind it.*

### Loading a student

| Test | What should happen |
|---|---|
| Open the page | "No Student Loaded" and the search |
| Pick a student | "{name} loaded", with their current details and transfer history |
| Arrive from Student Profile | The student is loaded without searching |
| Arrive from Student Profile, and the student can't be loaded | "Couldn't load this student." with the reason |
| Pick another student | Their form starts empty; nothing stays from the last student |
| The current details | Name, reg no., programme, campus, semester, current batch, intake and fee structure; "—" when missing |
| Click Clear or Cancel | Back to "No Student Loaded"; a student that came from a link doesn't load again |

### Transferring

| Test | What should happen |
|---|---|
| Target Batch | Lists the batches the server allows, with the first one picked |
| No batch to move to | Execute Transfer can't be clicked |
| The batches can't be loaded | "Couldn't load eligible batches" with the reason, and the box is locked. Only blames the student's batch record when the server does |
| Click Execute Transfer with no remarks | "Remarks are required." |
| Remarks | Stop at 500 characters |
| Click Execute Transfer | Asks to confirm, showing the student, from batch, to batch and remarks |
| Cancel the confirmation | Nothing is sent, and the form keeps what was typed |
| Confirm | Sends the new batch and remarks; "Batch Transfer Done!" with the transfer code, and the remarks are emptied |
| The transfer is saved but the finance update fails | Stays on the page as a warning with the server's message, until another student is loaded |
| While it's sending | "Executing…", and it can't be clicked twice |
| The server refuses because of the remarks | Its message shows under Remarks |
| The server refuses for any other reason | "Couldn't Transfer Batch" with its message |
| User has no execute permission | Execute Transfer can't be clicked |

### Transfer history

| Test | What should happen |
|---|---|
| Past transfers | Transfer code, date, old batch and new batch |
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
| Details, batches and history (`useBatchTransferDetail`, `useEligibleBatches`, `useBatchTransferHistory`) | Load only once a student is chosen |
| After a transfer (`useExecuteBatchTransfer`) | That student's details, batches and history are loaded again |

## 5. Server requests (API calls)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| The student's details | GET `/api/v1/students/{student}/batch-transfer/detail` |
| Batches they can move to | GET `/api/v1/students/{student}/batch-transfer/eligible-batches` |
| Their history | GET `/api/v1/students/{student}/batch-transfer/history` |
| Transferring | POST `/api/v1/students/{student}/batch-transfer` with the new batch and remarks |
| Mock mode | Sample data, and nothing is sent |
