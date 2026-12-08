# Lecturer View: Unit Test Cases

**Page:** Academic → Timetable → Lecturer View

The Lecturer View page ("Lecturer Timetable View") shows one lecturer's weekly schedule for a
session and term, across every shift, with their total teaching load. It can be exported as a PDF.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions: `components/timetable/ttShared.tsx`)

*The shared timetable helpers are covered in the Schedule Timetable tests. The ones this page leans
on:*

| Test | What should happen |
|---|---|
| A slot over room capacity | The card shows an **Over Cap** tag |
| Show a slot's batches | Batches A, A and B are shown as **A + B** |

## 2. The forms and pop-ups (Components)

*This page has no pop-ups. The weekly grid (`TimetableMatrix`) is tested here.*

### Weekly grid (`TimetableMatrix`)

| Test | What should happen |
|---|---|
| A slot has a class | A card shows the unit code, name, batches and room |
| A slot is empty | A dash is shown |
| Several shifts | Every shift's time slots are shown as columns |

## 3. The whole page (Page: `app/academic/timetable-lecturer/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Lecturer Timetable View" and the message "Pick a session, term and lecturer, then Generate." |
| No session picked | The lecturer list says "Pick a session first" and is disabled |
| No lecturers planned | "No lecturers planned this term" |
| Change the session or term | The picked lecturer is cleared |
| Session or lecturer missing | "Generate" is disabled |
| Click Generate | "Loading the timetable…", then the grid and "{n} hrs this term" |
| The lecturer has nothing scheduled | "{name} has nothing scheduled this term. Total load: 0 hrs." |
| Loading fails | "Could not load this timetable." (or the server's message) |
| The user is allowed to export | "Export PDF" is shown; disabled until a timetable is generated |
| The user isn't allowed to export | No Export PDF button |

## 4. Data loading (Custom hooks: `useTimetable.ts`)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading the lecturer list | Only asks once a session is picked |
| Loading the timetable | Only asks after Generate, with the lecturer, session and term |

## 5. Server requests (API calls: `lib/api/academic/timetable.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for a lecturer's timetable | The request includes the lecturer, session and term |
| The server sends back nothing | "Nothing scheduled" is shown instead of crashing |
| The server returns an error | The message is passed back to the page |
