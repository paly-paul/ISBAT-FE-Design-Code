# Lecturer View: Unit Test Cases

**Page:** Academic → Timetable → Lecturer View

The Lecturer View page ("Lecturer Timetable View") shows one lecturer's weekly classes for a session
and term, across every batch time, with their total teaching hours. It can be downloaded as a PDF.
Nothing can be changed here.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

**†** = the app doesn't do this yet. The row describes what should happen once it is fixed.

---

## 1. Small calculations (Utility functions)

*This page uses the shared timetable helpers, which are covered in the Schedule Timetable doc.*

## 2. The forms and pop-ups (Components)

*This page has no pop-ups. The weekly grid is tested here.*

### Weekly grid (`TimetableMatrix`)

| Test | What should happen |
|---|---|
| Columns | Every batch time's slots, each with its batch time's name and hours |
| Rows | Monday to Saturday, with no day greyed out |
| A slot has a class | A card shows the unit code, name, batches and room |
| Two classes in one slot | Both cards are shown |
| A class has more students than the room holds | The card shows an **Over Cap** tag |
| A slot is empty | A dash is shown, and it can't be clicked |

## 3. The whole page (Page: `app/academic/timetable-lecturer/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Lecturer Timetable View", the current session and Term 1 picked, and "Pick a session, term and lecturer, then Generate." |
| Session list | Every session, not only the current and next |
| No session picked | The lecturer list says "Pick a session first" and is disabled |
| No lecturers planned | "No lecturers planned this term" |
| The lecturers can't be loaded † | Says so with the reason, not "No lecturers planned this term" |
| Change the session or term | The picked lecturer is cleared |
| Session or lecturer missing | "Generate" is disabled |
| Click Generate | "Loading the timetable…", then the grid, the number of sessions and "{n} hrs this term" |
| Change a filter after Generate | The grid stays as it was until Generate is clicked again |
| Click Generate again with the same choices † | The timetable is loaded again, so new changes show |
| The lecturer has nothing scheduled | "{name} has nothing scheduled this term. Total load: 0 hrs." |
| Loading fails | The server's reason shows in red |
| Click Generate again after it failed † | It tries again |
| The user is allowed to export | "Export PDF" is shown, and disabled until a timetable is shown |
| Click Export PDF | Downloads the timetable on screen, even if the filters were changed since |
| The download fails, or there is nothing to download | The server's reason shows, and no file is saved |
| The user isn't allowed to export | No Export PDF button |

## 4. Data loading (Custom hooks: `useTimetable.ts`)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading the lecturer list | Only asks once a session is picked; lecturers without a name are left out |
| Loading the timetable | Only asks after Generate, with the lecturer, session and term |

## 5. Server requests (API calls: `lib/api/academic/timetable.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for a lecturer's timetable | Includes the lecturer, session and term |
| Downloading the PDF | Includes the lecturer, session and term |
| The server returns an error | The message is passed back to the page |
