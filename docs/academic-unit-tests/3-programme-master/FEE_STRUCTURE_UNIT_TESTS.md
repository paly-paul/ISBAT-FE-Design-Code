# Fee Structure: Unit Test Cases

**Page:** Academic → Programme Master → Fee Structure

The Fee Structure page ("Programme Fee Structure") lists the fee structures set up for each
programme, and lets staff create, view and edit them with their fee items.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The form checks, tested one input at a time.*

| Test | What should happen |
|---|---|
| Every structure has a fee code and description, and every fee item has a currency and ledger | The form can be saved |
| One structure has no fee code | The form can't be saved |
| One fee item has no currency or no ledger | The form can't be saved |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### New / Edit Fee Structure form (`FeeStructureModal`)

| Test | What should happen |
|---|---|
| Open "New Fee Structure" | An empty form opens |
| Open "Edit" | The form opens filled with the fee structure's saved details |
| Intake field | Filled in and read-only |
| Required fields empty (Programme, Fee Code, Fee Description) | "Save Fee Structure" is disabled |
| Pick a "Copy Fee Code" | The fee items of that fee code are copied in |
| Fill everything correctly and Save | "Fee Structure Saved!" with "N fee structures saved successfully." (or "Fee Structure Updated!") |
| Save fails | "Couldn't Save Fee Structure" with the reason; what the user typed is kept |
| Click Cancel or ✕ | The form closes and nothing is saved |
| Click outside the form | The form stays open |

### View Fee Structure pop-up (`ViewFeeStructureModal`)

| Test | What should happen |
|---|---|
| Open "View" | Shows the fee structure and its fee items |
| A value isn't set | Shown as **—** |

## 3. The whole page (Page: `app/academic/fee-structure/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Programme Fee Structure" and the list are shown |
| The list loads | Each row shows the fee code, description and programme |
| Pick a programme | The search box text changes and only that programme's fee structures are listed |
| Click "Clone Last Year" | Only the message "Fee structure duplicated for next intake." (not connected to the server yet) |
| Click Delete | Only the message "Delete isn't wired to a real endpoint yet." |
| The user isn't allowed to add / edit | That button is hidden |

## 4. Data loading (Custom hooks: `useProgramFeeStructure.ts`)

*The code that fetches and saves fee structure data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading the fee structures | Asks the server for the right page, search and programme |
| Opening a pop-up | Loads only that fee structure, and only once the pop-up is open |
| Creating or editing | Saves to the server, then refreshes the list |

## 5. Server requests (API calls: `lib/api/academic/programFeeStructure.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the list | The request includes the page, search and programme, and leaves out empty ones |
| The server sends back nothing | The page shows an empty list instead of crashing |
| Creating or editing | Sent to the right address; any server error is passed back to the page |
