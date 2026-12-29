# Schedule Timetable: Unit Test Cases

**Page:** Academic → Timetable → Schedule Timetable

The Schedule Timetable page is where staff build the weekly class timetable. They pick a session,
term, batch time, lecturer, course unit and batches on the left, then click a free slot on the
calendar to book a room. The page also lists the lecturer's booked classes and downloads timetables.
Only the current and next session can be changed.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

**†** = the app doesn't do this yet. The row describes what should happen once it is fixed.

---

## 1. Small calculations (Utility functions: `components/timetable/ttShared.tsx`)

*The little helper functions the timetable pages share. Each test gives one input and checks the
output.*

| Test | What should happen |
|---|---|
| Days allowed for a "Weekend" batch time | **Saturday only** |
| Days allowed for a "Day" or "Evening" batch time | **Mon–Fri only** |
| Days allowed for any other batch time | **Any weekday** |
| Badge colour for a batch time | Weekend → amber, Evening → purple, Day → blue, others → grey |
| Show a time slot | `09:00`–`13:00` is shown as **9:00–1:00**, or **9:00AM–1:00PM** in the long form |
| Show a session | "Fall 2027" + 20272 is shown as **Fall 2027 (20272)** |
| Room for 50, 39 students | **Fits** |
| Room for 50, 40 students | **Near capacity** (80% or more) |
| Room for 50, 50 students | **Near capacity**, not over |
| Room for 50, 51 students | **Over capacity** |
| Room has no capacity recorded | No status |
| Show a head count | 1 → **1 student**, 30 → **30 students** |
| Show a room with its type | **RM-FCT-002 · Lab**; with no type, just the code |
| A class with two units | Shown as **BIT101 / BIT102** |
| A class with batches A, A and B | Shown as **A + B** (no repeats) |
| Online URL: empty, or a full link such as `https://teams.microsoft.com/…` | Accepted |
| Online URL: `1234`, `teams`, or a link with a space | "That doesn't look like a valid link…" |
| Online URL longer than 1,000 characters † | Can't be typed past the limit |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Weekly calendar (`TimetableMatrix`)

| Test | What should happen |
|---|---|
| Columns and rows | The batch time's own time slots across the top, Monday to Saturday down the side; no Sunday |
| "Unknown" or "Not Set" time slots | Not shown as columns |
| A slot has a class | A card shows the unit code, name, batches and room |
| A class has more students than the room holds | The card shows an **Over Cap** tag |
| A day the batch time doesn't use, such as Saturday for Day | One greyed row: "Saturday isn't available for the Day shift" |
| Such a day already has a class † | The class is shown, not hidden behind the greyed row |

### Schedule / Edit Slot pop-up (`TimetableSlotModal`)

| Test | What should happen |
|---|---|
| Click a free slot | "Schedule Slot" opens with that weekday and time slot, and the lecturer, unit, batches and student total |
| Click Edit on a class | "Edit Scheduled Slot" opens with its saved details |
| Weekday list | Only the days its batch time allows |
| Edit a class with two units for one batch † | The batch is listed once, and its students are counted once |
| Weekday or time slot cleared | The room list says "Pick a weekday and time slot first" and is disabled |
| Room list | Only rooms free at that weekday and time slot; when editing, the class's own room is included |
| Open the pop-up again, or a save is refused † | The free rooms are loaded again, so a room just taken isn't offered |
| Change the weekday or time slot | The picked room is cleared if it isn't free then |
| Pick a room type | Only free rooms of that type are listed; a picked room of another type is cleared |
| No free rooms | "No rooms free at this slot" (or "No rooms of this type free") |
| The free rooms can't be loaded † | Says so with the reason, not "No rooms free at this slot" |
| Pick a room | Capacity Status shows "Fits", "Near capacity" or "Over capacity" with the numbers |
| Pick a room that is too small † | Says the room is too small and won't be accepted, not "the slot can still be saved" |
| No room picked | The save button is disabled |
| Repeat Schedule | "Every week (whole term)"; the other choices are disabled |
| Save works | "Slot Scheduled!" (or "Slot Updated!") with the unit, day, time and room |
| The lecturer, a batch or the room is already busy, or the room is too small | "Couldn't save — review and try again" with the server's reason; the pop-up stays open and filled in |
| Saving is in progress | The button shows "Saving…" and can't be clicked again |
| Close the pop-up while it is saving, and the save fails † | An error message shows on the page |
| Click Cancel or ✕ with nothing changed | The pop-up closes |
| Click Cancel or ✕ with changes | Asks whether to discard them first |
| Click outside the pop-up | It stays open |

### Remove confirmation

| Test | What should happen |
|---|---|
| Click the bin on a calendar card | The card asks "Remove {unit}…?" with "Yes, Remove" and Cancel |
| Click Delete in the table | "Remove this session?" with its unit, day, time and room |
| Cancel | Nothing is removed |
| Confirm | "Removed: {unit} · {day} · {time}", and it leaves the calendar and the table |
| Removing fails | The server's reason shows, and the class stays |

