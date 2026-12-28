# Bulk Intake Edit: Unit Test Cases

**Page:** Academic → Academic Core → Bulk Intake Edit

The Bulk Intake Edit page ("Bulk Intake Calendar Update") lists the calendar of the current
admission intake's group of intakes, one row per intake and semester. Staff tick several rows and
change their dates in one go.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions inside the page, checked through what the page shows and sends.*

| Test | What should happen |
|---|---|
| Turn a server date into a date-picker value | `2027-02-01T00:00:00` becomes **2027-02-01**; an empty date stays empty |
| Turn a picked date back for the server | **2027-02-01** becomes `2027-02-01T00:00:00` |
| What changed on a row | Only the changed dates are listed, old → new; none when nothing changed |
| A required date left empty | "Semester Start Date is required" (same for semester end and the term 1 and 2 dates) |
| Term 1 end before term 1 start | "Term 1 End Date must be on or after Term 1 Start Date" |
| Term 2, admission, re-entry, resit or final exam dates out of order | The matching "… must be on or after …" error |
| Two dates on the same day | No error |

## 2. The forms and pop-ups (Components)

*Each panel and pop-up inside the page: does it show the right things, and react correctly when the
user types, picks or clicks?*

### Edit Calendar Dates panel

| Test | What should happen |
|---|---|
| No row is ticked | "Select an intake's checkbox below to edit its calendar dates." |
| Tick one row | The panel shows that row's dates |
| Tick two or more rows | Shows the first ticked row's dates, and "You've selected 2 intakes — saving will overwrite the calendar dates for all selected intakes…" |
| Change a date | Only that date is applied to every ticked row; their other dates stay as they were |
| The new date is wrong for a ticked row | The error names the row, e.g. "Intake 20272 Sem 1: …", and how many more have it |
| Rows have been changed | "{n} of {m} selected rows changed" |
| Untick a changed row | Its changes are dropped |
| Nothing has changed | Save Changes can't be clicked |
| Click Reset | Every change is undone and every row is unticked |
| The user isn't allowed to edit | No panel and no tick boxes |

### Confirm Calendar Update pop-up

| Test | What should happen |
|---|---|
| Click Save Changes with valid dates | Lists each changed row with old date → new date |
| Two or more rows are changing | "You're about to overwrite the calendar dates for 2 intakes at once. This can't be undone." |
| Click Confirm & Update | "Updating…"; the pop-up can't be closed or confirmed again until it finishes |
| The save works | "Calendar Updated!" with "Updated 2 calendar entries successfully." |
| The save fails | "Couldn't Update Calendar" with the reason; closing it goes back to the list of changes, all kept |
| Click Cancel or ✕ | The pop-up closes and nothing is saved |

## 3. The whole page (Page: `app/academic/bulk-intake-edit/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | One row per intake and semester, with all its dates |
| Still loading | A loading message |
| Nothing to show | "No data yet" |
| The rows can't be loaded | "Couldn't load the calendar" with the server's reason, e.g. "No admission intake found." |
| The user isn't allowed to view | "No permission to view calendar records" |
| Search for "fall" or "sem 2" | Only rows whose code, description or semester match |
| Tick the box in the heading | Ticks every row that's showing |
| Click Save with a wrong date | The error shows and the pop-up doesn't open |
| Save works | The rows show their new dates, and the changes are cleared |
| Leave the page with unsaved changes | Asks "Discard changes?" first |

## 4. Data loading (Custom hooks: `useCalendarBatch.ts`)

*The code that fetches and saves the calendar data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading the rows | One request; kept while the page is reopened |
| Saving | One request for every changed row; the list is replaced with what the server sends back |
| Intake Master after a save | Its list, View and Edit show the new dates |
| The save fails | The error is passed back; the list is unchanged and nothing is retried |

## 5. Server requests (API calls: `lib/api/academic/intake.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the rows | GET `/api/v1/academic/intakes/calendar-batch` |
| Saving | PATCH `/api/v1/academic/intakes/calendar-batch` with every date of each changed row; unchanged rows aren't sent |
| The server rejects the save | Its message is passed back to the page |
