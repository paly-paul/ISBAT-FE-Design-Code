# Other Ledgers: Unit Test Cases

**Page:** Configuration → Finance → Other Ledgers

Staff keep the list of other fees (ID replacement, transcripts, lateral entry fee and so on) that can
be collected on the Payment Console's Other Payment tab.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and show values.*

| Test | What should happen |
|---|---|
| GL account shown for a ledger | "{code} — {name}" of the linked account |
| The linked account isn't in the list, but there's an old GL number | "GL #{number}" |
| No GL account at all | "—" |

## 2. The forms and pop-ups (Components)

### Add and edit form (`LedgerOtherFormModal`)

| Test | What should happen |
|---|---|
| Closed | Nothing is shown |
| Open it to add | Title "Add Other Ledger"; every field blank |
| Open it to edit | Title "Edit Other Ledger"; the saved details are filled in |
| While the record loads | "Loading other ledger details…" |
| The record fails to load | "Couldn't Load Other Ledger" with the server's message, or "Failed to load other ledger details."; closing it closes the form |
| Click Save with nothing filled in | "Ledger Code is required", "Ledger Name is required"; the form scrolls to the first one |
| Only spaces typed in a required field | Counts as empty |
| Fix a field that has an error | Its error clears straight away |
| Type a code in small letters | It becomes capitals |
| Long text | Code stops at 20 characters, name at 100 |
| GL Account list | Optional; each reads "{code} — {name}" |
| GL Account while editing | A note says leaving it blank clears the existing link |
| A saved code over 20 or name over 100 characters | "Ledger Code must be 20 characters or fewer" / "Ledger Name must be 100 characters or fewer" |
| Save a new one | Sends the code, name and GL account, with spaces at the ends of the code and name removed; no GL account is sent as empty |
| Save an edit | The same details, sent for the other ledger being edited |
| While saving | The button reads "Adding…" (or "Updating…") and can't be clicked |
| Adding succeeds | "Other Ledger Added!" pop-up; closing it closes the form |
| Editing succeeds | "Other Ledger Updated!" pop-up, "Your changes have been saved successfully." |
| Saving fails | "Couldn't Add Other Ledger" or "Couldn't Update Other Ledger" with the server's message, or "Failed to add/update other ledger. Please try again." |
| Close the failure pop-up | Back to the form with everything still typed in |
| Click Cancel or ✕ | The form closes and nothing is sent |
| Click outside the form | The form stays open |

### Details pop-up (`ViewLedgerOtherModal`)

| Test | What should happen |
|---|---|
| Open it | Ledger Code, Ledger Name and GL Account |
| While the record loads | "Loading other ledger details…" |
| The record fails to load | "Couldn't Load Other Ledger" with the server's message, or "Failed to load other ledger details." |
| Click Edit | The details close and the edit form opens for the same record |
| No `edit` permission | No Edit button |
| Click Close or ✕ | The pop-up closes |

## 3. The whole page (Page: `app/finance/ledger-others/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they search, add, edit or delete.*

### The list

| Test | What should happen |
|---|---|
| Open the page | Title "Other Ledgers" and the other ledgers table |
| While it loads | A loading row |
| Columns | Ledger Code, Ledger Name, GL Account |
| Row order | The reverse of the order the server sends |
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
| User has every permission | "Add Other Ledger" button; each row's Actions has View, Edit and Delete |
| No `add` permission | No "Add Other Ledger" button |
| No `edit` permission | No Edit in Actions |
| No `delete` permission | No Delete in Actions |

### Deleting

| Test | What should happen |
|---|---|
| Click Delete on a row | "Delete {name}?" and "This will permanently delete this other ledger. This can't be undone." |
| Click Cancel, or outside the box | The box closes and nothing is deleted |
| Confirm the delete | The other ledger is sent for deletion; the button reads "Deleting…" and can't be clicked |
| Delete succeeds | "Other ledger deleted successfully" message and the box closes |
| Delete fails | The server's message, or "Failed to delete other ledger"; the box stays open |

## 4. Data loading (Custom hooks: `hooks/finance/useLedgerOthersMaster.ts`)

*What each data hook loads, when it is allowed to run, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| The list (`useLedgerOthersList`) | Loads once and is kept until something changes |
| One record (`useLedgerOther`) | Loads only when its pop-up is open and a record is picked |
| Dropdown list (`useLedgerOthersDropdown`) | Loads only when asked for, and again for each search text |
| Add, edit or delete | Each refreshes the list; an edit also refreshes that record |
| A save or delete fails | Nothing is refreshed |

## 5. Server requests (API calls: `lib/api/finance/ledgerOthersMaster.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Load the list (`getLedgerOthersList`) | GET `/api/v1/finance/ledger-others?page=1&pageSize=1000` |
| The server sends nothing back | An empty list |
| Load one (`getLedgerOtherByGuid`) | GET `/api/v1/finance/ledger-others/{guid}` |
| Add (`createLedgerOther`) | POST `/api/v1/finance/ledger-others` with the details |
| Edit (`updateLedgerOther`) | PUT `/api/v1/finance/ledger-others/{guid}` with the details |
| Delete (`deleteLedgerOther`) | DELETE `/api/v1/finance/ledger-others/{guid}` |
| Dropdown list (`getLedgerOthersDropdown`) | GET `/api/v1/finance/ledger-others/dropdown`, with `?search=` when there is text |
| The server returns an error | The error's message is passed back to the page |

---

## Please check

*What the page does today that looks wrong. The tests will record it as it is unless you say otherwise.*

- If the list can't be loaded, the page says nothing and the table looks empty.
