# Programme Master: Unit Test Cases

**Page:** Academic → Programme Master → Programme Master

The Programme Master page lists the approved programmes with their group, level, faculty and status.
Staff can search, filter, add, view and edit programmes, and look at a programme's curriculum and
specializations. Adding and editing is a three-step form: Programme Details, Course Unit Allocation
and Semester-wise Fee Structure. A new programme waits on the Programme Approval page before it
shows here. Programmes can't be deleted or exported from this page.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The form checks, tested one input at a time.*

| Test | What should happen |
|---|---|
| Programme code left empty, or only spaces | "Programme Code is required" |
| Programme name left empty, or only spaces | "Programme Name is required" |
| Typing past the limit | The code box stops at 25 characters and the name at 150 |
| No group, level, faculty, intake or currency picked | "Please select a Programme Group" / "… a Programme Level" / "… a Faculty" / "… an Intake" / "… a Currency" |
| The faculty has no campus | "This faculty has no campus. Set one in Faculty Master first." |
| No. of Course Units left empty | "No. of Course Units is required" |
| No. of Course Units 0, below 0 or 2.5 | "No. of Course Units must be a whole number greater than 0" |
| Application or late fee left empty | "Application Fee is required" / "Late Fee is required" |
| Application or late fee below 0 | "Application Fee can't be negative" / "Late Fee can't be negative" |
| Application or late fee of 0 | Accepted |
| Fee code longer than 50 characters, or description longer than 100 | Can't be typed past the limit |
| A fee amount below 0 | An error shows, and nothing is saved |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Add / Edit Programme, the form as a whole (`ProgrammeModal`)

| Test | What should happen |
|---|---|
| Open "Add Programme" | Step 1 opens empty, with the current intake picked and the status Active |
| Open "Edit" | All three steps are filled with the programme's saved details |
| Edit is still loading | A loading message, not an empty form |
| Edit can't load the programme | "Couldn't Load Programme" with the reason, not an empty form that can be saved |
| A list for a dropdown can't be loaded | Says so under that box |
| Click Back | Goes to the previous step and keeps what was typed |
| Saving is in progress | The button shows "Saving…" / "Updating…" and can't be clicked again |
| Saving a new fee structure from Edit is in progress | The button can't be clicked again |
| A save fails | "Couldn't Save Programme" with the reason; Try Again returns to the filled form |
| Click Cancel or ✕ with nothing changed | The form closes |
| Click Cancel or ✕ with changes | Asks whether to discard them first |
| Close the form while it is saving, then open Add again | An empty form opens, not tied to the last programme |
| Click outside the form | It stays open |

### Step 1: Programme Details

| Test | What should happen |
|---|---|
| Pick a level when adding | Fills in the application fee, late fee and currency, and sets the number of semesters; years, semesters and minimum credits show under the box |
| Pick a faculty | Its campus shows beside it and can't be typed over |
| Add: Save & Continue | Saves the programme, "Programme details saved", and goes to step 2 |
| Add: go back to step 1 after saving | The fields are locked, and continuing doesn't create a second programme |
| Edit: Update Basic Details with changes | Saves them, "Basic details updated successfully", and goes to step 2 |
| Edit: Update Basic Details with nothing changed | Goes to step 2 without saving |
| Edit: a saved fee of 0 | Shows 0, and the programme can be saved without retyping it |
| Code already used | The server's message shows under the code, on step 1 |
| The level, group, intake or a specialization was removed | A message under that field asks for another one |

### Step 2: Course Unit Allocation

| Test | What should happen |
|---|---|
| Add a course unit | It goes to the end of the semester's list and can't be added to another semester |
| A semester before this one has no units | A warning names it, and units can't be added here yet |
| Pick the category "Specialization" for a unit | Its Specialization box opens, with the ones picked in step 1 |
| Change the category to anything else | The Specialization box is emptied and locked |
| Edit: open a unit saved with a specialization | That specialization is shown, and saving keeps it |
| Remove a specialization in step 1 | It is also cleared from the units that had it |
| Add: Save & Continue | Saves all units in one go, "Course units saved", and goes to step 3 |
| Add: continue with no units | Goes to step 3 without saving |
| Add: continue with no units, come back and add some | They are saved |
| Add: skip to step 3 with units not saved yet, then Save Programme | Says the course units aren't saved yet and goes back to step 2 |
| Edit: Update Course Units | Saves the full list, "Course units updated successfully", and goes to step 3 |
| Click ⓘ on a unit | Shows its syllabus, taught by and outline |
| Remove the last semester | Asks first, and says how many units and fee lines go with it |
| Remove any other semester | A message says to remove the last one first |