## 3. The whole page (Page: `app/academic/timetable/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

### The Allocation Context (left panel)

| Test | What should happen |
|---|---|
| Open the page | The current session, Term 1 and the Day batch time are picked |
| Session list | Only the current and next session, marked "Current" and "Next" |
| No current session is set up † | The server's reason shows, not just "Pick a session to see the timetable." |
| No lecturers planned | "No lecturers planned for this term" |
| A lecturer without a name | Left out of the list |
| No lecturer picked | Course Unit is disabled and says "Pick a lecturer" |
| Pick a lecturer | Load (hrs) shows their total for the term |
| Pick a course unit | The batches that can take it are listed with their semester and student numbers |
| Tick batches | The student total adds up |
| No batches can take it | "No eligible batches for this unit and batch time." |
| The batches can't be loaded | The server's reason shows in red |
| The lecturers, course units or load can't be loaded † | Says so with the reason, not "No lecturers planned…", "No planned units" or "Loading…" |
| Change the session or term | The lecturer, course unit and batches are cleared |
| Change the lecturer | The course unit and batches are cleared |
| Change the batch time | The batches are cleared, and the calendar's own batch time buttons follow |
| Click Reset | The lecturer, course unit and batches are cleared; the session, term and batch time stay |

### The calendar

| Test | What should happen |
|---|---|
| No lecturer picked | "Pick a lecturer in the Allocation Context to see their week." |
| Pick a lecturer | "Loading the week…", then their classes for the picked batch time |
| Click a free slot before the left panel is complete | No pop-up; the missing fields say "Select a lecturer", "Select a course unit" or "Select at least one batch" |
| The batch time has no time slots | "{batch time} has no time slots configured, so it can't be scheduled yet." |
| The time slots can't be loaded † | Says so with the reason, not "has no time slots configured" |
| Switch to Room view | "Pick a room to see its bookings."; then the room's classes with lecturer and student numbers |
| Pick a room type in Room view | Only rooms of that type are listed; a picked room of another type is cleared |
| Click a free slot in Room view | The pop-up opens with that room picked |
| The calendar can't be loaded | The server's reason shows in red |

### Tiles, table and downloads

| Test | What should happen |
|---|---|
| Tiles | Sessions Scheduled, Rooms, Over Capacity (the picked lecturer's) and Total Load Hours with the number of lecturers |
| The figures can't be loaded † | The tile shows **—**, not 0 |
| The lecturer has classes over capacity | A red bar lists them, and can be dismissed |
| Committed Schedule Records, no lecturer picked | "Pick a lecturer in the Allocation Context to list their committed sessions." |
| Pick a lecturer | Lists their classes for every batch time with day, time, unit, batches, students, room and load |
| The lecturer's classes can't be loaded † | The table shows an error with the reason, not "No data yet" |
| Search the table for a unit, batch, room or day | Only matching classes are listed; none gives "No results found" and a Clear filters button |
| Show 10, 25 or all | That many are listed, with "Showing 10 of 14 sessions" |
| Edit a class of another batch time from the table | The pop-up offers that batch time's own time slots |
| Room timetable, PDF or Excel | Disabled until a room is picked in Room view; downloads the whole week or the picked day |
| School timetable, PDF | Downloads all the dean's schools, or the picked one; for others the server's reason shows |
| Timetable list (Excel) | Downloads the whole session and term |
| A download is running | The buttons are disabled |
| A download fails, or there is nothing to download | The server's reason shows, and no file is saved |
| Click Print | Opens the browser's print window |
| The user isn't allowed to add / edit / delete | Free slots can't be clicked / that button is hidden |
| The user isn't allowed to view | The downloads are hidden |

## 4. Data loading (Custom hooks: `useTimetable.ts`)

*The code that fetches and saves timetable data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading lecturers | Only asks once a session is picked |
| Loading course units and batches | Only asks once everything they depend on is picked |
| Loading a room's week | Only asks in Room view, once a room is picked |
| Loading free rooms | Only asks once a weekday and time slot are picked |
| Creating, editing or removing a class | Saves to the server, then refreshes the calendar, table, tiles, load and free rooms |

## 5. Server requests (API calls: `lib/api/academic/timetable.ts`, `timeSlot.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for a lecturer's or room's week | Includes the lecturer or room, session and term |
| Asking for free rooms | Includes the batch time, time slot, weekday, session and term; when editing, also the class being edited |
| Booking a class | Sends the lecturer, batch time, weekday, time slot, room, session, term, link and each batch once; no load |
| Editing a class | Sends the same, with all its batches |
| Downloading | Asks for the right file; a day or school that isn't picked is left out |
| The server sends back nothing for a list | An empty list instead of a crash |
| The server returns an error | The message is passed back to the page |
