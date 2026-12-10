# General Settings: Unit Test Cases

**Page:** Configuration → Finance → General Settings

Staff keep small reference lists used across Finance. Each entry is just a type (e.g. "CCY") and a
condition (e.g. "UGX").

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The page has no helper functions of its own.*

## 2. The forms and pop-ups (Components)

### Add and edit form (`GenSetFormModal`)

| Test | What should happen |
|---|---|
| Closed | Nothing is shown |
| Open it to add | Title "Add General Setting"; both fields blank |
| Open it to edit | Title "Edit General Setting"; the saved details are filled in |
| While the record loads | "Loading general setting details…" |
| The record fails to load | "Couldn't Load General Setting" with the server's message, or "Failed to load general setting details."; closing it closes the form |
| Click Save with nothing filled in | "Type is required", "Condition is required"; the form scrolls to the first one |
| Only spaces typed in a required field | Counts as empty |
| Fix a field that has an error | Its error clears straight away |
| Type the Type in small letters | It becomes capitals |
| Long text | Type stops at 10 characters, Condition at 100 |
| Save a new one | Sends the type and condition |
| Save an edit | The same details, sent for the general setting being edited |
| While saving | The button reads "Adding…" (or "Updating…") and can't be clicked |
| Adding succeeds | "General Setting Added!" pop-up; closing it closes the form |
| Editing succeeds | "General Setting Updated!" pop-up, "Your changes have been saved successfully." |
| Saving fails | "Couldn't Add General Setting" or "Couldn't Update General Setting" with the server's message, or "Failed to add/update general setting. Please try again." |
| Close the failure pop-up | Back to the form with everything still typed in |
| Click Cancel or ✕ | The form closes and nothing is sent |
| Click outside the form | The form stays open |

### Details pop-up (`ViewGenSetModal`)

| Test | What should happen |
|---|---|
| Open it | Type and Condition |
| While the record loads | "Loading general setting details…" |
| The record fails to load | "Couldn't Load General Setting" with the server's message, or "Failed to load general setting details." |
| Click Edit | The details close and the edit form opens for the same record |
| No `edit` permission | No Edit button |
| Click Close or ✕ | The pop-up closes |

## 3. The whole page (Page: `app/finance/gen-sets/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they search, add, edit or delete.*

### The list

| Test | What should happen |
|---|---|
| Open the page | Title "General Settings (GenSets)" and the general settings table |
| While it loads | A loading row |
| Columns | Type (capitals), Condition |
| Nothing saved yet | The empty message, with no Clear filters button |
| More than 10 rows | Page buttons, 10 per page |
| The list fails to load | No error is shown: the table looks empty (see Please check, below) |

### Searching

| Test | What should happen |
|---|---|
| Type 1 character | Nothing changes: every row still shows |
| Type 2 or more characters | Only rows whose type or condition contains the text, in any case; spaces around it are ignored |
| The suggestion list | At most 8 matches |
| Pick a suggestion | Its details open and the search box clears |
| Nothing matches | The empty message with a Clear filters button |
| Click Clear filters | The search clears and every row is back |

### Permissions and buttons

| Test | What should happen |
|---|---|
| User has every permission | "Add General Setting" button; each row's Actions has View, Edit and Delete |
| No `add` permission | No "Add General Setting" button |
| No `edit` permission | No Edit in Actions |
| No `delete` permission | No Delete in Actions |

### Deleting

| Test | What should happen |
|---|---|
| Click Delete on a row | "Delete {type} — {condition}?" and "This will permanently delete this general setting. This can't be undone." |
| Click Cancel, or outside the box | The box closes and nothing is deleted |
| Confirm the delete | The general setting is sent for deletion; the button reads "Deleting…" and can't be clicked |
| Delete succeeds | "General setting deleted successfully" message and the box closes |
| Delete fails | The server's message, or "Failed to delete general setting"; the box stays open |

## 4. Data loading (Custom hooks: `hooks/finance/useGenSets.ts`)

*What each data hook loads, when it is allowed to run, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| The list (`useGenSets`) | Loads once and is kept until something changes |
| One record (`useGenSet`) | Loads only when its pop-up is open and a record is picked |
| Add, edit or delete | Each refreshes the list; an edit also refreshes that record |
| A save or delete fails | Nothing is refreshed |

## 5. Server requests (API calls: `lib/api/finance/genSet.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Load the list (`getGenSets`) | GET `/api/v1/finance/gen-sets?page=1&pageSize=1000` |
| The server sends nothing back | An empty list |
| Load one (`getGenSetById`) | GET `/api/v1/finance/gen-sets/{guid}` |
| Add (`createGenSet`) | POST `/api/v1/finance/gen-sets` with the details |
| Edit (`updateGenSet`) | PUT `/api/v1/finance/gen-sets/{guid}` with the details |
| Delete (`deleteGenSet`) | DELETE `/api/v1/finance/gen-sets/{guid}` |
| The server returns an error | The error's message is passed back to the page |

---

## Please check

*What the page does today that looks wrong. The tests will record it as it is unless you say otherwise.*

- If the list can't be loaded, the page says nothing and the table looks empty.
- Spaces typed at the start or end of a text field are saved with it.
