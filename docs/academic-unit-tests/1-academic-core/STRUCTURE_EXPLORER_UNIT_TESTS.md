# Structure Explorer: Unit Test Cases

**Page:** Academic → Academic Core → Structure Explorer

Staff look up a programme, course unit, batch or lecturer and see everything linked to it in the
current intake. Names in the details are links, so they can move from a programme to one of its
batches or course units. Nothing can be changed here.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions inside the page, checked through what the page shows.*

| Test | What should happen |
|---|---|
| Counting | "1 program", "2 programs"; "1 batch", "2 batches" |
| A missing or blank value | Shown as **—** |
| Show a date | `2026-01-13T00:00:00` is shown as **13/01/2026** |
| How far a batch has got | 2 of 8 semesters completed is **25% complete** |

## 2. The details (Components)

*What shows on the right for each kind of item.*

### Program

| Test | What should happen |
|---|---|
| Pick a program | Code, name, faculty, duration, and the number of semesters and course units |
| Its semesters | A table of course units for each: code, name, credits, type, category and elective |
| Pick one semester | Only that semester's course units; "All" brings the rest back |
| Current intake batches | Batch, intake, specialization, current semester, batch time and status |
| Fee codes | Code, description, Local or Foreign, Active or Inactive |
| A part has nothing in it | Says so, e.g. "No fee codes are set up for this program." |

### Course unit

| Test | What should happen |
|---|---|
| Pick a course unit | Code, name, credits, and "Taught in {n} programs" |
| Each program | Its code, name, faculty, semesters and current intake batches, or "None this intake" |
| Filter by program or faculty | Only matching programs, with "Showing {n} of {m}" |
| The filter matches nothing | "No program matches “…”." |
| It isn't in any program | "This course unit isn’t allocated to any program." |

### Batch

| Test | What should happen |
|---|---|
| Pick a batch | Program, faculty, semester, specialization, batch time, in-charge, programme head, dates and status |
| Admission types | The number of lateral entry and credit exemption students |
| Semester progress | Every semester as Completed, Current or Not Started, with the students registered and dropped out |
| A semester that hasn't started | "Not started yet", with no numbers |

### Lecturer

| Test | What should happen |
|---|---|
| Pick a lecturer | Name, designation, department, campuses, skills and total load for the term |
| Course units | Code, name and load |
| Timetable | Day, time, room, shift, course units and batches, students and load |
| Switch between Term 1 and Term 2 | The details change to that term |
| The name isn't known | **—** |

## 3. The whole page (Page: `app/academic/structure-explorer/page.tsx`)

*The full page as staff use it, with a fake server behind it.*

### Finding an item

| Test | What should happen |
|---|---|
| Open the page | "Find by" is Program, nothing is listed, and nothing is requested |
| Change "Find by" | The search box empties and searches that kind instead |
| Find by lecturer | Term 1 and Term 2 buttons are shown, starting on Term 1 |
| Type a search quickly | One request, after the typing pauses |
| The matches | How many there are, with the code or name and a short detail for each |
| A new search or term is still loading | "Loading…", not the last search's matches or "Nothing matches" |
| No match | "Nothing matches “…”." |
| Course units and batches | 10 to a page; a new search starts from page 1 |
| Press Enter | Searches straight away and opens the exact match, otherwise the first one |
| Press Enter with no match | Nothing is opened |
| Click a match | Its details show on the right |
| Click ✕ in the search box | The matches are cleared; the open details stay |
| The list can't be loaded | The server's reason, in red |
| The user isn't allowed to view | The server's message is shown |

### Moving between items

| Test | What should happen |
|---|---|
| Nothing picked | "Search for a program on the left and pick it to see everything linked to it." |
| The details are loading, or can't be loaded | "Loading the program…", or the reason |
| Click a linked course unit, program or batch | Opens it, and the trail at the top shows where the user came from |
| Click Back | The previous item |
| Click a step in the trail | That item; the steps after it are removed |
| A link leads to an item already in the trail | Goes back to it instead of adding it twice |
| Go back to a lecturer | Opens on the term it was on |
| Pick a new item from the list, or change "Find by" | The trail starts again |

## 4. Data loading (Custom hooks: `useStructureExplorer.ts`)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| The four lists | Only the kind being searched is loaded, and only once something is searched |
| The four details | Load only once an item is picked; opening the same one again uses what was already loaded |
| Lecturers | Loaded separately for each term |

## 5. Server requests (API calls: `lib/api/academic/structureExplorer.ts`)

*The exact requests sent to the server. All start with `/api/v1/academic/structure`.*

| Test | What should happen |
|---|---|
| Programs | GET `/programs` with the search |
| Course units and batches | GET `/course-units` or `/batches` with the page, page size and search |
| Lecturers | GET `/lecturers` with the term and search |
| One item | GET the same address followed by the item's ID; a lecturer's also has the term |
| The server sends back nothing | An empty list instead of a crash |
