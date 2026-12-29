# Course Units: Unit Test Cases

**Page:** Academic → Course Unit Master → Course Units

The Course Units page ("Course Units Master (Curriculum)") lists every course unit with its credits,
chapters, assessment settings and syllabus. Staff can create, view, edit and delete units. The form
has two steps: Unit Details, which is saved first, then the Course Outline.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The form checks, tested one input at a time.*

| Test | What should happen |
|---|---|
| Unit code or unit name left empty | "Unit Code is required", "Unit Name is required" |
| Type "it 201" as the code | Becomes **IT201** (capitals, no spaces) |
| Typing past the limit | A new unit stops at 20 characters for the code and 100 for the name; editing allows 50 and 200 |
| Credits left empty | "Credits is required" |
| Credits 0 | "Credits must be at least 1" |
| No. of Chapters 0 | "No. of Chapters must be at least 1" |
| No. of Chapters over 100 | "No. of Chapters must not exceed 100" |
| Final weights 15 + 15 + 70 | No error |
| Final weights add up to 90 | "Final weights must add up to 100 (currently 90)" |
| Tick Course Work | Class Test is ticked as well, and can't be unticked while Course Work is |
| Untick Course Work or Class Test | Its weight becomes 0 and is shared among the others, still adding up to 100 |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Create / Edit Course Unit, step 1: Unit Details (`CourseUnitFormModal`)

| Test | What should happen |
|---|---|
| Open "Add Course Unit" | Step 1 opens empty, with weights 15 / 15 / 70 |
| Open "Edit" | Filled with the unit's saved details |
| Edit a unit with no chapters or weights saved | Those boxes are blank, not "null" |
| Edit can't load the unit | "Couldn't Load Course Unit" with the reason |
| The repetition tags can't be loaded | Says so under the Repetition Tag box |
| Click "Save & Continue" with nothing filled in | Each required field shows its error, and the form stays on step 1 |
| Leave the code box with a code already used | The reason shows under it, and the unit can't be saved |
| Leave the name box with a name already used | A warning only; the unit can still be saved |
| No. of Chapters left empty | The unit is saved with no chapter count |
| Step 1 is valid | "Unit details saved", and step 2 opens |
| Saving is in progress | The button shows "Saving…" and can't be clicked again |
| Edit without changing anything | Moves to step 2 without saving |
| Edit: change a value, save, go back and change it back | It is saved again with the original value |
| Add: go back to step 1 after it was saved | Step 1 is locked, and continuing doesn't create a second unit |
| Untick Course Work when coursework is already scheduled | The server's reason is shown and the tick comes back |
| The server refuses a field | The reason shows under that field; anything else is in "Couldn't Add / Update Course Unit" |
| Attach, replace, remove or undo removing a syllabus | The box shows what will happen when the unit is saved |

### Step 2: Course Outline

| Test | What should happen |
|---|---|
| No. of Chapters is 3 | Three chapters are ready to fill |
| The chapter limit is reached | Add Chapter is switched off: "Chapter limit reached (3)" |
| Click "Add Chapter" / "Add Topic" | A new row appears; study sequence carries on from the last topic, across chapters |
| Remove a chapter or topic | It goes; the last one left can't be removed |
| Chapter title left empty | "Chapter title is required", and that chapter is opened |
| A topic has no number of classes | "No of Classes is required for every topic" |
| A topic has no text | "Topic is required in every row", and nothing is saved |
| Number of classes 0, below 0 or not a whole number | "No of Classes must be a whole number of at least 1", and nothing is saved |
| Fill the outline and save | "Course Unit Saved!" (or "Course Unit Updated!") |
| Close the form while it is saving, then open Add again | An empty form opens, not the last unit's success message |
| Click Cancel or ✕ with changes | Asks whether to discard them first |
| Click outside the form | The form stays open |

### View Course Unit pop-up (`ViewCourseUnitModal`)

| Test | What should happen |
|---|---|
| Open "View" | Overview shows the details, assessment components and final weights |
| A value isn't set | Shown as **—** |
| Course Outline tab | The chapters, and each one's topics in study order with their number of classes |
| Syllabus tab | The syllabus can be opened, or "No syllabus document has been attached to this unit." |
| The unit can't be loaded | "Couldn't Load Course Unit" with the reason |
| The user isn't allowed to edit | No Edit Details button |

### Syllabus preview (`DocumentPreviewModal`)

| Test | What should happen |
|---|---|
| Click "View Syllabus" | A fresh link is fetched, and the document opens in the preview |
| The document can't be loaded | "Failed to load the syllabus document. Please try again." |
| The syllabus was removed in the meantime | "Syllabus is no longer attached to this unit" |

## 3. The whole page (Page: `app/academic/course-units/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Course Units Master (Curriculum)" and the list of units are shown |
| The list loads | Each row shows the code, name, credits, chapters, Mid / CW / CA and Attached or Missing, 10 to a page |
| The list can't be loaded | An error with the reason and a Retry button, not "No data yet" |
| Pick a programme | Only that programme's units are listed; clearing it shows every unit |
| The programmes can't be loaded | Says so |
| Search for "data" | One request once the typing stops; needs at least 2 letters |
| Filter Mid, CW or CA by Yes or No | Only matching units are listed, from page 1 |
| A unit has no syllabus | The row menu doesn't show View / Download Syllabus |
| The user isn't allowed to add / edit / delete | That button is hidden |
| Add a unit, then leave after step 1 | The new unit is in the list |
| Delete, then Cancel | Nothing is deleted |
| Delete, then confirm | "Course unit deleted successfully", and the row disappears |
| Delete a unit that is in use | The server's reason is shown, and the unit stays |
| Delete the only unit on the last page | The page before it is shown |

## 4. Data loading (Custom hooks: `useCourseUnits.ts`)

*The code that fetches and saves course unit data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of units | Asks the server for the right page, search, programme and filters |
| Opening a pop-up for a unit | Loads only that unit and its outline, and only once the pop-up is open |
| Editing, saving the outline or deleting | Saves to the server, then refreshes the list |
| Creating | Saves to the server, then refreshes the list |

## 5. Server requests (API calls: `lib/api/academic/courseUnit.ts`, `courseUnitOutlines.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the unit list | Includes the page and page size; search and filters only when used |
| Checking a code or name while editing | Leaves out the unit being edited |
| Saving unit details | Sent as a form with the syllabus file; values that aren't set are left out |
| Saving the course outline | Every chapter and topic is sent, in order, with the ids of the existing ones |
| The server sends back nothing | An empty list instead of a crash |
| Creating, editing or deleting | Sent to the right address; any server error is passed back to the page |
