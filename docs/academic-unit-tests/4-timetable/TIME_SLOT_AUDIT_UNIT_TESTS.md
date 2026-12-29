# Time Slot Audit: Unit Test Cases

**Page:** Academic → Timetable → Time Slot Audit

The Time Slot Audit page ("Time Slot-wise Audit") shows every room in use across the campus at one
batch time, day and time slot, and how full each room is. It can be downloaded as a PDF or Excel
file. Nothing can be changed here.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

**†** = the app doesn't do this yet. The row describes what should happen once it is fixed.

---

## 1. Small calculations (Utility functions)

*How full each room is, tested one input at a time.*

| Test | What should happen |
|---|---|
| 20 students in a room for 50 | **20/50**, status **OK** (green) |
| 40 students in a room for 50 | **40/50**, status **Near Cap** (amber) |
| 51 students in a room for 50 | **51/50** with a full bar, status **Over Cap** (red) |
| Room has no capacity recorded | "No capacity recorded" and status **—** |
| Two classes share a room in the same term | Their students are added together |
| The same room is used in both terms | The two terms are never added together |

## 2. The forms and pop-ups (Components)

*This page has no pop-ups.*

## 3. The whole page (Page: `app/academic/timetable-slot-audit/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Time Slot-wise Audit", the current session and Term 1 picked, tiles showing **—**, and "Choose a shift, day and time slot to audit room use." |
| No batch time picked | Day and Time Slot are disabled and say "Pick a shift" |
| Pick a batch time | Weekend offers Saturday only; Day and Evening offer Monday to Friday |
| Change the batch time | The picked day and time slot are cleared |
| The batch time has no time slots | "No slots for this shift" |
| The time slots or another list can't be loaded † | Says so with the reason, not "No slots for this shift" |
| Session, batch time, day or time slot missing | "Search" is disabled |
| Click Search | The tiles fill in (Rooms In Use "of N total", Near Capacity, Over Capacity, Available Rooms), and each class is listed with its lecturer, unit, batches, room and students |
| Pick "Both" terms | Each row also shows its term; the tiles show the server's own counts |
| Nothing is booked at that slot | "Nothing is scheduled at this slot — all N rooms are free." |
| Change a filter after Search | The table and its heading stay as they were until Search is clicked again |
| Change the batch time after Search † | The heading keeps the time slot that was searched |
| Type in the table's search box | Only rows whose lecturer, room, batch or unit match are listed; the room figures don't change |
| Nothing matches | "No results found" and a Clear filters button |
| Loading fails | The server's reason shows in red |
| Click Search again with the same choices, or after it failed † | The audit is loaded again |
| Click Cancel | The batch time, day, time slot, table and search text are cleared; the session and term stay |
| The user is allowed to export | "Export PDF" and "Export Excel" are shown, and disabled until a search is done |
| Click Export PDF or Export Excel | Downloads every class at the searched slot; the table's search box doesn't narrow the file |
| The download fails, or there is nothing to download | The server's reason shows, and no file is saved |
| The user isn't allowed to export | No export buttons |

## 4. Data loading (Custom hooks: `useTimetable.ts`)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading time slots | Only asks once a batch time is picked; "Unknown" or "Not Set" slots are left out |
| Loading the audit | Only asks after Search, with the batch time, day, time slot, session and term |

## 5. Server requests (API calls: `lib/api/academic/timetable.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the audit | Includes the batch time, day, time slot, session and term; both terms are sent as 3 |
| Downloading | Includes the same choices and the format |
| The server returns an error | The message is passed back to the page |
