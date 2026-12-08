# Batch Management: Unit Test Cases

**Page:** Academic → Academic Core → Batch Management

The Batch Management page lists every batch (a group of students on one programme, intake and
batch time, e.g. "BIT-20272-D"), and lets staff create, view, edit and delete batches.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Show a date | `2024-02-12T00:00:00` is shown as **12 Feb 2024** |
| Show an empty date | Shown as **—** |
| Show an invalid date | The original text is shown as it is |
| Work out a semester label from its number | 1 → **Year 1 - Semester 1**, 2 → **Year 1 - Semester 2**, 3 → **Year 2 - Semester 1** |
| A row has a semester name | The name is shown instead of the worked-out label |
| Two filter options have the same name | Each gets a short ID after it so they can be told apart |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Create / Edit Batch form (`BatchFormModal`)

| Test | What should happen |
|---|---|
| Open "Create Batch" | An empty form opens |
| Open "Edit" | The form opens filled with the batch's saved details |
| Edit a batch | Intake, Programme, Semester and Batch Time are locked |
| Click Save with nothing picked | "Please select a Programme", "Please select an Intake", "Please select a Semester", "Please select a Specialization", "Please select a Batch Time", "Please select a Batch In-Charge" |
| No intake is set as current | "No intake is set as the current intake. Set one in Intake Master first." |
| The intake has no month or financial year | "This intake has no month or financial year set. Update it in Intake Master first." |
| Start date too early for the intake | "Start date can't be before {date} for this intake" |
| End date before the start date | "End date must be after the start date" |
| Clear a saved start or end date | "A saved start/end date can't be removed. Pick a new date instead." |
| Edit a batch that has already ended | "This batch has ended. Extend the end date to a date after today to save." |
| Same programme, intake and batch time already exists | "A batch already exists for this programme, intake and batch time combination." |
| Fill everything correctly and Save | "Batch Added!" (or "Batch Updated!") message |
| Saving is in progress | The button can't be clicked again |
| Click Cancel or ✕ | The form closes and nothing is saved |
| Click outside the form | The form stays open |

### View Batch pop-up (`ViewBatchModal`)

| Test | What should happen |
|---|---|
| Open "View" | Shows the batch's details |
| A value isn't set | Shown as **—** |

## 3. The whole page (Page: `app/academic/batch-management/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Batch Management" and the list of batches are shown |
| The list loads | Each row shows the batch code, programme (name with code), semester, specialization, batch time, in-charge, programme head and status |
| Pick a campus or intake | Only that campus's / intake's batches are listed |
| Search with just 1 letter | Nothing happens yet (needs at least 2) |
| Type a search quickly | Only one request is sent, after the user stops typing |
| Use a column filter (e.g. Status) | Only matching batches are listed |
| The list fails to load | "Couldn't load batches" with a Retry button |
| The user isn't allowed to add / edit / delete | That button is hidden |
| Delete, then Cancel | Nothing is deleted |
| Delete, then confirm | "Batch deleted successfully", and the row disappears |
| Delete fails | "Failed to delete batch" (or the server's message) |

## 4. Data loading (Custom hooks: `useBatches.ts`)

*The code that fetches and saves batch data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of batches | Asks the server for the right page, search, campus, intake and filters |
| Opening a pop-up for a batch | Loads only that batch, and only once the pop-up is open |
| Creating, editing or deleting | Saves to the server, then refreshes the list |

## 5. Server requests (API calls: `lib/api/academic/batch.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the batch list | The request includes the page, search and filters, and leaves out empty ones |
| Filter on "None" programme head | Sends the "no programme head" flag instead of an ID |
| The server sends back nothing | The page shows an empty list instead of crashing |
| Creating, editing or deleting | Sent to the right address; any server error is passed back to the page |
