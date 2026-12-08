# Intake Master: Unit Test Cases

**Page:** Academic → Academic Core → Intake Master

The Intake Master page lists every intake (e.g. "Fall 2027"), shows which intake is currently
running and which is open for admissions, and lets staff create, view, edit and delete intakes.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Show a date | `2026-02-01` is shown as **01/02/2026** |
| Show an empty or invalid date | Shown as **—** |
| Show a financial year | 2025 is shown as **2025–26** |
| Work out the intake code | 2027 + Spring = **20271**, 2027 + Fall = **20272** |
| Work out the earliest date a semester can start | Spring 2027 → **01-Oct-2026**, Fall 2027 → **01-Jan-2027** |
| Work out the semester length | 01-Feb-2027 to 31-May-2027 = **17 weeks** |
| Semester end date is before the start date | Shows an error |
| Two dates are the same day | No error |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Create / Edit Intake form (`IntakeFormModal`)

| Test | What should happen |
|---|---|
| Open "New Intake" | An empty form opens |
| Open "Edit" | The form opens filled with the intake's saved details |
| Pick year 2027 and Fall | Intake code fills in as **20272** and the description as **Fall 2027** |
| Click Continue with nothing filled in | Every required field shows "… is required", and the form doesn't move on |
| Grievance end date before the start date | Error: "Grievance End Date must be on or after the Grievance Start Date" |
| Semester dates left empty, then Save | Error: "Semester 1 start date is required" (and the other required dates) |
| Semester starts too early | Error: "Semester 1 start date can't be before 01-Oct-2026" |
| Add a semester / remove a semester | The semester list grows or shrinks; the last one can't be removed |
| Fill everything correctly and Save | "Intake Created!" (or "Intake Updated!") message |
| Saving is in progress | The button says "Saving…" and can't be clicked again |
| The server rejects the save | An error message from the server; what the user typed is kept |
| Click Cancel or ✕ | The form closes and nothing is saved |
| Click outside the form | The form stays open |

### View Intake pop-up (`ViewIntakeModal`)

| Test | What should happen |
|---|---|
| Open "View" | Shows the intake's details and its semester dates |
| A value isn't set | Shown as **—** |
| The user is allowed to edit | An **Edit** button is shown |
| The user isn't allowed to edit | No Edit button |

## 3. The whole page (Page: `app/academic/intake-master/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Intake Master" and the list of intakes are shown |
| The list loads | Each row shows the code, description, financial year and dates |
| An intake is the current one | It has a green **Current** badge, and appears in the card at the top |
| No intake is current | The card says "No intake is currently flagged…" |
| Still loading | A loading message is shown |
| No intakes exist | An empty message is shown |
| The user isn't allowed to view | "No permission to view records" |
| The user isn't allowed to add / edit / delete | That button is hidden |
| Search for "fall" | Only intakes matching "fall" are listed |
| Search with just 1 letter | Nothing happens yet (needs at least 2) |
| Filter by financial year or "Current" | Only matching intakes are listed |
| Delete, then Cancel | Nothing is deleted |
| Delete, then confirm | "Intake deleted successfully", and the row disappears |
| Delete a current or in-use intake | An error message explains why it can't be deleted |

## 4. Data loading (Custom hooks: `useIntakes.ts`)

*The code that fetches and saves intake data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of intakes | Asks the server for the right page, search and filters |
| Opening a pop-up for an intake | Loads only that intake, and only once the pop-up is open |
| Finding the current intake | Returns the current intake, or nothing if none is set |
| Creating, editing or deleting | Saves to the server, then refreshes the list |

## 5. Server requests (API calls: `lib/api/academic/intake.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the intake list | The request includes the page, search and filters, and leaves out empty ones |
| The server sends back nothing | The page shows an empty list instead of crashing |
| Creating, editing or deleting | Sent to the right address; any server error is passed back to the page |