### Step 3: Semester-wise Fee Structure

| Test | What should happen |
|---|---|
| Leave it untouched | It is optional: the programme saves without a fee structure |
| Start one without its code or description | The save button is disabled |
| A fee item has no ledger or currency | "Select a currency and ledger for every fee item before saving", and the button is disabled |
| Add a fee item | Starts with the structure's base currency |
| Change the base currency | Items still on the old one follow; ones picked by hand stay |
| Move an item up, down or by dragging | Its priority follows its new position |
| Pick a "Copy Fee Code" | Copies the fees and discounts, not the code and description; a message says how many lines had no matching semester |
| Add: Save Programme | "Programme Saved!", and says it is waiting for approval |
| Edit: Update Fee Structure | Updates the saved ones, creates the new ones, then "Programme Updated!" |
| Edit: the fee structure is inactive | It stays inactive after saving |
| Edit: a fee structure that is already saved | Has no remove button here (deleting is done on the Fee Structure page) |
| One of several fee structures fails, then try again | Only the ones not saved yet are sent |
| Edit: go on with Next or the step tabs without updating, then finish | Says which step has unsaved changes; nothing is dropped silently |

### View Programme pop-up (`ViewProgrammeModal`)

| Test | What should happen |
|---|---|
| Open "View" | Shows "Loading programme details…", then the Overview, Course Unit Allocation and Fee Structure tabs |
| Course Unit Allocation tab | Each semester's units with their type, category and specialization |
| Fee Structure tab | Each structure's discount, programme-level fees and the fees of each semester with their total |
| No semesters or no fee structures | A message says so |
| A value isn't set | Shown as **—** |
| It can't be loaded | "Couldn't Load Programme" |
| The user is allowed to edit | "Edit Details" is shown and opens the edit form; otherwise it is hidden |

### Specializations (`SpecializationModal`) and Curriculum (`CurriculumModal`)

| Test | What should happen |
|---|---|
| Open "Specializations" | The programme's name and code, the number of specializations, and their names |
| None added | "No specializations yet", and where to add them |
| Symbols in the pop-up | "—" and "→" show properly, not as "â€”" and "â†’" |
| Specializations can't be loaded | "Couldn't load specializations" |
| Open "Curriculum" | The programme's course units, grouped by semester |
| No course units | "No course units assigned to this programme yet." |
| The curriculum can't be loaded | Says so with the reason, not "No course units assigned…" |

## 3. The whole page (Page: `app/academic/programme-master/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Programme Master" and the list of programmes are shown |
| The list loads | Each row shows the code, name, group, level with years and semesters, faculty, accreditation date, No IA and status, 10 to a page |
| The list can't be loaded | An error with the reason and a Retry button, not "No data yet" |
| Search for "bit" | The server is asked for matching programmes, from page 1 |
| Search with just 1 letter | Nothing happens yet (needs at least 2) |
| Type a word quickly | One search once the typing stops, not one per letter |
| Pick a search result | The View pop-up opens; closing it returns to the same search |
| Filter by group, level, faculty or status | Only matching programmes are listed, from page 1; one choice per filter |
| No programmes | "No data yet"; with a search or filter, "No results found" and a Clear filters button |
| Row menu | View, Edit, Curriculum and Specializations; no Delete |
| The user isn't allowed to add | "Add Programme" is hidden |
| The user isn't allowed to edit | Edit and Specializations are hidden; View and Curriculum stay |

## 4. Data loading (Custom hooks: `useProgramMaster.ts`, `useProgramCourseUnits.ts`)

*The code that fetches and saves programme data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of programmes | Asks the server for the right page, search and filters |
| Opening a pop-up for a programme | Loads only that programme, and only once the pop-up is open |
| Editing details or course units | Saves to the server, then refreshes the list and the programme's details |
| Creating | Saves to the server, then refreshes the Programme Approval list, so the new programme is waiting there |

## 5. Server requests (API calls: `lib/api/academic/programMaster.ts`, `programCourseUnits.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the programme list | Includes the page and page size; search and filters only when used |
| The server sends back nothing | An empty list instead of a crash |
| Creating a programme | Sends the details as a form; values that aren't set are left out |
| Saving course units | Each unit goes with its semester, type, category and specialization |
| Saving a fee structure | Each fee goes with its semester, ledger, currency, priority and amount |
| Any save | Sent to the right address; any server error is passed back to the page |
