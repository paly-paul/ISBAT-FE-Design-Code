# Session Movement: Unit Test Cases

**Page:** Academic → Academic Core → Session Movement

The Session Movement page lists each programme's running semester and lets staff move its students
on to the next semester, one programme at a time or in bulk for a whole academic session. A movement
can't be undone.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values.*

| Test | What should happen |
|---|---|
| Show a programme | "BSc IT" + "BIT" is shown as **BSc IT (BIT)**; only one of them if the other is missing; **—** if both are |
| Extra spaces or a tab in a name | Trimmed |
| A row's batch list has blanks | The blanks are dropped |
| Filter by intake, programme, batch or semester | Only rows that match every chosen filter |
| Filter by batch "BIT-A" on a row with "BIT-A, BIT-B" | The row is kept (any batch can match) |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Reminder pop-up (`AdmissionIntakeReminderModal`)

| Test | What should happen |
|---|---|
| Open the page | "Before You Move Sessions", with the current academic and admission intakes |
| Both are the same intake | Warns that the Admission Intake should be moved on first |
| Click Go to Intake Master | Goes to the Intake Master page |
| Click Got it | The pop-up closes |

### Confirm Session Movement pop-up (`ConfirmMovementModal`)

| Test | What should happen |
|---|---|
| Open it for a programme | Shows the intake, programme and semester, and that it's irreversible |
| Nothing typed | Execute Movement can't be clicked |
| Type "confirm", in any case | Execute Movement can be clicked |
| Click Execute Movement | "Executing…", and neither it nor Cancel can be clicked |
| Click ✕ while it's executing | Nothing happens until it finishes |
| Click Cancel or ✕ before that | The pop-up closes and nothing is moved |

### Bulk Session Movement pop-up (`BulkSessionMovementModal`)

| Test | What should happen |
|---|---|
| Open it | Names the academic session, and asks the user to type CONFIRM |
| Click Execute Bulk Movement | Sent once |
| While it's being sent | "Executing…"; it can't be clicked again, cancelled or closed |
| It's running | "Running bulk session movement…", and it can't be closed |
| It finishes | The number Moved, Skipped and Failed, and each programme with its outcome and reason |
| Nothing could be moved | "No sessions were eligible for movement." |

## 3. The whole page (Page: `app/academic/session-movement/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The reminder, then the current academic intake's sessions for all campuses |
| Each row | Admission intake, programme, batches, semester, remarks and the Move Session button |
| No academic session picked | "Select an Academic Session to load sessions.", and the bulk button can't be clicked |
| Pick another academic session or campus | That one's sessions, from page 1 |
| The Academic Session or Campus list can't be loaded | A line under it says so, with the reason |
| Use the column filters | Only matching rows, 10 to a page |
| No sessions | "No sessions found" |
| The list can't be loaded | "Couldn't load sessions", with the server's reason |
| The server says a row isn't eligible | Move Session can't be clicked, and Remarks says why |
| Click Move Session | "Checking…" while its status is checked |
| While one row is being checked | No other row can be checked, so the pop-up can't switch to a different programme |
| It can be moved | The Confirm pop-up opens for that programme |
| It can't be moved | The button is replaced by the reason: Session Movement Completed, Not Possible, Final Semester, No Students or Results Not Published |
| The check fails | "Couldn't Check Movement Status" with the reason |
| The movement works | "Session Moved!" with the programme (without stray spaces) and semester |
| The movement fails | "Couldn't Move Session" with the reason; the Confirm pop-up stays open |
| The bulk movement can't start | "Couldn't Start Bulk Movement" with the reason |
| It started but its result can't be loaded | "Couldn't Load Bulk Movement Result", saying to check the list before running it again |
| The user isn't allowed to execute | The Move Session and Bulk buttons are hidden |

## 4. Data loading (Custom hooks: `useSessionManagement.ts`)

*The code that fetches session data and runs movements, tested without the page.*

| Test | What should happen |
|---|---|
| The sessions | Every page of the chosen academic session and campus is loaded and joined together |
| After moving one or many | The sessions are loaded again |
| Batch Management after a movement | Shows the batches' new semesters |
| The bulk result | Checked every 1.5 seconds while it's still running; stops when it finishes or a check fails |

## 5. Server requests (API calls: `lib/api/academic/sessionManagement.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Session list | GET `/api/v1/academic/session-management` with the academic session, campus and page; an empty campus is left out |
| Checking one | GET `/api/v1/academic/session-management/{session}/movement-status` |
| Moving one | POST `/api/v1/academic/session-management/{session}/move` |
| Moving in bulk | POST `/api/v1/academic/session-management/move-all` with the academic session |
| The bulk result | GET `/api/v1/academic/session-management/move-all/{run}/status` |
| The server sends back nothing | An empty list instead of a crash |
