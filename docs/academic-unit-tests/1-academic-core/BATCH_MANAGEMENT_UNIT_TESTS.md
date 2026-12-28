# Batch Management: Unit Test Cases

**Page:** Academic → Academic Core → Batch Management

The Batch Management page lists the batches of one intake (a batch is a group of students on one
programme, intake and batch time, e.g. "BIT-20272-D"), and lets staff create, view, edit and delete
them.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values.*

| Test | What should happen |
|---|---|
| Show a date | `2024-02-12T00:00:00` is shown as **12 Feb 2024**; an empty one as **—** |
| Programme name (`codeName`) | "{code} — {name}"; only one of them if the other is missing |
| Semester name from its number | 1 → **Year 1 - Semester 1**, 3 → **Year 2 - Semester 1**, used only when the row has no name |
| Two filter choices have the same name | Each gets a short ID after it so they can be told apart |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Create / Edit Batch form (`BatchFormModal`)

| Test | What should happen |
|---|---|
| Open "Create Batch" | The current intake is already picked |
| Open the Intake list | Only the current, next and admission intakes, each labelled |
| No programme picked | Semester says "Select a programme first" |
| Open "Edit" | Filled with the batch's details; Intake, Programme, Semester and Batch Time are locked |
| The Status choice | Shown when editing only |
| Click Save with nothing picked | "Please select a Programme", and the same for Semester, Specialization, Batch Time and Batch In-Charge |
| Leave out Programme Head and the dates | Allowed |
| No intake is set as current | "No intake is set as the current intake. Set one in Intake Master first." |
| The intake has no month or financial year | "This intake has no month or financial year set. Update it in Intake Master first." |
| Start date too early for the intake | "Start date can't be before {date} for this intake" |
| End date before the start date | "End date must be after the start date" |
| Clear a saved date | "A saved start date can't be removed. Pick a new date instead." (same for the end date) |
| Edit a batch that has ended | Only the end date can be changed, and it must be after today |
| One of the lists can't be loaded | A line under that field says so, with the reason |
| The same batch already exists | "A batch already exists for this programme, intake and batch time combination." |
| The server rejects one field | Its message is shown under that field |
| Save | "Batch Added!" or "Batch Updated!" |
| Saving is in progress | The button can't be clicked again |
| Click Cancel or ✕ after changing something | Asks "Discard changes?" first |
| Click outside the form | The form stays open |

### View Batch pop-up (`ViewBatchModal`)

| Test | What should happen |
|---|---|
| Open "View" | Code, status, intake, programme, semester, specialization, batch time, dates, in-charge and programme head |
| Dates | Written the same way as in the list, e.g. **12 Feb 2024** |
| A value isn't set | Shown as **—** |
| It can't be loaded | "Couldn't Load Batch" with the reason |

## 3. The whole page (Page: `app/academic/batch-management/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The current admission intake's batches, for all campuses |
| The totals | Total Batches, Total Students and Avg Batch Size for everything that matches, not just this page |
| Each row | Number, code, programme, semester, specialization, batch time, in-charge, programme head, head count, dates and status |
| Pick a campus or intake | Only that campus's or intake's batches; the column filters are cleared |
| Search with 1 letter | Nothing happens yet (needs at least 2) |
| Type a search quickly | One request, after the typing pauses |
| The search is still loading | "Searching…", not "No matches" |
| Pick a search result | Opens View for that batch |
| Use a column filter | Only matching batches; the other filters' choices narrow to match |
| Filter Programme Head by "None" | Batches with no programme head |
| Change page, search or filter | The current rows stay, with "Loading batches…", until the new ones arrive |
| The list can't be loaded | "Couldn't load batches" with a Retry button, and the server's reason |
| The user isn't allowed to add, edit or delete | That button is hidden |
| Create a batch in another intake | The page switches to that intake |
| Click Delete | Asks first, and warns when students are enrolled |
| Confirm the delete | "Batch deleted successfully"; if that was the last row on the page, goes back a page |
| The delete fails | The server's message, or "Failed to delete batch" |

## 4. Data loading (Custom hooks: `useBatches.ts`)

*The code that fetches and saves batch data, tested without the page.*

| Test | What should happen |
|---|---|
| A page of batches | Asks for the right page, search, campus, intake and filters |
| Filter choices | Loaded again whenever the search, campus, intake or a filter changes |
| One batch | Loads only once its pop-up is open |
| Student count | Loads only when a batch is about to be deleted; a batch that isn't listed has 0 |
| Creating, editing or deleting | The batches are loaded again |

## 5. Server requests (API calls: `lib/api/academic/batch.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Batch list | GET `/api/v1/academic/batches` with the page, search, campus, intake and filters; empty ones are left out |
| Filter choices | GET `/api/v1/academic/batches/filter-options` with the same search and filters |
| "None" programme head | Sent as the "no programme head" flag instead of an ID |
| One batch | GET `/api/v1/academic/batches/{batch}` |
| Create, edit, delete | POST `/api/v1/academic/batches`; PUT and DELETE `/api/v1/academic/batches/{batch}` |
| Student count | POST `/api/v1/students/counts-by-batch` with the batch |
| The server sends back nothing | An empty list instead of a crash |
