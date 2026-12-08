# Batch View: Unit Test Cases

**Page:** Academic → Timetable → Batch View

The Batch View page ("Batch-wise Timetable View") shows one batch's weekly classes for a session
and term, so staff can check for gaps and overlaps. It can be exported as a PDF.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions: `components/timetable/ttShared.tsx`)

*The shared timetable helpers are covered in the Schedule Timetable tests. The ones this page leans
on:*

| Test | What should happen |
|---|---|
| Badge colour for a shift | Weekend → amber, Evening → purple, Day → blue, others → grey |
| Days hint for a Day batch | **Mon–Fri** |

## 2. The forms and pop-ups (Components)

*This page has no pop-ups. The weekly grid (`TimetableMatrix`) is tested here.*

### Weekly grid (`TimetableMatrix`)

| Test | What should happen |
|---|---|
| A slot has a class | A card shows the unit code, name, lecturer and room |
| A Day batch on Saturday | The row is greyed out: "Saturday — not applicable (Day programme)" |
| A slot is over room capacity | The card shows an **Over Cap** tag |

## 3. The whole page (Page: `app/academic/timetable-batch/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Batch-wise Timetable View" and "Pick a session and batch, then Generate." |
| No session picked | The batch list says "Pick a session first" and is disabled |
| No batches for the session | "No batches for this session" |
| Session or batch missing | "Generate" is disabled |
| Click Generate | "Loading the timetable…", then the grid, "{n} students enrolled" and the shift badge |
| The batch has no classes | "No classes scheduled for {batch} this term." |
| Loading fails | "Could not load this timetable." (or the server's message) |
| Click Reload | The timetable is fetched again |
| Coverage | Shows "Not available yet" (needs a backend API) |
| The user is allowed to export | "Export PDF" is shown; disabled until a timetable is generated |
| The user isn't allowed to export | No Export PDF button |

## 4. Data loading (Custom hooks: `useTimetable.ts`)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading the batch list | Only asks once a session is picked |
| Loading the timetable | Only asks after Generate, with the batch, session and term |

## 5. Server requests (API calls: `lib/api/academic/timetable.ts`, `batch.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for a batch's timetable | The request includes the batch, session and term |
| The server sends back nothing | "No classes scheduled" is shown instead of crashing |
| The server returns an error | The message is passed back to the page |
