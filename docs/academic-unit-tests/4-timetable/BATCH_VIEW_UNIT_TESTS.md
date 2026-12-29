# Batch View: Unit Test Cases

**Page:** Academic → Timetable → Batch View

The Batch View page ("Batch-wise Timetable View") shows one batch's weekly classes for a session and
one or both terms, so staff can check for gaps and overlaps. It can be downloaded as a PDF or Excel
file. Nothing can be changed here.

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
| Columns | Only the time slots of the batch times this batch's classes use |
| A slot has a class | A card shows the unit code, name, lecturer and room |
| A class has more students than the room holds | The card shows an **Over Cap** tag |
| A slot is empty | A dash is shown, and it can't be clicked |
| A Day batch on Saturday | The row is greyed out: "Saturday — not applicable (Day programme)" |
| A Day batch that does have a Saturday class † | The class is shown, not hidden behind the greyed row |
| The batch's classes use two batch times | No day is greyed out |

## 3. The whole page (Page: `app/academic/timetable-batch/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Batch-wise Timetable View", the current session and Term 1 picked, and "Pick a session and batch, then Generate." |
| Session list | Every session, not only the current and next |
| No session picked | The batch list says "Pick a session first" and is disabled |
| No batches for the session | "No batches for this session" |
| The batches can't be loaded † | Says so with the reason, not "No batches for this session" |
| Change the session | The picked batch is cleared |
| Turn on "My batches" | Only the batches the user heads are listed, and the picked batch is cleared |
| Session or batch missing | "Generate" is disabled |
| Click Generate | "Loading the timetable…", then the grid, "{n} students enrolled" and the batch time |
| Pick "Both" terms | One grid for Term 1 and one for Term 2; a term with no classes is left out |
| Change a filter after Generate | The grid stays as it was until Generate is clicked again |
| The batch has no classes | "No classes scheduled for {batch} this term." (or "in either term") |
| Loading fails | The server's reason shows in red |
| Click Reload | The timetable is loaded again |
| Click Generate again with the same choices, or after it failed † | The timetable is loaded again |
| Coverage | "Not available yet" (the server has no figures for it) |
| The user is allowed to export | "Export PDF" and "Export Excel" are shown, and disabled until a timetable is shown |
| Click Export PDF or Export Excel | Downloads the timetable on screen in that format |
| The download fails, or there is nothing to download | The server's reason shows, and no file is saved |
| The user isn't allowed to export | No export buttons |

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
| Asking for the batch list | Includes the session, and "my batches" only when it is turned on |
| Asking for a batch's timetable | Includes the batch, session and term; both terms are sent as 3 |
| Downloading | Includes the batch, session, term and the format |
| The server sends back nothing for the batch list | An empty list instead of a crash |
| The server returns an error | The message is passed back to the page |
