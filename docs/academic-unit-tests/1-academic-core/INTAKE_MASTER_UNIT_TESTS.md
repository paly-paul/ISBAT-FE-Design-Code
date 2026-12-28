# Intake Master: Unit Test Cases

**Page:** Academic → Academic Core → Intake Master

The Intake Master page lists every intake (e.g. "Fall 2027"), shows which intake is currently
running and which is open for admissions, and lets staff create, view, edit and delete intakes.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Those inside the page or
form are checked through what's shown.*

| Test | What should happen |
|---|---|
| Show a date | `2026-02-01` is shown as **01/02/2026** |
| Show an empty or invalid date | Shown as **—** |
| Show a financial year | 2025 is shown as **2025–26** |
| Work out the intake code | 2027 + Spring = **20271**, 2027 + Fall = **20272** |
| Earliest date a semester can start | Spring 2027 → **01-Oct-2026**, Fall 2027 → **01-Jan-2027** |
| Work out the semester length | 01-Feb-2027 to 31-May-2027 = **17 weeks** |
| Length sent for the whole intake | The longest semester's weeks plus 2 |
| Two dates are the same day | No date-order error |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Create / Edit Intake form (`IntakeFormModal`)

| Test | What should happen |
|---|---|
| Open "New Intake" | An empty form on step 1, "Intake Details" |
| Open "Edit" | The form opens filled with the intake's saved details |
| Open the Financial Year list | Only the current and next year, plus the saved year when editing |
| Pick a financial year | The Exam Year is filled in with it |
| Pick next year and Fall | The intake code and description fill in; the code can't be typed over |
| Type a description, then change the year | The typed description is kept |
| Click Continue with nothing filled in | Every required field shows its message, and the form stays on step 1 |
| Grievance end date before the start date | "Grievance End Date must be on or after the Grievance Start Date", as soon as it's picked |
| Click Continue with step 1 complete | Moves to step 2, "Semester Planning Calendar"; Back returns with everything kept |
| Semester dates left empty, then Save | "Semester 1 start date is required" (and the other required dates) |
| A semester or term date is too early | "Semester 1 start date can't be before 01-Oct-2026" |
| Semester end before its start | "Semester 1 end date must be on or after its start date" |
| Term 1 ends before the semester starts | An error on Term 1 End Date |
| Term 2 starts after the semester ends | An error on Term 2 Start Date |
| Admission opens more than 6 months before the semester | "Semester 1 admission start date can't be more than 6 months before the semester start date" |
| Admission, re-entry, resit or final exam dates out of order | The matching "… must be on or after …" error |
| The mistake is in a semester that's closed | That semester is opened |
| Add or remove a semester | The list grows or shrinks; the last one can't be removed |
| Tick Academic or Admission when another intake already is | A warning naming the intake that's current now; saving is still allowed |
| Save | "Intake Created!" or "Intake Updated!" |
| What is sent | The start date as both semester and term 1 start, the end date as both semester and term 2 end, and empty dates as nothing |
| Saving is in progress | "Saving…", and the button can't be clicked again |
| The server rejects the save | "Couldn't Create Intake" or "Couldn't Update Intake" with its message; what was typed is kept |
| The intake can't be loaded | "Couldn't Load Intake" with the reason |
| Click Cancel or ✕ after changing something | Asks "Discard changes?" first; with nothing changed it just closes |
| Click outside the form | The form stays open |

### View Intake pop-up (`ViewIntakeModal`)

| Test | What should happen |
|---|---|
| Open "View" | Two tabs: Intake Details and Planning Calendar, with one section per semester |
| Dates | Written the same way as on the page, e.g. **01/02/2026** |
| A value isn't set | Shown as **—** |
| No semesters are set up | "No planning calendars set for this intake." |
| The intake isn't current | "Not Academic Intake" and "Not Admission Intake" |
| The user is allowed to edit | An Edit button is shown, otherwise not |
| It can't be loaded | "Couldn't Load Intake" with the reason |

## 3. The whole page (Page: `app/academic/intake-master/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The two cards, then the list |
| Each row | Code, description, financial year, grievance end, last re-registration, and the Academic and Admission flags |
| The Current Academic Intake card | The intake with its Sem Start, Term 1 End and Sem End |
| The Current Admission Intake card | The intake with its Grievance Window and Last Re-registration Date |
| No intake is current | "No intake is currently flagged as the active academic intake." (or "admission") |
| The cards are loading, or can't be loaded | Says so, not "No intake is currently flagged" |
| Still loading | A loading message |
| No intakes exist | "No data yet" |
| The list can't be loaded | "Couldn't load intakes" with the server's reason, not "No data yet" |
| The user isn't allowed to view | "No permission to view records" |
| The user isn't allowed to add, edit or delete | That button is hidden |
| Search with 1 letter | Nothing happens yet (needs at least 2) |
| Search | Matching intakes, from page 1 |
| Type a search quickly | One request after the typing pauses, not one per letter |
| Pick a search result | Opens View for that intake |
| Filter by financial year | One year at a time; the choices load when the filter is first opened |
| Filter Academic and Admission by "Current" | Only the intakes that are current; with both on, only those that are both |
| Click Delete | Asks first; Cancel deletes nothing |
| Confirm the delete | "Deleting…", then "Intake deleted successfully" |
| Delete the last row on the last page | Goes back a page instead of showing an empty one |
| Delete a current or in-use intake | The server's message explains why it can't be deleted |

## 4. Data loading (Custom hooks: `useIntakes.ts`)

*The code that fetches and saves intake data, tested without the page.*

| Test | What should happen |
|---|---|
| A page of intakes | Asks for the right page, search and filters; keeps the current rows until the new ones arrive |
| One intake | Loads only once its pop-up is open |
| The current intakes | Returns the current academic or admission intake, or nothing if none is set |
| Creating, editing or deleting | The list, the cards and that intake are loaded again |
| It fails | The error is passed back, and nothing is refreshed |

## 5. Server requests (API calls: `lib/api/academic/intake.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Intake list | GET `/api/v1/academic/intakes` with the page, search and filters; empty ones are left out |
| Financial year choices | GET `/api/v1/academic/intakes/financial-years` |
| Intake choices | GET `/api/v1/academic/intakes/dropdown` |
| One intake | GET `/api/v1/academic/intakes/{intake}` |
| Create, edit, delete | POST `/api/v1/academic/intakes`; PUT and DELETE `/api/v1/academic/intakes/{intake}` |
| The server sends back nothing | An empty list instead of a crash |
