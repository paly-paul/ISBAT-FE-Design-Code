# Bank Branches: Unit Test Cases

**Page:** Configuration → Finance → Bank Branches

Staff keep the branches of each bank, with their sort codes.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and show values.*

| Test | What should happen |
|---|---|
| Status | 1 is Inactive, 2 is Active |
| Bank name shown for a branch | Found from the bank list; if it isn't there, the bank's id is shown |

## 2. The forms and pop-ups (Components)

### Add and edit form (`BankBranchFormModal`)

| Test | What should happen |
|---|---|
| Closed | Nothing is shown |
| Open it to add | Title "Add Bank Branch"; fields blank, Status Active |
| Open it to edit | Title "Edit Bank Branch"; the saved details are filled in |
| While the record loads | "Loading bank branch details…" |
| The record fails to load | "Couldn't Load Bank Branch" with the server's message, or "Failed to load bank branch details."; closing it closes the form |
| Click Save with nothing filled in | "Bank is required", "Short Code is required", "Branch Name is required", "Sort Code is required"; the form scrolls to the first one |
| Only spaces typed in a required field | Counts as empty |
| Fix a field that has an error | Its error clears straight away |
| Bank list | Each reads "{code} — {name}" |
| Type a short code or sort code in small letters | It becomes capitals |
| Long text | Short Code and Sort Code stop at 10 characters, Branch Name at 100 |
| Company Code and Branch Code | Optional numbers |
| Save a new one | Sends the bank, short code, branch name, sort code, company code, branch code and status; a blank company or branch code is sent as empty |
| Save an edit | The same details, sent for the bank branch being edited |
| While saving | The button reads "Adding…" (or "Updating…") and can't be clicked |
| Adding succeeds | "Bank Branch Added!" pop-up; closing it closes the form |
| Editing succeeds | "Bank Branch Updated!" pop-up, "Your changes have been saved successfully." |
| Saving fails | "Couldn't Add Bank Branch" or "Couldn't Update Bank Branch" with the server's message, or "Failed to add/update bank branch. Please try again." |
| Close the failure pop-up | Back to the form with everything still typed in |
| Click Cancel or ✕ | The form closes and nothing is sent |
| Click outside the form | The form stays open |

### Details pop-up (`ViewBankBranchModal`)

| Test | What should happen |
|---|---|
| Open it | Every field of the branch, with its bank's name |
| While the record loads | "Loading bank branch details…" |
| The record fails to load | "Couldn't Load Bank Branch" with the server's message, or "Failed to load bank branch details." |
| Click Edit | The details close and the edit form opens for the same record |
| No `edit` permission | No Edit button |
| Click Close or ✕ | The pop-up closes |

## 3. The whole page (Page: `app/finance/bank-branches/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they search, add, edit or delete.*

### The list

| Test | What should happen |
|---|---|
| Open the page | Title "Bank Branch Master" and the bank branches table |
| While it loads | A loading row |
| Columns | Short Code, Branch Name, Bank, Sort Code, Status |
| Status | Green "Active" badge for status 2; anything else is "Inactive" |
| Nothing saved yet | The empty message, with no Clear filters button |
| More than 10 rows | Page buttons, 10 per page |
| The list fails to load | No error is shown: the table looks empty (see Please check, below) |

### Searching

| Test | What should happen |
|---|---|
| Type 1 character | Nothing changes: every row still shows |
| Type 2 or more characters | Only rows whose short code, branch name or bank name contains the text, in any case; spaces around it are ignored |
| The suggestion list | At most 8 matches |
| Pick a suggestion | Its details open and the search box clears |
| Nothing matches | The empty message with a Clear filters button |
| Click Clear filters | The search clears and every row is back |

### Permissions and buttons

| Test | What should happen |
|---|---|
| User has every permission | "Add Bank Branch" button; each row's Actions has View, Edit and Delete |
| No `add` permission | No "Add Bank Branch" button |
| No `edit` permission | No Edit in Actions |
| No `delete` permission | No Delete in Actions |

### Deleting

| Test | What should happen |
|---|---|
| Click Delete on a row | "Delete {branch name}?" and "This will permanently delete this bank branch. This can't be undone." |
| Click Cancel, or outside the box | The box closes and nothing is deleted |
| Confirm the delete | The bank branch is sent for deletion; the button reads "Deleting…" and can't be clicked |
| Delete succeeds | "Bank branch deleted successfully" message and the box closes |
| Delete fails | The server's message, or "Failed to delete bank branch"; the box stays open |

## 4. Data loading (Custom hooks: `hooks/finance/useBankBranches.ts`)

*What each data hook loads, when it is allowed to run, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| The list (`useBankBranches`) | Loads once and is kept until something changes |
| One record (`useBankBranch`) | Loads only when its pop-up is open and a record is picked |
| Add, edit or delete | Each refreshes the list; an edit also refreshes that record |
| A save or delete fails | Nothing is refreshed |

## 5. Server requests (API calls: `lib/api/finance/bankBranch.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Load the list (`getBankBranches`) | GET `/api/v1/finance/bank-branches?page=1&pageSize=1000` |
| The server sends nothing back | An empty list |
| Load one (`getBankBranchById`) | GET `/api/v1/finance/bank-branches/{guid}` |
| Add (`createBankBranch`) | POST `/api/v1/finance/bank-branches` with the details |
| Edit (`updateBankBranch`) | PUT `/api/v1/finance/bank-branches/{guid}` with the details |
| Delete (`deleteBankBranch`) | DELETE `/api/v1/finance/bank-branches/{guid}` |
| The server returns an error | The error's message is passed back to the page |

---

## Please check

*What the page does today that looks wrong. The tests will record it as it is unless you say otherwise.*

- If the list can't be loaded, the page says nothing and the table looks empty.
- If the bank list can't be loaded, the Bank column shows a long id instead of a name.
- Spaces typed at the start or end of a text field are saved with it.
