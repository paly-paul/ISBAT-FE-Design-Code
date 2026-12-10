# Banks: Unit Test Cases

**Page:** Configuration → Finance → Banks

Staff keep the list of banks used across Finance.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and show values.*

| Test | What should happen |
|---|---|
| Status | 1 is Inactive, 2 is Active |

## 2. The forms and pop-ups (Components)

### Add and edit form (`BankFormModal`)

| Test | What should happen |
|---|---|
| Closed | Nothing is shown |
| Open it to add | Title "Add Bank"; fields blank, Status Active |
| Open it to edit | Title "Edit Bank"; the saved details are filled in |
| While the record loads | "Loading bank details…" |
| The record fails to load | "Couldn't Load Bank" with the server's message, or "Failed to load bank details."; closing it closes the form |
| Click Save with nothing filled in | "Short Code is required", "Bank Name is required"; the form scrolls to the first one |
| Only spaces typed in a required field | Counts as empty |
| Fix a field that has an error | Its error clears straight away |
| Type a short code in small letters | It becomes capitals |
| Long text | Short Code stops at 10 characters, Bank Name at 100 |
| Company Code and Branch Code | Optional numbers |
| Save a new one | Sends the short code, name, company code, branch code and status; a blank company or branch code is sent as empty |
| Save an edit | The same details, sent for the bank being edited |
| While saving | The button reads "Adding…" (or "Updating…") and can't be clicked |
| Adding succeeds | "Bank Added!" pop-up; closing it closes the form |
| Editing succeeds | "Bank Updated!" pop-up, "Your changes have been saved successfully." |
| Saving fails | "Couldn't Add Bank" or "Couldn't Update Bank" with the server's message, or "Failed to add/update bank. Please try again." |
| Close the failure pop-up | Back to the form with everything still typed in |
| Click Cancel or ✕ | The form closes and nothing is sent |
| Click outside the form | The form stays open |

### Details pop-up (`ViewBankModal`)

| Test | What should happen |
|---|---|
| Open it | Title "View Bank — {code}" with every field |
| While the record loads | "Loading bank details…" |
| The record fails to load | "Couldn't Load Bank" with the server's message, or "Failed to load bank details." |
| Click Edit | The details close and the edit form opens for the same record |
| No `edit` permission | No Edit button |
| Click Close or ✕ | The pop-up closes |

## 3. The whole page (Page: `app/finance/banks/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they search, add, edit or delete.*

### The list

| Test | What should happen |
|---|---|
| Open the page | Title "Bank Master" and the banks table |
| While it loads | A loading row |
| Columns | Short Code, Bank Name, Company Code, Branch Code, Status |
| Status | Green "Active" badge for status 2; anything else is "Inactive" |
| No company or branch code | "—" |
| Nothing saved yet | The empty message, with no Clear filters button |
| More than 10 rows | Page buttons, 10 per page |
| The list fails to load | No error is shown: the table looks empty (see Please check, below) |

### Searching

| Test | What should happen |
|---|---|
| Type 1 character | Nothing changes: every row still shows |
| Type 2 or more characters | Only rows whose short code or name contains the text, in any case; spaces around it are ignored |
| The suggestion list | At most 8 matches |
| Pick a suggestion | Its details open and the search box clears |
| Nothing matches | The empty message with a Clear filters button |
| Click Clear filters | The search clears and every row is back |

### Permissions and buttons

| Test | What should happen |
|---|---|
| User has every permission | "Add Bank" button; each row's Actions has View, Edit and Delete |
| No `add` permission | No "Add Bank" button |
| No `edit` permission | No Edit in Actions |
| No `delete` permission | No Delete in Actions |

### Deleting

| Test | What should happen |
|---|---|
| Click Delete on a row | "Delete {bank name}?" and "This will permanently delete this bank. This can't be undone." |
| Click Cancel, or outside the box | The box closes and nothing is deleted |
| Confirm the delete | The bank is sent for deletion; the button reads "Deleting…" and can't be clicked |
| Delete succeeds | "Bank deleted successfully" message and the box closes |
| Delete fails | The server's message, or "Failed to delete bank"; the box stays open |

## 4. Data loading (Custom hooks: `hooks/finance/useBanks.ts`)

*What each data hook loads, when it is allowed to run, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| The list (`useBanks`) | Loads once and is kept until something changes |
| One record (`useBank`) | Loads only when its pop-up is open and a record is picked |
| Dropdown list (`useBanksDropdown`) | Loads only when asked for, then is kept |
| Add, edit or delete | Each refreshes the list; an edit also refreshes that record |
| A save or delete fails | Nothing is refreshed |

## 5. Server requests (API calls: `lib/api/finance/bank.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Load the list (`getBanks`) | GET `/api/v1/finance/banks?page=1&pageSize=1000` |
| The server sends nothing back | An empty list |
| Load one (`getBankById`) | GET `/api/v1/finance/banks/{guid}` |
| Add (`createBank`) | POST `/api/v1/finance/banks` with the details |
| Edit (`updateBank`) | PUT `/api/v1/finance/banks/{guid}` with the details |
| Delete (`deleteBank`) | DELETE `/api/v1/finance/banks/{guid}` |
| Dropdown list | GET `/api/v1/finance/banks/dropdown` |
| The server returns an error | The error's message is passed back to the page |

---

## Please check

*What the page does today that looks wrong. The tests will record it as it is unless you say otherwise.*

- If the list can't be loaded, the page says nothing and the table looks empty.
- Spaces typed at the start or end of a text field are saved with it.
