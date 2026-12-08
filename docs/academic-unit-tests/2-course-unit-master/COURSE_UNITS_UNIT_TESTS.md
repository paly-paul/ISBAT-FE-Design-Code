# Course Units: Unit Test Cases

**Page:** Academic → Course Unit Master → Course Units

The Course Units page ("Course Units Master (Curriculum)") lists every course unit with its credits,
chapters, assessment settings and syllabus, and lets staff create, view, edit and delete units and
build each unit's course outline.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The form checks, tested one input at a time.*

| Test | What should happen |
|---|---|
| Unit code longer than 20 characters (new unit) | Error; 50 is allowed when editing |
| Unit name longer than 100 characters (new unit) | Error; 200 is allowed when editing |
| Credits left empty or 0 | Error; must be 1 or more |
| No. of Chapters left empty | Allowed (it's optional) |
| No. of Chapters 0 | Error; must be 1 or more |
| Final weights 40 + 60 | No error |
| Final weights 40 + 50 | "Final weights must add up to 100 (currently 90)" |
| Tick Course Work | Class Test is ticked as well, automatically |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Create / Edit Course Unit form (`CourseUnitFormModal`)

| Test | What should happen |
|---|---|
| Open "Add" | Step 1 "Unit Details" opens empty |
| Open "Edit" | The form opens filled with the unit's saved details |
| Click "Save & Continue" with nothing filled in | Each required field shows its error, and the form doesn't move on |
| Unit code already used | "This Unit Code is already in use…" |
| Step 1 is valid | The unit is saved ("Unit details saved") and step 2 "Course Outline" opens |
| Click "Add Chapter" / "Add Topic" | A new chapter or topic row appears |
| Chapter title left empty | "Chapter title is required" |
| A topic has no "taught by" | An error shows on that topic |
| Fill the outline and save | "Save Course Unit" (or "Update Course Unit") saves the outline |
| Saving is in progress | The button can't be clicked again |
| Click Cancel or ✕ | The form closes; nothing more is saved |
| Click outside the form | The form stays open |

### View Course Unit pop-up (`ViewCourseUnitModal`)

| Test | What should happen |
|---|---|
| Open "View" | Shows the unit's details and course outline |
| A value isn't set | Shown as **—** |

### Syllabus preview (`DocumentPreviewModal`)

| Test | What should happen |
|---|---|
| Click "View Syllabus" | The syllabus document opens in the preview |
| The document can't be loaded | "Failed to load the syllabus document. Please try again." |
| The syllabus was removed in the meantime | "Syllabus is no longer attached to this unit" |

## 3. The whole page (Page: `app/academic/course-units/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Course Units Master (Curriculum)" and the list of units are shown |
| The list loads | Each row shows the code, name, credits, chapters, Mid / CW / CA settings and syllabus |
| Pick a programme | Only that programme's units are listed ("All Programmes" shows every unit) |
| Search for "data" | Only units whose code or name match are listed |
| Use a column filter (e.g. CW) | Only matching units are listed |
| A unit has no syllabus | The row menu doesn't show View / Download Syllabus |
| The user isn't allowed to add / edit / delete | That button is hidden |
| Delete, then confirm | "Course unit deleted successfully", and the row disappears |

## 4. Data loading (Custom hooks: `useCourseUnits.ts`)

*The code that fetches and saves course unit data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of units | Asks the server for the right page, search, programme and filters |
| Opening a pop-up for a unit | Loads only that unit, and only once the pop-up is open |
| Creating, editing or deleting | Saves to the server, then refreshes the list |

## 5. Server requests (API calls: `lib/api/academic/courseUnit.ts`, `courseUnitOutlines.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the unit list | The request includes the page, search and filters, and leaves out empty ones |
| Saving the course outline | Chapters and topics are sent in the order shown |
| The server sends back nothing | The page shows an empty list instead of crashing |
| Creating, editing or deleting | Sent to the right address; any server error is passed back to the page |
