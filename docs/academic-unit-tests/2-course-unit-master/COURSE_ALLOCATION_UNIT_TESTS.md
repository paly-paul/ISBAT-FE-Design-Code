# Course Allocation: Unit Test Cases

**Page:** Academic → Course Unit Master → Course Allocation

The Course Allocation page lets staff allocate a lecturer to one or more course units for an
academic session, and lists every allocation made so far. Each course unit has its own term and an
optional teaching load.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values, checked through what the
page shows.*

| Test | What should happen |
|---|---|
| Show a course unit | Code "BIT101" + name "Programming" is shown as **BIT101 — Programming** |
| Unit has a repetition tag | Shown as **BIT101 — Programming (Rep A)** |
| Unit has no code or name | Shown as **— — Course unit** |
| Show a term | 1 is **Term 1**, 2 is **Term 2**, an old 3 is **Both**, none is **—** |
| Type "5a" as the teaching load | Only the digits are kept |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Allocate Lecturer form (part of the page)

| Test | What should happen |
|---|---|
| Open "Allocate Lecturer" | An empty form opens |
| No session or lecturer picked yet | The course unit list is switched off: "Choose a session and lecturer first" |
| Session and lecturer picked | Lists the units this lecturer doesn't have yet in that session, with search |
| The units can't be loaded | The reason shows under the box |
| The sessions, schools or lecturers can't be loaded | Says so under that box |
| Change the session or lecturer | The units picked so far are cleared |
| Pick a Default Term | Fills every picked unit that has no term yet; the others keep theirs |
| Click Allocate with nothing filled in | "Academic Session is required", "Lecturer Name is required", "School / Faculty is required", "Select at least one course unit" |
| More than 50 units picked | "Select at most 50 course units (now 51)" |
| A picked unit has no term | "Required" next to that unit |
| A picked unit has load 0 | "Must be at least 1" next to that unit |
| Teaching load left empty | Allowed (it's optional) |
| Remove a picked unit | It leaves the list |
| Lecturer already has one of the units this session | The server's message naming those units shows under Course Units |
| Allocate one unit | "Course Unit Allocated!" with "{lecturer} has been allocated to {unit}." |
| Allocate several units | "Course Units Allocated!" with "{lecturer} has been allocated to {n} course units." |
| Open the form again after allocating | The session, term and school are kept; the lecturer and units are cleared |
| Saving is in progress | The button shows "Allocating…" and can't be clicked again |
| Save fails | "Couldn't Allocate Course Unit" with the reason; the form keeps what was filled in |
| Click Cancel or ✕ with changes | Asks whether to discard them first |

### Edit Allocation form (part of the page)

| Test | What should happen |
|---|---|
| Open "Edit" | "Edit Allocation" opens with its one course unit and saved details |
| The allocation was saved as "Both", or with no term | Term starts blank, with a note to pick Term 1 or Term 2 |
| Term or course unit cleared | "Term is required", "Course Unit is required" |
| Load 0 | "Teaching Load must be at least 1" |
| That lecturer already has the unit this session | "This lecturer is already allocated to this course unit for this academic session." |
| Save | "Allocation Updated!" |
| Save fails | "Couldn't Update Allocation" with the reason |

### View Allocation pop-up (part of the page)

| Test | What should happen |
|---|---|
| Open "View" | Shows the course unit, lecturer, school, session, term and teaching load |
| A value isn't set | Shown as **—** |
| The user is allowed to edit | An **Edit** button opens the edit form; otherwise it isn't shown |

## 3. The whole page (Page: `app/academic/course-allocation/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The "Allocated List" of allocations is shown |
| The list loads | Each row shows the lecturer, course unit, school, session, term and load, 10 to a page |
| The list can't be loaded | An error with the reason and a Retry button, not "No data yet" |
| Search for "BIT101" | One request once the typing stops, from page 1 (course unit, school or session, not lecturer) |
| Filter by Lecturer, Course Unit, School or Session | Only matching allocations are listed, from page 1; several choices can be ticked |
| Nothing matches | "No results found", with a Clear filters button |
| The user isn't allowed to add / edit / delete | That button is hidden |
| Delete, then Cancel | Nothing is removed |
| Delete, then confirm | "Allocation removed", and the row disappears |
| Delete fails | The reason is shown, and the row stays |
| Delete the only allocation on the last page | The page before it is shown |

## 4. Data loading (Custom hooks: `useProgramPlannings.ts`)

*The code that fetches and saves allocation data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of allocations | Asks the server for the right page, search and filters |
| Loading the units that can be picked | Waits for a session and a lecturer, then loads 20 at a time |
| Creating, editing or deleting | Saves to the server, then refreshes the list and the units that can be picked |

## 5. Server requests (API calls: `lib/api/academic/programPlanning.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the allocation list | Includes the page and page size; search and filters only when used, each choice one by one |
| Allocating several units | One request, each unit with its own term and load (empty when not given) |
| Editing | Sends one unit, with its term and load |
| The server sends back nothing | An empty list instead of a crash |
| Creating, editing or deleting | Sent to the right address; any server error is passed back to the page |
