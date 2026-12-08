# Schedule Timetable: Unit Test Cases

**Page:** Academic → Timetable → Schedule Timetable

The Schedule Timetable page lets staff pick a session, term, batch time, lecturer and course unit,
then click a free slot in the weekly calendar to book a room for that class. It also lists every
slot already booked for the lecturer.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions: `components/timetable/ttShared.tsx`)

*The little helper functions the timetable pages share. Each test gives one input and checks the
output.*

| Test | What should happen |
|---|---|
| Days allowed for a "Weekend" batch time | **Saturday only** |
| Days allowed for a "Day" or "Evening" batch time | **Mon–Fri only** |
| Days allowed for any other batch time | **Any weekday** |
| Show a time slot | `09:00`–`13:00` is shown as **9:00–1:00**, or **9:00AM–1:00PM** in the long form |
| Show a session | "Fall 2027" + 20272 is shown as **Fall 2027 (20272)** |
| Room capacity 50, 40 students | **Near** capacity (80% or more) |
| Room capacity 50, 51 students | **Over** capacity |
| Room capacity 50, 20 students | **OK** |
| Room has no capacity recorded | No status |
| Show a head count | 1 → **1 student**, 30 → **30 students** |
| Show a room with its type | **RM-FCT-002 · Lab**; with no type, just the code |
| A slot with two tagged units | Shown as **BIT101 / BIT102** |
| A slot with batches A, A and B | Shown as **A + B** (no repeats) |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Schedule / Edit Slot pop-up (`TimetableSlotModal`)

| Test | What should happen |
|---|---|
| Click a free slot | "Schedule Slot" opens with the weekday and time slot filled in |
| Click Edit on a booked slot | "Edit Scheduled Slot" opens with its saved details |
| No weekday or time slot | The room list says "Pick a weekday and time slot first" and is disabled |
| No free rooms | "No rooms free at this slot" (or "No rooms of this type free" with a room type picked) |
| Pick a room that's too small | The capacity status shows "Near capacity" or "Over capacity" |
| Online URL left empty | Allowed |
| Online URL not a full link | "That doesn't look like a valid link…" |
| No room picked | "Confirm Schedule" is disabled |
| "Once only" repeat option | Disabled; every slot repeats weekly for the term |
| Save works | "Scheduled: {unit} · {day, time, room}" (or "Updated: …") and the pop-up closes |
| Lecturer, batch or room clash | The server's clash message shows in the pop-up; it stays open |
| Click Cancel or ✕ | The pop-up closes and nothing is saved |

## 3. The whole page (Page: `app/academic/timetable/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Schedule Timetable" and the stat cards (Sessions Scheduled, Rooms, Over Capacity, Total Load Hours) are shown |
| No session picked | The calendar says "Pick a session to see the timetable." |
| No batch time picked | "Pick a batch time." |
| No lecturer picked | The lecturer list is disabled until a session is picked; the calendar says "Pick a lecturer in the Allocation Context to see their week." |
| No lecturers planned | "No lecturers planned for this term" |
| No course unit picked | The course unit list is disabled until a lecturer is picked |
| No eligible batches | "No eligible batches for this unit and batch time." |
| Eligible batches fail to load | "Could not load eligible batches." |
| Context not complete | "Complete the context to schedule"; empty slots can't be clicked |
| Switch to Room view, no room picked | "Pick a room to see its bookings." |
| The session isn't editable | A notice is shown; Edit, Delete and new slots are disabled |
| The user isn't allowed to add / edit / delete | That button is hidden |
| Remove a slot, then confirm | "Removed: {code} · {day} · {time}" and it leaves the list |
| Remove fails | "Could not remove this slot." (or the server's message) |

## 4. Data loading (Custom hooks: `useTimetable.ts`)

*The code that fetches and saves timetable data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a lecturer's week | Only asks once a lecturer, session and term are picked |
| Loading a room's week | Only asks in Room view, once a room is picked |
| Loading free rooms for a slot | Only asks once a weekday and time slot are picked |
| Creating, editing or removing a slot | Saves to the server, then refreshes the calendar and the records list |

## 5. Server requests (API calls: `lib/api/academic/timetable.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for a timetable | The request includes the lecturer / room, session and term |
| Booking a slot | Sends the weekday, time slot, room, batches and online URL |
| The server sends back nothing | The calendar shows empty instead of crashing |
| A clash or other server error | The server's message is passed back to the pop-up |
