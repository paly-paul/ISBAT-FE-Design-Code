# Programme Approval: Unit Test Cases

**Page:** Academic → Programme Master → Programme Approval

The Programme Approval page lists programmes waiting for approval, and lets staff view, approve or
delete them.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*This page has no helper functions of its own; the shared ones are covered in the Programme Master
tests.*

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### View Programme pop-up (`ViewProgrammeModal`)

| Test | What should happen |
|---|---|
| Open "View" | Shows the pending programme's details |
| A value isn't set | Shown as **—** |

### Result pop-ups (`SuccessPopupModal`, `FailurePopup`)

| Test | What should happen |
|---|---|
| Approval works | "Programme Approved!" with "{name} has been approved successfully." |
| Approval fails | "Couldn't Approve Programme" with the reason |

## 3. The whole page (Page: `app/academic/programme-approval/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Programme Approval", "Approve or delete pending programmes" and the list are shown |
| Search for "BIT" | Only programmes whose code or name match are listed |
| Filter by group or level | Only matching programmes are listed |
| Click Approve | The programme is approved straight away (no confirm step) and leaves the list |
| Delete, then Cancel | Nothing is deleted |
| Delete, then confirm | "Programme deleted successfully", and the row disappears |
| The user isn't allowed to approve / delete | That button is hidden |
| No pending programmes | An empty message is shown |

## 4. Data loading (Custom hooks: `useProgramApproval.ts`)

*The code that fetches pending programmes and approves them, tested without the page.*

| Test | What should happen |
|---|---|
| Loading pending programmes | Asks the server for the right page, search and filters |
| Approving or deleting | Sends to the server, then refreshes the pending list and the Programme Master list |

## 5. Server requests (API calls: `lib/api/academic/programApproval.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the pending list | The request includes the page, search and filters, and leaves out empty ones |
| The server sends back nothing | The page shows an empty list instead of crashing |
| Approving or deleting | Sent to the right address; any server error is passed back to the page |
