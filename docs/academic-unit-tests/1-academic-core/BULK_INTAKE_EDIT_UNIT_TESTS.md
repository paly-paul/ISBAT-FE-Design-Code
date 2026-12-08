# Bulk Intake Edit: Unit Test Cases

**Page:** Academic → Academic Core → Bulk Intake Edit

The Bulk Intake Edit page ("Bulk Intake Calendar Update") lists the academic calendar of every
intake and semester, and lets staff tick several rows and change their dates (semester, term,
admission, re-entry, resit and final exam dates) in one go.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and check values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Turn a server date into a date-picker value | `2027-02-01T00:00:00` becomes **2027-02-01** |
| Turn an empty date into a date-picker value | Becomes an empty string |
| A row with no changes | No differences are listed |
| A row with a changed Term 1 End Date | One difference is listed: the old date → the new date |
| Semester start date left empty | Error: "Semester Start Date is required" (same for semester end and term 1/2 start/end) |
| Term 1 end before term 1 start | Error: "Term 1 End Date must be on or after Term 1 Start Date" |
| Term 2, admission, re-entry, resit or final exam dates in the wrong order | The matching "… must be on or after …" error |
| Two dates on the same day | No error |

## 2. The forms and pop-ups (Components)

*Each pop-up and panel tested on its own: does it show the right things, and react correctly when
the user types, picks or clicks?*

### Edit Calendar Dates panel (part of the page)

| Test | What should happen |
|---|---|
| No row is ticked | The panel says "Select an intake's checkbox below to edit its calendar dates." |
| Tick one row | The panel shows that row's dates, ready to edit |
| Tick two or more rows | An amber banner warns that the change will apply to every ticked row |
| Change a date in the panel | The new date is applied to every ticked row |
| Rows have been changed | The footer shows "{n} of {m} selected rows changed" |
| Nothing has changed | "Save Changes" is disabled |
| Click Reset | Every change is undone and the original dates come back |
| The user isn't allowed to edit | The panel isn't shown at all |

### Confirm Calendar Update pop-up (part of the page)

| Test | What should happen |
|---|---|
| Click "Save Changes (n)" with valid dates | "Confirm Calendar Update" opens and lists each change as old date → new date |
| Two or more rows are being changed | A warning that this is a bulk update is shown |
| Click "Confirm & Update" | The button says "Updating…" and can't be clicked again |
| The save works | "Calendar Updated!" with "Updated N calendar entries successfully." |
| The save fails | "Couldn't Update Calendar" with "Save failed. Please try again." (or the server's message); the changes are kept |
| Click Cancel or ✕ | The pop-up closes and nothing is saved |

## 3. The whole page (Page: `app/academic/bulk-intake-edit/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Bulk Intake Calendar Update" and the calendar rows are shown |
| Still loading | A loading message is shown |
| The user isn't allowed to view | "No permission to view calendar records" |
| Search for "fall" | Only rows whose intake code, description or semester match are listed |
| Search for "sem 2" | Only semester 2 rows are listed |
| Click Save with an invalid date | The error shows next to the field and the confirm pop-up doesn't open |
| Save works | The ticked rows show their new dates and the changes are cleared |

## 4. Data loading (Custom hooks: `useCalendarBatch.ts`)

*The code that fetches and saves the calendar data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading the calendar rows | Asks the server for the calendar batch list |
| Saving several rows | Sends all changed rows in one request, then refreshes the list |
| The save fails | The error is passed back to the page; nothing is retried |

## 5. Server requests (API calls: `lib/api/academic/intake.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the calendar rows | Sent to the calendar-batch address |
| Saving changes | Sends only the changed rows, with dates in the format the server expects |
| The server sends back nothing | The page shows an empty list instead of crashing |
| The server rejects the save | The server's error message is passed back to the page |
