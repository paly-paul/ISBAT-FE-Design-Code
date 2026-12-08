# Time Slot Audit: Unit Test Cases

**Page:** Academic → Timetable → Time Slot Audit

The Time Slot Audit page ("Time Slot-wise Audit") shows every room in use across the campus at one
shift, day and time slot, with how full each room is.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| 40 students in a room for 50 | Utilisation **40/50**, 80%, status **Near Cap** (amber) |
| 51 students in a room for 50 | Bar capped at 100%, status **Over Cap** (red) |
| 20 students in a room for 50 | Status **OK** (green) |
| Room has no capacity recorded | "No capacity recorded" and status **—** |
| Day list for a Weekend shift | Only Saturday |
| Day list for a Day or Evening shift | Monday to Friday |

## 2. The forms and pop-ups (Components)

*This page has no pop-ups.*

## 3. The whole page (Page: `app/academic/timetable-slot-audit/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Time Slot-wise Audit", the stat cards showing **—**, and "Choose a shift, day and time slot to audit room use." |
| No shift picked | Day and Time Slot are disabled and say "Pick a shift" |
| Change the shift | The picked day and time slot are cleared |
| No slots for the shift | "No slots for this shift" |
| Any of session, shift, day or slot missing | "Search" is disabled |
| Click Search | The stat cards fill in (Rooms In Use "of N total", Near Capacity, Over Capacity, Available Rooms) and the table lists each room |
| Nothing is booked at that slot | "Nothing is scheduled at this slot — all N rooms are free." |
| Search the table for "RM-FCT" | Only rows whose lecturer, room, batch or unit match are listed |
| Table search has no match | An empty message with a "Clear filters" option |
| Loading fails | "Could not load this slot." (or the server's message) |
| Click Cancel | Everything except the session is cleared |

> Note: the menu gives this page an Export permission, but the page has no Export button yet.

## 4. Data loading (Custom hooks: `useTimetable.ts`)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading time slots | Only asks once a shift is picked |
| Loading the audit | Only asks after Search, with the shift, day, slot, session and term |

## 5. Server requests (API calls: `lib/api/academic/timetable.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for a slot's room use | The request includes the shift, day, slot, session and term |
| The server sends back nothing | The table shows empty instead of crashing |
| The server returns an error | The message is passed back to the page |
