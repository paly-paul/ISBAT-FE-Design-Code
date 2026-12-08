# Course Allocation: Unit Test Cases

**Page:** Academic → Course Unit Master → Course Allocation

The Course Allocation page lets staff allocate a lecturer to one or more course units for an
academic session and term, and lists every allocation made so far.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Show a course unit | Code "BIT101" + name "Programming" is shown as **BIT101 — Programming** |
| Unit has a repetition tag | Shown as **BIT101 — Programming (Rep A)** |
| Unit has no code or name | Shown as **— — Course unit** |
| Check a term value | "1" and "2" are valid; anything else isn't |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Allocate Lecturer / Edit Allocation form (part of the page)

| Test | What should happen |
|---|---|
| Open "Allocate Lecturer" | An empty form opens |
| Open "Edit" | "Edit Allocation" opens with one course unit, filled with its saved details |
| Click Save with nothing filled in | "Academic Session is required", "Lecturer Name is required", "School / Faculty is required" |
| No course unit picked | "Select at least one course unit" |
| More than 50 units picked | "Select at most 50 course units (now 51)" |
| A picked unit has no term | "Required" next to that unit |
| A picked unit has load 0 | "Must be at least 1" next to that unit |
| Teaching load left empty | Allowed (it's optional) |
| Lecturer is already allocated to that unit this session | "This lecturer is already allocated to this course unit for this academic session." |
| Fill everything correctly and Save | "Course Unit(s) Allocated!" with "{lecturer} has been allocated to {units}." |
| Save fails | "Couldn't Allocate Course Unit" (or "Couldn't Update Allocation") with the reason |
| Click Cancel or ✕ | The form closes and nothing is saved |

## 3. The whole page (Page: `app/academic/course-allocation/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The "Allocated List" of allocations is shown |
| The list loads | Each row shows the lecturer, course unit, school, session, term and load |
| Search for "BIT101" | Only allocations whose course unit, school or session match are listed |
| Use a column filter (Lecturer, Course Unit, School, Session) | Only matching allocations are listed |
| The user isn't allowed to add / edit / delete | That button is hidden |
| Delete, then confirm | "Allocation removed", and the row disappears |

## 4. Data loading (Custom hooks: `useProgramPlannings.ts`)

*The code that fetches and saves allocation data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of allocations | Asks the server for the right page, search and filters |
| Loading the units that can be picked | Only unallocated units for the chosen session and school are listed |
| Creating, editing or deleting | Saves to the server, then refreshes the list |

## 5. Server requests (API calls: `lib/api/academic/programPlanning.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the allocation list | The request includes the page, search and filters, and leaves out empty ones |
| Allocating several units | Each unit is sent with its own term and load |
| The server sends back nothing | The page shows an empty list instead of crashing |
| Creating, editing or deleting | Sent to the right address; any server error is passed back to the page |
