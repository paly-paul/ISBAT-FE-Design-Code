# Fee Structure: Unit Test Cases

**Page:** Academic → Programme Master → Fee Structure

The Fee Structure page ("Programme Fee Structure") lists the fee structures of every programme. Each
one has a code, a description, discounts, and fee items for each semester. Staff can search, filter,
add, view, edit and delete them, and copy the fees from an existing one.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The form checks, tested one input at a time.*

| Test | What should happen |
|---|---|
| Every structure has a fee code and description, and every fee item a ledger and currency | The form can be saved |
| A structure has no fee code or description, or only spaces | "Save Fee Structure" is disabled |
| A fee item has no ledger or currency | "Select a currency and ledger for every fee item before saving.", and the button is disabled |
| Fee code longer than 50 characters, or description longer than 100 | Can't be typed past the limit |
| A fee amount below 0 | An error shows, and nothing is saved |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Add / Edit Fee Structure form (`FeeStructureModal`)

| Test | What should happen |
|---|---|
| Open "New Fee Structure" | An empty form opens; everything else is locked until a programme is picked |
| Pick a programme | Its semesters are listed, each ready for fee items |
| The programme has no semesters | "No semesters found for this programme." |
| The semesters, or a list for a dropdown, can't be loaded | Says so with the reason, not "No semesters found…" |
| Change the programme after adding fee items | The old programme's fee items are removed, not sent along unseen |
| Open "Edit" | "Loading fee structure details…", then the form filled with the saved details; the programme can't be changed |
| Edit can't load the fees | "Couldn't Load Fee Structure" |
| Edit an inactive fee structure | It stays inactive after saving |
| Add a fee item | Starts with the structure's base currency |
| Change the base currency | Items still on the old one follow; ones picked by hand stay |
| Move a fee item up or down | Its priority changes with it |
| Leave a fee item's priority empty | Saved with its position in the list, not 0 |
| Pick a "Copy Fee Code" from the same programme | Copies the fees and discounts, not the code and description |
| Pick one from another programme | Fees go to the semester with the same name, or the same position; a message says how many had no match |
| Add several fee structures | Each has its own programme and details, and can be removed again |
| Save when adding | "Fee Structure Saved!" with "N fee structures saved successfully." |
| Save when editing | "Fee Structure Updated!" |
| Save fails | "Couldn't Save Fee Structure" with the reason, such as a fee code already used; Try Again returns to the filled form |
| One of several fails, then try again | Only the ones not saved yet are sent |
| Saving is in progress | The button shows "Saving…" and can't be clicked again |
| Close the form while it is saving, and the save fails | An error message shows on the page |
| Click Cancel or ✕ with nothing changed | The form closes |
| Click Cancel or ✕ with changes | Asks whether to discard them first |
| Click outside the form | The form stays open |

### View Fee Structure pop-up (`ViewFeeStructureModal`)

| Test | What should happen |
|---|---|
| Open "View" | The Basic Details, Fees & Discounts and Semester Fees tabs |
| Semester Fees tab | Each semester's fees with their priority, amount and currency, and the total |
| A value isn't set | Shown as **—**, or 0 for a fee |
| It can't be loaded | "Couldn't Load Fee Lines" with the reason |
| The user is allowed to edit | "Edit Details" is shown and opens the edit form; otherwise it is hidden |

## 3. The whole page (Page: `app/academic/fee-structure/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Programme Fee Structure" and the list are shown |
| The list loads | Each row shows the fee code, description, programme, intake, Local or Foreign, and status, 10 to a page |
| No status picked | Only active fee structures are listed; pick Inactive to see the others |
| The list can't be loaded | An error with the reason and a Retry button, not "No data yet" |
| Search with just 1 letter | Nothing happens yet (needs at least 2) |
| Search for "bit" | Suggests matching programmes first, then fee structures |
| Type a word quickly | One search once the typing stops, not one per letter |
| Pick a programme from the suggestions | Only its fee structures are listed, and a label with its name can be cleared |
| Pick a fee structure from the suggestions | The View pop-up opens for it |
| Filter by programme, intake, Local / Foreign or status | Only matching ones are listed, from page 1; several programmes can be picked, one of each other filter |
| No fee structures | "No data yet"; with a search or filter, "No results found" and a Clear filters button |
| The user isn't allowed to add / edit / delete | That button is hidden |
| Add or edit one | The list shows the change straight away |
| Delete, then Cancel | Nothing is deleted |
| Delete, then confirm | "Fee structure deleted successfully", and the row disappears |
| Delete one that students or applications still use | The server's message says where it is used, and the row stays |
| Delete the only one on the last page | The page before it is shown |

## 4. Data loading (Custom hooks: `useProgramFeeStructure.ts`)

*The code that fetches and saves fee structure data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of fee structures | Asks the server for the right page, search and filters |
| Opening a pop-up | Loads only that structure's fees, and only once the pop-up is open |
| Creating, editing or deleting | Saves to the server, then refreshes the list, the fees and the programme's details |

## 5. Server requests (API calls: `lib/api/academic/programFeeStructure.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the list | Includes the page and page size; search and filters only when used, programmes one by one |
| The server sends back nothing | An empty list instead of a crash |
| Creating or editing | Sends the details with every fee item; empty discounts and intake are sent as "none" |
| Saving from the Programme Master form | Goes to Programme Master's own address, not the Fee Structure page's |
| Creating, editing or deleting | Sent to the right address; any server error is passed back to the page |
