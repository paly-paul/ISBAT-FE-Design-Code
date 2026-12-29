# Programme Approval: Unit Test Cases

**Page:** Academic → Programme Master → Programme Approval

The Programme Approval page lists the programmes waiting for approval. Staff can search, filter,
view, approve or delete them. An approved programme leaves this list and shows in Programme Master.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*This page has no form, so there are no input checks. How each row is worded is covered in part 3.*

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### View Programme pop-up (`ViewProgrammeModal`)

*The same pop-up as on Programme Master; its tabs are covered in that doc.*

| Test | What should happen |
|---|---|
| Open "View" | Shows the waiting programme's details, course units and fee structures |
| The Edit button | Not shown here |

### Approve confirmation

| Test | What should happen |
|---|---|
| Click Approve | Asks "Approve {name}?" first; nothing is sent yet |
| Cancel | Nothing is approved |
| Confirm | The button shows "Approving…" and can't be clicked again |
| Approval works | "Programme Approved!" with "{name} has been approved successfully." |
| Approval fails | "Couldn't Approve Programme" with the reason, and the programme stays in the list |

### Delete confirmation

| Test | What should happen |
|---|---|
| Click Delete | Asks "Delete {name}?" and warns that its course units and fee structures go too |
| Cancel | Nothing is deleted |
| Confirm | The button shows "Deleting…" and can't be clicked again |
| Deleting works | "Programme deleted successfully", and the row disappears |
| The programme is in use, or deleting fails | The server's reason shows, and the row stays |

## 3. The whole page (Page: `app/academic/programme-approval/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Programme Approval", "Approve or delete pending programmes" and the list are shown |
| The list loads | Each row shows the code, name, group, level with years and semesters, faculty, accreditation date and No IA, 10 to a page |
| A value isn't set | Shown as **—** |
| The order of a page | Newest accreditation date first |
| The list can't be loaded | An error with the reason and a Retry button, not "No data yet" |
| Search for "bit" | The server is asked once the typing stops, from page 1 |
| Search with just 1 letter | Nothing happens yet (needs at least 2) |
| Pick a search result | The View pop-up opens for that programme |
| Filter by group or level | Only matching programmes are listed, from page 1 |
| No waiting programmes | "No data yet"; with a search or filter, "No results found" and a Clear filters button |
| The user isn't allowed to approve / delete | That button is hidden; View stays |
| Approve a programme | It leaves this list and shows in Programme Master |
| Approve or delete the only one on the last page | The page before it is shown |
| Add a programme in Programme Master, then come back | It is in this list without refreshing the browser |

## 4. Data loading (Custom hooks: `useProgramApproval.ts`)

*The code that fetches waiting programmes and approves them, tested without the page.*

| Test | What should happen |
|---|---|
| Loading waiting programmes | Asks the server for the right page, search, level and group |
| Approving or deleting | Sends to the server, then refreshes this list and the Programme Master list |

## 5. Server requests (API calls: `lib/api/academic/programApproval.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the waiting list | Includes the page and page size; search, level and group only when used |
| The server sends back nothing | An empty list instead of a crash |
| Approving | Sends the programme and "approved" to the approval address |
| Approving or deleting | Any server error is passed back to the page |
