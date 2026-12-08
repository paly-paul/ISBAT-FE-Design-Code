# Programme Master: Unit Test Cases

**Page:** Academic → Programme Master → Programme Master

The Programme Master page lists every programme with its group, level, faculty and accreditation,
and lets staff add, view and edit programmes, manage their curriculum and specializations, and
export the list. Programmes can't be deleted here.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The form checks, tested one input at a time.*

| Test | What should happen |
|---|---|
| Programme code left empty | "Programme Code is required" |
| Programme code longer than 25 characters | "Programme Code must be 25 characters or fewer" |
| Programme name left empty | "Programme Name is required" |
| Programme name longer than 150 characters | "Programme Name must be 150 characters or fewer" |
| No. of Course Units left empty | "No. of Course Units is required" |
| No. of Course Units 0 or 2.5 | "… must be a whole number greater than 0" |
| Application or late fee left empty | "Application Fee is required" / "Late Fee is required" |
| Application or late fee below 0 | "… can't be negative" |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Add / Edit Programme wizard (`ProgrammeModal`)

| Test | What should happen |
|---|---|
| Open "Add Programme" | Step 1 "Programme Details" opens empty |
| Open "Edit" | The wizard opens filled with the programme's saved details |
| Continue with nothing picked | "Please select a Programme Group", "Please select a Programme Level", "Please select an Intake", "Please select a Faculty", "Please select a Currency" |
| The faculty has no campus | "This faculty has no campus. Set one in Faculty Master first." |
| Code already used | "A programme with this code already exists." |
| Step 1 is valid | Goes on to "Course Unit Allocation", then "Semester-wise Fee Structure" |
| Click Back | Goes to the previous step and keeps what was typed |
| Fill everything correctly and Save | "Programme Saved!" (or "Programme Updated!") message |
| Click Cancel or ✕ | The wizard closes and nothing is saved |
| Click outside the wizard | It stays open |

### View Programme pop-up (`ViewProgrammeModal`)

| Test | What should happen |
|---|---|
| Open "View" | Shows the programme's details |
| A value isn't set | Shown as **—** |

### Specializations (`SpecializationModal`) and Curriculum (`CurriculumModal`)

| Test | What should happen |
|---|---|
| Open "Specializations" | Lists the programme's specializations |
| Open "Curriculum" | Lists the programme's course units by semester |

## 3. The whole page (Page: `app/academic/programme-master/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Programme Master" and the list of programmes are shown |
| The list loads | Each row shows the code, name, group, level, faculty, accreditation date, No IA, specializations and status |
| Filter by group, level or faculty | Only matching programmes are listed |
| Row menu | Shows View, Edit, Curriculum and Specializations; no Delete |
| The user isn't allowed to add / edit / export | That button is hidden |
| Click Export | The list is downloaded |

## 4. Data loading (Custom hooks: `useProgramMaster.ts`)

*The code that fetches and saves programme data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of programmes | Asks the server for the right page, search and filters |
| Opening a pop-up for a programme | Loads only that programme, and only once the pop-up is open |
| Creating or editing | Saves to the server, then refreshes the list |

## 5. Server requests (API calls: `lib/api/academic/programMaster.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the programme list | The request includes the page, search and filters, and leaves out empty ones |
| The server sends back nothing | The page shows an empty list instead of crashing |
| Creating or editing | Sent to the right address; any server error is passed back to the page |
