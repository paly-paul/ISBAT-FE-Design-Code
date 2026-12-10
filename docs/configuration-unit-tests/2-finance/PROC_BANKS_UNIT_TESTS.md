# Proc Banks: Unit Test Cases

**Page:** Configuration → Finance → Proc Banks

Staff keep the banks used for procurement payments and reconciliation. A bank can be blocked so it
can't be used.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and show values.*

| Test | What should happen |
|---|---|
| Status | 1 is Inactive, 2 is Active |

## 2. The forms and pop-ups (Components)

### Add and edit form (`ProcBankFormModal`)

| Test | What should happen |
|---|---|
| Closed | Nothing is shown |
| Open it to add | Title "Add Bank"; fields blank, Status Active, not blocked |
| Open it to edit | Title "Edit Bank"; the saved details are filled in |
| While the record loads | "Loading bank details…" |
| The record fails to load | "Couldn't Load Bank" with the server's message, or "Failed to load bank details."; closing it closes the form |
| Click Save with nothing filled in | "Short Code is required", "Bank Name is required", "Company Code is required", "Branch Code is required", "Account Code is required"; the form scrolls to the first one |
| Only spaces typed in a required field | Counts as empty |
| Fix a field that has an error | Its error clears straight away |
| Type a short code in small letters | It becomes capitals |
| Currency list | Optional; each reads "{code} — {name}" |
| "Block this bank from use" | Can be ticked and unticked |
| Save a new one | Sends every field, with company and branch code as numbers; no currency is sent as empty |
| Save an edit | The same details, sent for the bank being edited |
| While saving | The button reads "Adding…" (or "Updating…") and can't be clicked |
| Adding succeeds | "Bank Added!" pop-up; closing it closes the form |
| Editing succeeds | "Bank Updated!" pop-up, "Your changes have been saved successfully." |
| Saving fails | "Couldn't Add Bank" or "Couldn't Update Bank" with the server's message, or "Failed to add/update bank. Please try again." |
| Close the failure pop-up | Back to the form with everything still typed in |
| Click Cancel or ✕ | The form closes and nothing is sent |
| Click outside the form | The form stays open |

### Details pop-up (`ViewProcBankModal`)

| Test | What should happen |
|---|---|
| Open it | Every field; currency shows its name, or "—" when there isn't one |
| While the record loads | "Loading bank details…" |
| The record fails to load | "Couldn't Load Bank" with the server's message, or "Failed to load bank details." |
| Click Edit | The details close and the edit form opens for the same record |
| No `edit` permission | No Edit button |
| Click Close or ✕ | The pop-up closes |

## 3. The whole page (Page: `app/finance/proc-banks/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they search, add, edit or delete.*

### The list

| Test | What should happen |
|---|---|
| Open the page | Title "Proc Bank Master" and the procurement banks table |
| While it loads | A loading row |
| Columns | Short Code, Bank Name, Company Code, Branch Code, Account Code, Status, Blocked |
| Status | Green "Active" badge for status 2; anything else is "Inactive" |
| Blocked | "Blocked" or "No" |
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

## 4. Data loading (Custom hooks: `hooks/finance/useProcBanks.ts`)

*What each data hook loads, when it is allowed to run, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| The list (`useProcBanks`) | Loads once and is kept until something changes |
| One record (`useProcBank`) | Loads only when its pop-up is open and a record is picked |
| Active banks for dropdowns (`useActiveProcBankDropdown`) | Only the active ones |
| Every bank for dropdowns (`useAllProcBankDropdown`) | Active and inactive |
| Add, edit or delete | Each refreshes the list; an edit also refreshes that record |
| A save or delete fails | Nothing is refreshed |

## 5. Server requests (API calls: `lib/api/finance/procBank.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Load the list (`getProcBanks`) | GET `/api/v1/finance/proc-banks?page=1&pageSize=1000` |
| The server sends nothing back | An empty list |
| Load one (`getProcBankById`) | GET `/api/v1/finance/proc-banks/{guid}` |
| Add (`createProcBank`) | POST `/api/v1/finance/proc-banks` with the details |
| Edit (`updateProcBank`) | PUT `/api/v1/finance/proc-banks/{guid}` with the details |
| Delete (`deleteProcBank`) | DELETE `/api/v1/finance/proc-banks/{guid}` |
| Dropdown list | GET `/api/v1/finance/proc-banks/dropdown`, with `?activeOnly=true` for only the active ones |
| The server returns an error | The error's message is passed back to the page |

---

## Please check

*What the page does today that looks wrong. The tests will record it as it is unless you say otherwise.*

- If the list can't be loaded, the page says nothing and the table looks empty.
- A company or branch code that isn't a number is saved as 0, with no warning.
- The pop-ups say "Bank", the same as the Banks page, not "Proc Bank".
- Short Code has no length limit here; on the Banks page it's 10.
- Spaces typed at the start or end of a text field are saved with it.
