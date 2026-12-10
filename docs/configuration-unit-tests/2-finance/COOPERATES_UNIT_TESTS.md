# Cooperates: Unit Test Cases

**Page:** Configuration → Finance → Cooperates

Staff keep the list of companies (corporate sponsors) that can be linked to students' fees and
discounts. Each one has just a code and a name.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The page has no helper functions of its own.*

## 2. The forms and pop-ups (Components)

### Add and edit form (`CooperateFormModal`)

| Test | What should happen |
|---|---|
| Closed | Nothing is shown |
| Open it to add | Title "Add Cooperate"; both fields blank |
| Open it to edit | Title "Edit Cooperate"; the saved details are filled in |
| While the record loads | "Loading cooperate details…" |
| The record fails to load | "Couldn't Load Cooperate" with the server's message, or "Failed to load cooperate details."; closing it closes the form |
| Click Save with nothing filled in | "Cooperate Code is required", "Cooperate Name is required"; the form scrolls to the first one |
| Only spaces typed in a required field | Counts as empty |
| Fix a field that has an error | Its error clears straight away |
| Type a code in small letters | It becomes capitals |
| Long text | Code stops at 10 characters, name at 100 |
| A saved code over 10 or name over 100 characters | "Cooperate Code must be 10 characters or fewer" / "Cooperate Name must be 100 characters or fewer" |
| Save a new one | Sends the code and name, with spaces at the ends removed |
| Save an edit | The same details, sent for the cooperate being edited |
| While saving | The button reads "Adding…" (or "Updating…") and can't be clicked |
| Adding succeeds | "Cooperate Added!" pop-up; closing it closes the form |
| Editing succeeds | "Cooperate Updated!" pop-up, "Your changes have been saved successfully." |
| The server says it "already exists" | The message shows under Cooperate Code instead of a pop-up |
| Any other save error | "Couldn't Add Cooperate" or "Couldn't Update Cooperate" with the server's message, or "Failed to add/update cooperate. Please try again." |
| Close the failure pop-up | Back to the form with everything still typed in |
| Click Cancel or ✕ | The form closes and nothing is sent |
| Click outside the form | The form stays open |

### Details pop-up (`ViewCooperateModal`)

| Test | What should happen |
|---|---|
| Open it | Cooperate Code and Cooperate Name |
| While the record loads | "Loading cooperate details…" |
| The record fails to load | "Couldn't Load Cooperate" with the server's message, or "Failed to load cooperate details." |
| Click Edit | The details close and the edit form opens for the same record |
| No `edit` permission | No Edit button |
| Click Close or ✕ | The pop-up closes |

## 3. The whole page (Page: `app/finance/cooperates/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they search, add, edit or delete.*

### The list

| Test | What should happen |
|---|---|
| Open the page | Title "Cooperate Master" and the cooperates table |
| While it loads | A loading row |
| Columns | Cooperate Code (capitals), Cooperate Name |
| Nothing saved yet | The empty message, with no Clear filters button |
| More than 10 rows | Page buttons, 10 per page |
| The list fails to load | No error is shown: the table looks empty (see Please check, below) |

### Searching

| Test | What should happen |
|---|---|
| Type 1 character | Nothing changes: every row still shows |
| Type 2 or more characters | Only rows whose code or name contains the text, in any case; spaces around it are ignored |
| The suggestion list | At most 8 matches |
| Pick a suggestion | Its details open and the search box clears |
| Nothing matches | The empty message with a Clear filters button |
| Click Clear filters | The search clears and every row is back |

### Permissions and buttons

| Test | What should happen |
|---|---|
| User has every permission | "Add Cooperate" button; each row's Actions has View, Edit and Delete |
| No `add` permission | No "Add Cooperate" button |
| No `edit` permission | No Edit in Actions |
| No `delete` permission | No Delete in Actions |

### Deleting

| Test | What should happen |
|---|---|
| Click Delete on a row | "Delete {name}?" and "This will permanently delete this cooperate. This can't be undone." |
| Click Cancel, or outside the box | The box closes and nothing is deleted |
| Confirm the delete | The cooperate is sent for deletion; the button reads "Deleting…" and can't be clicked |
| Delete succeeds | "Cooperate deleted successfully" message and the box closes |
| Delete fails | The server's message, or "Failed to delete cooperate"; the box stays open |

## 4. Data loading (Custom hooks: `hooks/finance/useCooperates.ts`)

*What each data hook loads, when it is allowed to run, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| The list (`useCooperates`) | Loads once and is kept until something changes |
| One record (`useCooperate`) | Loads only when its pop-up is open and a record is picked |
| Dropdown list (`useCooperatesDropdown`) | Loads only when asked for, then is kept |
| Add, edit or delete | Each refreshes the list; an edit also refreshes that record |
| A save or delete fails | Nothing is refreshed |

## 5. Server requests (API calls: `lib/api/finance/cooperate.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Load the list (`getCooperates`) | GET `/api/v1/finance/cooperates?page=1&pageSize=1000` |
| The server sends nothing back | An empty list |
| Load one (`getCooperateById`) | GET `/api/v1/finance/cooperates/{guid}` |
| Add (`createCooperate`) | POST `/api/v1/finance/cooperates` with the details |
| Edit (`updateCooperate`) | PUT `/api/v1/finance/cooperates/{guid}` with the details |
| Delete (`deleteCooperate`) | DELETE `/api/v1/finance/cooperates/{guid}` |
| Dropdown list (`getCooperatesDropdown`) | GET `/api/v1/finance/cooperates/dropdown`, with `?search=` when there is text |
| Dropdown rows named `guid`, `code` and `name` | Read the same as `cooperateGuid`, `cooperateCode` and `cooperateName` |
| The server returns an error | The error's message is passed back to the page |

---

## Please check

*What the page does today that looks wrong. The tests will record it as it is unless you say otherwise.*

- If the list can't be loaded, the page says nothing and the table looks empty.
- Any "already exists" message shows under Cooperate Code, even if it's about the name.
