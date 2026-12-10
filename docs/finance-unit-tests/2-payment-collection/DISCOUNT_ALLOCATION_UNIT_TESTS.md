# Discount Allocation: Unit Test Cases

**Page:** Finance → Payment Collection → Discount Allocation

Staff look up a student and see their current discount. If there is none, they assign one. If
there is one, they can edit its corporate and remarks, or cancel it from next semester or
immediately. A one-semester discount can't be edited or cancelled, only replaced.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out values. Each test gives one input and
checks the output.*

| Test | What should happen |
|---|---|
| Status label | 1 → "Active", 2 → "Cancelled", 3 → "Cancelled Immediately", any other number → "Status {n}", none → "—" |
| Status colour | Active green, none blue, anything else grey |
| Is it a one-semester discount (`isOneSemesterDiscount`) | Yes when it's Cancelled and was cancelled in the same semester it started; no otherwise |
| Cancelled Immediately (status 3) | Not a one-semester discount |
| Is a one-semester discount still in force (`oneSemesterDiscountInForce`) | Yes while the student is still in that semester, or when the current semester isn't known; no once they've moved on |

## 2. The forms and pop-ups (Components)

*The Cancel Discount pop-up is part of the page, so it's tested in part 3.*

## 3. The whole page (Page: `app/finance/discount-allocation/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they search, assign, edit and cancel.*

### Finding a student

| Test | What should happen |
|---|---|
| Type 1 or 2 characters | After a short pause: "Type at least 3 characters to search." |
| Results | Each shows the name, then "{ref no} · {phone} · {email}" |
| While searching | "Searching…" |
| No results | "No matching applications found." ("No applications found." with nothing typed) |
| Search fails | The error message; "You don't have access to search students…" when access is refused |
| Scroll to the bottom of the results | The next page of results loads |
| Pick a student | "Loaded: {name}" and the profile loads |
| While the profile loads | "Loading profile…" card |
| Profile won't load | The error message under the search box |
| Click Clear | The student and form are cleared, and "Form cleared." shows |

### Opened from Student Profile

| Test | What should happen |
|---|---|
| Link carries the student and the application | The student loads straight away and the link is cleared from the address bar |
| Link carries only the student | The page searches by the name and picks the result with the same student id |
| No result with the same id | Picks the only result with exactly that name, or the only result |
| Still no match, or the search fails | "Could not pre-load this student — please search for them." |

### The student card

| Test | What should happen |
|---|---|
| Student loaded | Name, programme, application number, campus, semester, batch, year, registration status, refugee, category and email |
| The profile has no programme, campus, batch or semester name | The name is looked up from the matching list |
| Applicant not yet a student | "Not Yet Enrolled" card and no discount form |

### Assigning a discount

| Test | What should happen |
|---|---|
| Student has no discount | "Apply Discount" form |
| Their last discount was cancelled | "Apply Discount" form, blank |
| While the discount loads | "Checking discount allocation…" |
| Discount can't be loaded | "Couldn't load this student's discount allocation." |
| Before a discount is picked | Calculation Type and Amount are blank, "Select a discount first" |
| Pick a discount | Its type and amount (or percentage) fill in, read-only, and a summary shows the discount, type, amount and duration |
| A one-semester discount | "Applies to one semester only — {semester}…" warning; duration "One semester" |
| A discount flagged as corporate | A required Corporate list (marked *) appears; each option reads "{code} — {name}" |
| Assign a corporate discount with no corporate picked | "This discount requires a corporate sponsor." under the field |
| Any other discount | No Corporate list, and `cooperateGuid` is sent as empty |
| Assign with no discount picked | "Please select a discount." |
| The discount's amount is 0 or less | "Amount/Percentage must be greater than 0." |
| The discount's percentage is over 100 | "Percentage cannot be more than 100." |
| Remarks box | Stops at 500 characters |
| Assign | Sends the discount, type, amount, corporate (as `cooperateGuid`), the student's current semester and remarks (blank as empty) |
| Assign succeeds | "Discount Assigned!" pop-up |
| Server says the amount, remarks or discount is wrong | The message shows under that field |
| Server's message mentions "corporate sponsor" | It shows under Corporate |
| Any other server error | "Couldn't Assign Discount" pop-up with the server's message |
| While saving | The button reads "Assigning…" and can't be clicked |
| No `add` permission | No Assign Discount button |

### A discount on record

| Test | What should happen |
|---|---|
| Active discount | Its name, "{type} · {amount}{%}", corporate as "{code} — {name}" (if it's a corporate discount) and remarks, with an "Active" badge |
| No amount on record | "· inherited from discount" |
| Click Edit Discount | The form opens with the discount locked and its type, amount, corporate and remarks filled in |
| Save the edit | Sends type, amount, corporate (as `cooperateGuid`) and remarks |
| Save a corporate discount with the corporate cleared | "This discount requires a corporate sponsor." under the field |
| Edit succeeds | "Discount Updated!" pop-up and the form closes |
| Edit fails | "Couldn't Update Discount" pop-up, or the message under its field |
| Click Discard | The form closes without saving |
| No `edit` permission | No Edit Discount button |
| No `cancel` permission | No Cancel Discount button |

### Cancelling a discount

| Test | What should happen |
|---|---|
| Click Cancel Discount | A pop-up with the discount and two choices |
| "Cancel from Next Semester" | Sends includeCurrentSemester=false; "The discount will be cancelled from next semester." |
| "Cancel Immediately" | Sends includeCurrentSemester=true; "The discount has been cancelled immediately." |
| After a cancel | The form is reset to blank |
| Cancel fails | The pop-up closes and "Couldn't Cancel Discount" shows with the server's message |
| Click ✕ | The pop-up closes and nothing is cancelled |

### One-semester discounts

| Test | What should happen |
|---|---|
| Student still in that semester | Badge "Active · One semester", "Applies to {semester} only", no Edit or Cancel |
| Click Assign New Discount | The Apply Discount form opens with "This replaces the current one-semester discount, {name}." |
| Click Back | Returns to the discount on record |
| Student has moved to a later semester | Treated as no discount: the Apply Discount form shows |

## 4. Data loading (Custom hooks: `hooks/student/useStudentDiscount.ts`)

*What each data hook loads, when it is allowed to run, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| The student's discount (`useStudentDiscount`) | Runs only once there is a student |
| Assign, edit or cancel | Each refreshes that student's discount |

## 5. Server requests (API calls: `lib/api/student/studentDiscount.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Load the discount (`getStudentDiscount`) | GET `/api/v1/students/{guid}/discount` |
| The student has no discount (not found) | Passed back as "nothing", not an error |
| Any other error | Passed back to the page |
| Assign (`assignStudentDiscount`) | POST `/api/v1/students/{guid}/discount` with the details |
| Edit (`updateStudentDiscount`) | PUT `/api/v1/students/{guid}/discount` with the details |
| Cancel (`cancelStudentDiscount`) | POST `/api/v1/students/{guid}/discount/cancel?includeCurrentSemester={true/false}` |
