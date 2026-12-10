# Proc GL Accounts: Unit Test Cases

**Page:** Configuration → Finance → Proc GL Accounts

Staff keep the general ledger accounts used for procurement postings. Ledgers and Other Ledgers can be
linked to them.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and show values.*

| Test | What should happen |
|---|---|
| Status | 1 is Inactive, 2 is Active |
| Account type | 1 Asset, 2 Liability, 3 Equity, 4 Revenue, 5 Expense; anything else "—" |

## 2. The forms and pop-ups (Components)

### Add and edit form (`ProcGlAccountFormModal`)

| Test | What should happen |
|---|---|
| Closed | Nothing is shown |
| Open it to add | Title "Add GL Account"; fields blank, Status Active, not blocked |
| Open it to edit | Title "Edit GL Account"; the saved details are filled in |
| While the record loads | "Loading GL account details…" |
| The record fails to load | "Couldn't Load GL Account" with the server's message, or "Failed to load GL account details."; closing it closes the form |
| Click Save with nothing filled in | "Short Code is required", "Account Name is required", "Account Type is required"; the form scrolls to the first one |
| Only spaces typed in a required field | Counts as empty |
| Fix a field that has an error | Its error clears straight away |
| Account Type list | Asset, Liability, Equity, Revenue, Expense |
| "Block this GL account from use" | Can be ticked and unticked |
| Save a new one | Sends the short code, name, account type (as its number), status and blocked |
| Save an edit | The same details, sent for the GL account being edited |
| While saving | The button reads "Adding…" (or "Updating…") and can't be clicked |
| Adding succeeds | "GL Account Added!" pop-up; closing it closes the form |
| Editing succeeds | "GL Account Updated!" pop-up, "Your changes have been saved successfully." |
| Saving fails | "Couldn't Add GL Account" or "Couldn't Update GL Account" with the server's message, or "Failed to add/update GL account. Please try again." |
| Close the failure pop-up | Back to the form with everything still typed in |
| Click Cancel or ✕ | The form closes and nothing is sent |
| Click outside the form | The form stays open |

### Details pop-up (`ViewProcGlAccountModal`)

| Test | What should happen |
|---|---|
| Open it | Every field, with the account type as a word |
| While the record loads | "Loading GL account details…" |
| The record fails to load | "Couldn't Load GL Account" with the server's message, or "Failed to load GL account details." |
| Click Edit | The details close and the edit form opens for the same record |
| No `edit` permission | No Edit button |
| Click Close or ✕ | The pop-up closes |

## 3. The whole page (Page: `app/finance/proc-gl-accounts/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they search, add, edit or delete.*

### The list

| Test | What should happen |
|---|---|
| Open the page | Title "Proc GL Account Master" and the GL accounts table |
| While it loads | A loading row |
| Columns | Short Code, Account Name, Type, Status, Blocked |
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
| User has every permission | "Add GL Account" button; each row's Actions has View, Edit and Delete |
| No `add` permission | No "Add GL Account" button |
| No `edit` permission | No Edit in Actions |
| No `delete` permission | No Delete in Actions |

### Deleting

| Test | What should happen |
|---|---|
| Click Delete on a row | "Delete {account name}?" and "This will permanently delete this GL account. This can't be undone." |
| Click Cancel, or outside the box | The box closes and nothing is deleted |
| Confirm the delete | The GL account is sent for deletion; the button reads "Deleting…" and can't be clicked |
| Delete succeeds | "GL account deleted successfully" message and the box closes |
| Delete fails | The server's message, or "Failed to delete GL account"; the box stays open |

## 4. Data loading (Custom hooks: `hooks/finance/useProcGlAccounts.ts`)

*What each data hook loads, when it is allowed to run, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| The list (`useProcGlAccounts`) | Loads once and is kept until something changes |
| One record (`useProcGlAccount`) | Loads only when its pop-up is open and a record is picked |
| Dropdown list (`useProcGlAccountsDropdown`) | Loads only when asked for, then is kept |
| Add, edit or delete | Each refreshes the list; an edit also refreshes that record |
| A save or delete fails | Nothing is refreshed |

## 5. Server requests (API calls: `lib/api/finance/procGlAccount.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Load the list (`getProcGlAccounts`) | GET `/api/v1/finance/proc-gl-accounts?page=1&pageSize=1000` |
| The server sends nothing back | An empty list |
| Load one (`getProcGlAccountById`) | GET `/api/v1/finance/proc-gl-accounts/{guid}` |
| Add (`createProcGlAccount`) | POST `/api/v1/finance/proc-gl-accounts` with the details |
| Edit (`updateProcGlAccount`) | PUT `/api/v1/finance/proc-gl-accounts/{guid}` with the details |
| Delete (`deleteProcGlAccount`) | DELETE `/api/v1/finance/proc-gl-accounts/{guid}` |
| Dropdown list | GET `/api/v1/finance/proc-gl-accounts/dropdown` |
| The server returns an error | The error's message is passed back to the page |

---

## Please check

*What the page does today that looks wrong. The tests will record it as it is unless you say otherwise.*

- If the list can't be loaded, the page says nothing and the table looks empty.
- Short Code isn't changed to capitals here, unlike most of the other finance pages.
- Spaces typed at the start or end of a text field are saved with it.
