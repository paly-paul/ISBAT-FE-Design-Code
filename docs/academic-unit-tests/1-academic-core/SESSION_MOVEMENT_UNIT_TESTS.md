# Session Movement: Unit Test Cases

**Page:** Academic → Academic Core → Session Movement

The Session Movement page lists each programme's running semester and lets staff move its students
on to the next semester, one programme at a time or in bulk for a whole academic session.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Show a programme with name and code | "BSc IT" + "BIT" is shown as **BSc IT (BIT)** |
| Programme has only a name or only a code | Only that one is shown, with no empty brackets |
| Programme has neither | Shown as **—** |
| Programme name has extra spaces or a tab | The spaces are trimmed |
| A row's batch list has blanks | The blanks are dropped |
| Filter by intake, programme, batch or semester | Only rows that match every chosen filter are kept |
| Filter by batch "BIT-A" on a row with batches "BIT-A, BIT-B" | The row is kept (any batch can match) |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Reminder pop-up (`AdmissionIntakeReminderModal`)

| Test | What should happen |
|---|---|
| Open the page | "Before You Move Sessions" is shown |
| Click "Go to Intake Master" | Goes to the Intake Master page |
| Click "Got it" | The pop-up closes and the page can be used |

### Confirm Movement pop-up (`ConfirmMovementModal`)

| Test | What should happen |
|---|---|
| Open it for a programme | Shows the intake, programme and semester being moved |
| Nothing typed | "Execute Movement" is disabled |
| Type "confirm" (any case) | "Execute Movement" is enabled |
| Click "Execute Movement" | The button says "Executing…" and can't be clicked again |
| Click Cancel or ✕ | The pop-up closes and nothing is moved |

### Bulk Session Movement pop-up (`BulkSessionMovementModal`)

| Test | What should happen |
|---|---|
| Open it | Asks the user to type CONFIRM before starting |
| Movement finishes | A results table shows each programme with a **Moved**, **Skipped** or failed badge |
| Movement can't start | "Couldn't Start Bulk Movement" with the reason |

## 3. The whole page (Page: `app/academic/session-movement/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The reminder pop-up, then the list of sessions |
| The list loads | Each row shows the admission intake, programme, batch, semester and remarks |
| No sessions | "No sessions found" |
| The list fails to load | "Couldn't load sessions" |
| Click "Move Session" | The button says "Checking…" while the status is checked |
| The semester can be moved | The Confirm Movement pop-up opens |
| The semester can't be moved | The button is disabled and shows why: Session Movement Completed, Not Possible, Final Semester, No Students or Results Not Published |
| The status check fails | "Couldn't Check Movement Status" |
| Movement works | "Session Moved!" with "{programme}, Semester {n} has been moved to the next semester." |
| Movement fails | "Couldn't Move Session" with the reason |
| Click "Bulk Session Movement" with no academic session picked | The button is disabled / "Select an Academic Session first." |
| The user isn't allowed to execute | The Move Session and Bulk buttons are hidden |

## 4. Data loading (Custom hooks: `useSessionManagement.ts`)

*The code that fetches session data and runs movements, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of sessions | Asks the server for the right page and academic session |
| Checking if a semester can move | Asks the server once per click, not on every render |
| Moving one or many | Sends the movement, then refreshes the list |

## 5. Server requests (API calls: `lib/api/academic/sessionManagement.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the session list | The request includes the page and filters, and leaves out empty ones |
| Checking movement status | Sent with the programme, intake and semester of that row |
| Moving a session / bulk move | Sent to the right address; any server error is passed back to the page |
| The server sends back nothing | The page shows an empty list instead of crashing |
