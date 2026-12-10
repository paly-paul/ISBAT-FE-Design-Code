# Discounts: Unit Test Cases

**Page:** Configuration → Finance → Discounts

Staff set up the discounts that can be given to students: a fixed amount or a percentage, and whether
it carries on every semester or lasts for one. Giving a discount to a student is done on the Discount
Allocation page.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and show values.*

| Test | What should happen |
|---|---|
| Calculation type name to number | Amount is 1, Percentage is 2 |
| Number to calculation type name | 1 is Amount, 2 is Percentage |

## 2. The forms and pop-ups (Components)

### Add and edit form (`DiscountFormModal`)

| Test | What should happen |
|---|---|
| Closed | Nothing is shown |
| Open it to add | Title "Add Discount"; every field blank, Carry Forward ticked |
| Open it to edit | Title "Edit Discount"; the saved details are filled in |
| While the record loads | "Loading discount details…" |
| The record fails to load | "Couldn't Load Discount" with the server's message, or "Failed to load discount details."; closing it closes the form |
| Click Save with nothing filled in | "Discount Code is required", "Discount Name is required"; the form scrolls to the first one |
| Only spaces typed in a required field | Counts as empty |
| Fix a field that has an error | Its error clears straight away |
| Type a code in small letters | It becomes capitals |
| No calculation type picked | The amount box can't be used |
| Pick Amount | The box is labelled "Amount" |
| Pick Percentage | The box is labelled "Percentage", with a % sign |
| Percentage below 0 or above 100 | "Percentage must be between 0 and 100" |
| Percentage of exactly 0 or 100 | Accepted |
| Carry Forward ticked | "Keeps applying each semester until it is cancelled." |
| Carry Forward unticked | "Applies to one semester only — the one it is assigned in. It ends automatically after that." |
| Carry Forward while editing | Also says "Changing this affects new assignments only." |
| Save a new one | Sends the code, name, calculation type, amount, COP and carry forward; a blank type, amount or COP is sent as empty |
| Save an edit | The same details, sent for the discount being edited |
| While saving | The button reads "Adding…" (or "Updating…") and can't be clicked |
| Adding succeeds | "Discount Added!" pop-up; closing it closes the form |
| Editing succeeds | "Discount Updated!" pop-up, "Your changes have been saved successfully." |
| Editing a discount the server has locked because it is in use | "Couldn't Update Discount" with the server's reason |
| Saving fails | "Couldn't Add Discount" or "Couldn't Update Discount" with the server's message, or "Failed to add/update discount. Please try again." |
| Close the failure pop-up | Back to the form with everything still typed in |
| Click Cancel or ✕ | The form closes and nothing is sent |
| Click outside the form | The form stays open |

### Details pop-up (`ViewDiscountModal`)

| Test | What should happen |
|---|---|
| Open it | Discount Code, Discount Name, Calculation Type, Amount / Percentage, Carry Forward, COP; blanks show "—" |
| Carry forward on | "Yes — until cancelled" |
| Carry forward off | "No — one semester only" |
| While the record loads | "Loading discount details…" |
| The record fails to load | "Couldn't Load Discount" with the server's message, or "Failed to load discount details." |
| Click Edit | The details close and the edit form opens for the same record |
| No `edit` permission | No Edit button |
| Click Close or ✕ | The pop-up closes |

## 3. The whole page (Page: `app/finance/discounts/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they search, add, edit or delete.*

### The list

| Test | What should happen |
|---|---|
| Open the page | Title "Discount Master" and the discounts table |
| While it loads | A loading row |
| Columns | Discount Code (capitals), Discount Name, Calculation Type, Amount / Percentage, Carry Forward, COP |
| Percentage discount | The value with a % sign, e.g. "10%" |
| Amount discount | The plain number |
| No value | "—" |
| Carry forward | "Yes" badge, or "One semester" |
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
| User has every permission | "Add Discount" button; each row's Actions has View, Edit and Delete |
| No `add` permission | No "Add Discount" button |
| No `edit` permission | No Edit in Actions |
| No `delete` permission | No Delete in Actions |

### Deleting

| Test | What should happen |
|---|---|
| Click Delete on a row | "Delete {name}?" and "This will permanently delete this discount. This can't be undone." |
| Click Cancel, or outside the box | The box closes and nothing is deleted |
| Confirm the delete | The discount is sent for deletion; the button reads "Deleting…" and can't be clicked |
| Delete succeeds | "Discount deleted successfully" message and the box closes |
| Delete fails | The server's message, or "Failed to delete discount"; the box stays open |

## 4. Data loading (Custom hooks: `hooks/finance/useDiscounts.ts`)

*What each data hook loads, when it is allowed to run, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| The list (`useDiscounts`) | Loads once and is kept until something changes |
| One record (`useDiscount`) | Loads only when its pop-up is open and a record is picked |
| Dropdown list (`useDiscountsDropdown`) | Loads only when asked for, then is kept |
| Add, edit or delete | Each refreshes the list; an edit also refreshes that record |
| A save or delete fails | Nothing is refreshed |

## 5. Server requests (API calls: `lib/api/finance/discount.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Load the list (`getDiscounts`) | GET `/api/v1/finance/discounts?page=1&pageSize=1000` |
| The server sends nothing back | An empty list |
| Load one (`getDiscountById`) | GET `/api/v1/finance/discounts/{guid}` |
| Add (`createDiscount`) | POST `/api/v1/finance/discounts` with the details |
| Edit (`updateDiscount`) | PUT `/api/v1/finance/discounts/{guid}` with the details |
| Delete (`deleteDiscount`) | DELETE `/api/v1/finance/discounts/{guid}` |
| Dropdown list (`getDiscountsDropdown`) | GET `/api/v1/finance/discounts/dropdown`; nothing back gives an empty list |
| The server returns an error | The error's message is passed back to the page |

---

## Please check

*What the page does today that looks wrong. The tests will record it as it is unless you say otherwise.*

- If the list can't be loaded, the page says nothing and the table looks empty.
- A negative Amount is accepted. Only percentages are checked.
- COP is a free text box, but Discount Allocation treats the value "1" as "needs a corporate sponsor". Nothing on this form says so.
- Spaces typed at the start or end of a text field are saved with it.
