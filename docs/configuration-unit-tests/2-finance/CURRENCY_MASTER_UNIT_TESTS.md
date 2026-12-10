# Currency Master: Unit Test Cases

**Page:** Configuration → Finance → Currency Master

Staff keep the list of currencies the system uses and choose which one is the default (base)
currency. The other currencies get their daily rates on the Exchange Rates page.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The page has no helper functions of its own.*

## 2. The forms and pop-ups (Components)

### Add and edit form (`CurrencyFormModal`)

| Test | What should happen |
|---|---|
| Closed | Nothing is shown |
| Open it to add | Title "Add Currency"; both fields blank, "Set as default currency" unticked |
| Open it to edit | Title "Edit Currency"; the saved details are filled in |
| While the record loads | "Loading currency details…" |
| The record fails to load | "Couldn't Load Currency" with the server's message, or "Failed to load currency details."; closing it closes the form |
| Click Save with nothing filled in | "Currency Code is required", "Currency Name is required"; the form scrolls to the first one |
| Only spaces typed in a required field | Counts as empty |
| Fix a field that has an error | Its error clears straight away |
| Long code | Stops at 4 characters |
| Editing the default currency | "Set as default currency" is ticked |
| Save a new one | Sends the code, name and default (1 when ticked, 0 when not) |
| Save an edit | The same details, sent for the currency being edited |
| While saving | The button reads "Adding…" (or "Updating…") and can't be clicked |
| Adding succeeds | "Currency Added!" pop-up; closing it closes the form |
| Editing succeeds | "Currency Updated!" pop-up, "Your changes have been saved successfully." |
| Adding: the server rejects the request (`bad_request`) | The message shows under Currency Code, or "A currency with this code already exists." |
| Editing: the server rejects the request | "Couldn't Update Currency" pop-up |
| Any other save error | "Couldn't Add Currency" or "Couldn't Update Currency" with the server's message, or "Failed to add/update currency. Please try again." |
| Close the failure pop-up | Back to the form with everything still typed in |
| Click Cancel or ✕ | The form closes and nothing is sent |
| Click outside the form | The form stays open |

### Details pop-up (`ViewCurrencyModal`)

| Test | What should happen |
|---|---|
| Open it | Currency Code, Currency Name and Default |
| The default currency | "Default" badge; any other shows "—" |
| While the record loads | "Loading currency details…" |
| The record fails to load | "Couldn't Load Currency" with the server's message, or "Failed to load currency details." |
| Click Edit | The details close and the edit form opens for the same record |
| No `edit` permission | No Edit button |
| Click Close or ✕ | The pop-up closes |

## 3. The whole page (Page: `app/finance/currency-master/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they search, add, edit or delete.*

### The list

| Test | What should happen |
|---|---|
| Open the page | Title "Currency Master" and the currencies table |
| While it loads | A loading row |
| Columns | Currency Code, Currency Name, Default |
| The default currency | "Default" badge; any other shows "—" |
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
| Pick a suggestion that has no id | Nothing opens and the search text stays |
| Nothing matches | The empty message with a Clear filters button |
| Click Clear filters | The search clears and every row is back |

### Permissions and buttons

| Test | What should happen |
|---|---|
| User has every permission | "Add Currency" button; each row's Actions has View, Edit and Delete |
| No `add` permission | No "Add Currency" button |
| No `edit` permission | No Edit in Actions |
| No `delete` permission | No Delete in Actions |
| A row the server sent with no id | View, Edit and Delete can't be clicked, with a hint saying why |

### Deleting

| Test | What should happen |
|---|---|
| Click Delete on a row | "Delete {code}?" and "This will permanently delete this currency. This can't be undone." |
| Click Cancel, or outside the box | The box closes and nothing is deleted |
| Confirm the delete | The currency is sent for deletion; the button reads "Deleting…" and can't be clicked |
| Delete succeeds | "Currency deleted successfully" message and the box closes |
| Delete fails | The server's message, or "Failed to delete currency"; the box stays open |

## 4. Data loading (Custom hooks: `hooks/finance/useCurrencies.ts`)

*What each data hook loads, when it is allowed to run, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| The list (`useCurrencies`) | Loads once and is kept until something changes |
| One record (`useCurrency`) | Loads only when its pop-up is open and a record is picked |
| Dropdown list (`useCurrenciesDropdown`) | Loads only when asked for, then is kept |
| Dropdown options (`useCurrencyDropdownOptions`) | Leaves out currencies with no id; default becomes 1 or 0 |
| Searching page by page (`useSearchCurrenciesInfinite`) | Loads page 1, then the next while more remain |
| Add, edit or delete | Each refreshes the list; an edit also refreshes that record |
| A save or delete fails | Nothing is refreshed |

## 5. Server requests (API calls: `lib/api/finance/currencyMaster.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Load the list (`getCurrencies`) | GET `/api/v1/finance/currencies?page=1&pageSize=1000` |
| The server sends nothing back | An empty list |
| Load one (`getCurrencyById`) | GET `/api/v1/finance/currencies/{guid}` |
| Add (`createCurrency`) | POST `/api/v1/finance/currencies` with the details |
| Edit (`updateCurrency`) | PUT `/api/v1/finance/currencies/{guid}` with the details |
| Delete (`deleteCurrency`) | DELETE `/api/v1/finance/currencies/{guid}` |
| One page with a search (`getCurrenciesPaged`) | GET `/api/v1/finance/currencies` with page, pageSize and search (left out when blank) |
| Dropdown list (`getCurrenciesDropdown`) | GET `/api/v1/finance/currencies/dropdown`; a plain list, or one inside an object, both work |
| The server returns an error | The error's message is passed back to the page |

---

## Please check

*What the page does today that looks wrong. The tests will record it as it is unless you say otherwise.*

- If the list can't be loaded, the page says nothing and the table looks empty.
- The code box shows capitals but saves the letters as typed, so "usd" looks like USD and is saved as "usd".
- When adding, every rejected request shows under Currency Code, even if the problem is the name or the default.
- Spaces typed at the start or end of a text field are saved with it.
