# Receipt Books: Unit Test Cases

**Page:** Configuration → Finance → Receipt Books

Staff set up the numbered receipt books used when taking cash, bank and online payments. Once a book
is added, its code, prefix and numbers are fixed; only its status, category, copy and book category
can be changed.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and show values.*

| Test | What should happen |
|---|---|
| Status | 0 is Inactive, 1 is Active |
| Category | 0 is Cash, 1 is Bank, 2 is Online |
| Book category | 1 is A, 2 is B |

## 2. The forms and pop-ups (Components)

### Add and edit form (`ReceiptBookFormModal`)

| Test | What should happen |
|---|---|
| Closed | Nothing is shown |
| Open it to add | Title "Add Receipt Book"; fields blank, Status Active, Category Cash |
| Open it to edit | Title "Edit Receipt Book"; filled in from the row, with nothing loaded from the server |
| Book Code, Prefix, numbers and Count while editing | Shown but locked; the numbers read "{start} — {end}", with "—" when there's no end or count |
| Open it to edit with no book picked | Nothing is shown |
| Click Save with nothing filled in | "Book Code is required", "Start No. must be greater than 0", "Count must be greater than 0"; the form scrolls to the first one |
| Start No. or Count of 0 or less | The same "greater than 0" error |
| Saving an edit | None of these are checked, as those fields are locked |
| Fix a field that has an error | Its error clears straight away |
| Type a code or prefix in small letters | It becomes capitals |
| Long text | Book Code stops at 50 characters, Prefix at 10 |
| Lists | Status: Active, Inactive. Category: Cash, Bank, Online. Book Category: A, B |
| Save a new one | Sends the code, start number, prefix, count, status, category, copy and book category; a blank copy or book category is sent as empty |
| Save an edit | Sends only the status, category, copy and book category |
| While saving | The button reads "Adding…" (or "Updating…") and can't be clicked |
| Adding succeeds | "Receipt Book Added!" pop-up; closing it closes the form |
| Editing succeeds | "Receipt Book Updated!" pop-up, "Your changes have been saved successfully." |
| Saving fails | "Couldn't Add Receipt Book" or "Couldn't Update Receipt Book" with the server's message, or "Failed to add/update receipt book. Please try again." |
| Close the failure pop-up | Back to the form with everything still typed in |
| Click Cancel or ✕ | The form closes and nothing is sent |
| Click outside the form | The form stays open |

### Details pop-up (`ViewReceiptBookModal`)

| Test | What should happen |
|---|---|
| Open it | Book Code, Prefix, Start — End No., Current Receipt, Count, Category, Book Category, Copy, Status; blanks show "—" |
| Click Edit | The details close and the edit form opens for the same record |
| No `edit` permission | No Edit button |
| Click Close or ✕ | The pop-up closes |

## 3. The whole page (Page: `app/finance/receipt-books/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they search, add, edit or delete.*

### The list

| Test | What should happen |
|---|---|
| Open the page | Title "Receipt Book Master" and the receipt books table |
| While it loads | A loading row |
| Columns | Book Code, Prefix, Start — End No., Current Receipt, Count, Category, Book Category, Copy, Status |
| Status | Green "Active" badge, or grey "Inactive" |
| No prefix | "—" |
| Nothing saved yet | The empty message, with no Clear filters button |
| More than 10 rows | Page buttons, 10 per page |
| The list fails to load | No error is shown: the table looks empty (see Please check, below) |

### Searching

| Test | What should happen |
|---|---|
| Type 1 character | Nothing changes: every row still shows |
| Type 2 or more characters | Only rows whose book code or prefix contains the text, in any case; spaces around it are ignored |
| The suggestion list | At most 8 matches |
| Pick a suggestion | Its details open and the search box clears |
| Nothing matches | The empty message with a Clear filters button |
| Click Clear filters | The search clears and every row is back |

### Permissions and buttons

| Test | What should happen |
|---|---|
| User has every permission | "Add Receipt Book" button; each row's Actions has View, Edit and Delete |
| No `add` permission | No "Add Receipt Book" button |
| No `edit` permission | No Edit in Actions |
| No `delete` permission | No Delete in Actions |

### Deleting

| Test | What should happen |
|---|---|
| Click Delete on a row | "Delete {book code}?" and "This will permanently delete this receipt book. This can't be undone." |
| Click Cancel, or outside the box | The box closes and nothing is deleted |
| Confirm the delete | The receipt book is sent for deletion; the button reads "Deleting…" and can't be clicked |
| Delete succeeds | "Receipt book deleted successfully" message and the box closes |
| Delete fails | The server's message, or "Failed to delete receipt book"; the box stays open |

## 4. Data loading (Custom hooks: `hooks/finance/useReceiptBooks.ts`)

*What each data hook loads, when it is allowed to run, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| The list (`useReceiptBooks`) | Loads once and is kept until something changes |
| One record (`useReceiptBook`) | Loads only when asked for with a book id (this page doesn't use it) |
| Dropdown list (`useReceiptBookDropdown`) | Loads only when asked for, then is kept |
| Add, edit or delete | Each refreshes the list and the dropdown |
| A save or delete fails | Nothing is refreshed |

## 5. Server requests (API calls: `lib/api/finance/receiptBook.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Load the list (`getReceiptBooks`) | GET `/api/v1/finance/receipt-books?page=1&pageSize=1000` |
| The server sends nothing back | An empty list |
| Load one (`getReceiptBookById`) | GET `/api/v1/finance/receipt-books/by-guid/{guid}` |
| Add (`createReceiptBook`) | POST `/api/v1/finance/receipt-books` with the details |
| Edit (`updateReceiptBook`) | PUT `/api/v1/finance/receipt-books/{guid}` with the details |
| Delete (`deleteReceiptBook`) | DELETE `/api/v1/finance/receipt-books/{guid}` |
| Dropdown list (`getReceiptBookDropdown`) | GET `/api/v1/finance/receipt-books/dropdown` |
| Dropdown with inactive books, or one book category | Adds `includeInactive=true` and `bookCategory={n}` |
| The server returns an error | The error's message is passed back to the page |

---

## Please check

*What the page does today that looks wrong. The tests will record it as it is unless you say otherwise.*

- If the list can't be loaded, the page says nothing and the table looks empty.
- Start No., Count and Copy accept decimals (e.g. 1.5), and Copy accepts a negative number.
- Spaces typed at the start or end of a text field are saved with it.
