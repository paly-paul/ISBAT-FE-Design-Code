# Student Statement: Unit Test Cases

**Page:** Finance → General → Student Statement

Staff find a student and see their full fee statement: who they are, how much is paid, pending and
still to come, and three lists (payment history, outstanding items and future payments). Receipts
can be viewed or printed, and a signed PDF of the statement can be opened.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The page's own money and currency helpers aren't exported, so they're checked through the page in
part 3. These shared helpers are checked on their own.*

### Search box reading (`statementSearchFilters` in `lib/api/student/studentStatement.ts`)

| Test | What should happen |
|---|---|
| Empty box | No filter (browse all students) |
| Contains "@" | Searches by email |
| Starts with +256, 256, 07 or 7 | Searches by phone, with spaces, dashes and brackets removed |
| Other digits, e.g. 027240104 | Searches by registration number |
| Anything else | Searches by name |
| Spaces around the text | Trimmed |

### Semester names (`semesterLabel` in `lib/semesterLabel.ts`)

| Test | What should happen |
|---|---|
| "Year One - Semester Two" | "Year 1 · Semester 2" |
| "Year 2 Sem 1" | "Year 2 · Semester 1" |
| Only a semester | "Semester 2" |
| A name that isn't a year or semester | Returned unchanged |
| Empty | Nothing |

### Permission message (`permissionDeniedMessage` in `hooks/users/useActionGuard.ts`)

| Test | What should happen |
|---|---|
| With a subject | "You don’t have permission to print receipts. Ask an administrator to grant it." |
| Without one | "…to print this. …" |

## 2. The forms and pop-ups (Components)

*The page has no pop-ups of its own. The receipt pop-up is shared with Payment History and is
replaced by a stand-in here; the tests only check what it is given.*

## 3. The whole page (Page: `app/finance/student-statements/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they search, switch views, filter and open receipts.*

### Finding a student

| Test | What should happen |
|---|---|
| No student picked | "No Student Statement Loaded" with the search tip |
| Click into the empty search box | Lists students straight away |
| Results | Name, then reg no, programme and batch |
| Searched by email or phone | That email or phone is shown in the result too |
| No match | "No students found matching your search" |
| More results available | Scrolling to the end loads the next page |
| Pick a student | Their statement loads and their name stays in the box |
| Type in the box again | The loaded student is cleared |
| Change Student | Clears the student and the box |
| Opened with `?studentGuid=` in the address | That student loads straight away and their name fills the box |
| Also `from=payment-console` and `applicationGuid` | A "Back to Payment Console" link that reopens the console on the same student |
| Without those | No back link |

### Loading and errors

| Test | What should happen |
|---|---|
| While loading | "Fetching student financial statement, ledgers, and transactions…" |
| Loading fails with a message | "Failed to Load Statement" and the server's message |
| Loading fails without one (or "not found") | "Unable to retrieve the student's statement records." |
| Search Another Student | Clears the student |

### Student card

| Test | What should happen |
|---|---|
| Card | Name, programme, photo or initials |
| Student no. and reg no. the same | One "Student / Reg. no." fact |
| They differ | "Student no." and "Reg. no." separately |
| Other facts | Current semester (as "Year 1 · Semester 2"), Batch, Admission type, Application ref. |
| No admission type | "Regular Student" |
| An empty fact | "—" |
| Nothing pending in any currency | "Balance cleared" |
| Anything pending | "Balance pending" |
| Pending rounds to 0.00 | Counts as cleared |
| Copy Reg No | Copies it and shows "Reg No copied to clipboard" |
| Copying fails | "Failed to copy Reg No" |
| No reg no | The Copy Reg No button can't be clicked |

### Views

| Test | What should happen |
|---|---|
| Default | Overview: the fee clearance chart and the statement lists |
| Analytics | The chart only, no lists |
| Ledger View | Three figure tiles and the lists, no chart |
| Tiles | Amount paid, Pending fee and Future payments, each per currency, with "{n} recorded payments", "{n} pending dues" and "{n} upcoming fees" |
| One item | "payment", "due", "fee" in the singular |

### Fee clearance chart

| Test | What should happen |
|---|---|
| Amount paid | From the fee summary once it has loaded; from the payment rows until then |
| Pending | Sum of the outstanding rows (rows that round to 0.00 are left out) |
| Future | Sum of the future payment rows |
| Currencies shown | Only UGX and USD that have money; UGX alone when there is none |
| Only one currency | "Paid so far and still due" |
| UGX and USD, today's USD rate known | "Shares weighed at 1 USD = UGX {rate}" |
| No rate today | The latest payment day's rate is used |
| No rate at all | "Shares count UGX only — no USD rate on file" |
| Centre figure | Paid share, e.g. "60%" "Paid" |
| Hover a slice or a figure | The centre shows that part's share and name |
| Pending sub-text when cleared | "Nothing overdue", and the badge reads "Cleared" |
| Pending when not cleared | "Fee clearance pending" |

### Statement lists

| Test | What should happen |
|---|---|
| Tabs | Payment History, Outstanding Items and Future Payments, each with its count |
| Default | Payment History, grouped by semester |
| Groups | Sorted by year then semester; only the latest semester open |
| Click a group | Opens or closes it |
| Two or more groups | "Expand all" / "Collapse all" |
| Type in the list filter | Every group opens so no match is hidden |
| All Records switch | One flat list with a Semester column |
| Row numbers | Run on across groups (1, 2, 3 … not restarting) |
| Payment with no semester | Put under the student's current semester; "General / Unassigned" when there is none |
| Outstanding row with no semester | "General / Unassigned" (not the current semester) |
| Future row with no semester | "Future Assessments" |

### Payment history

| Test | What should happen |
|---|---|
| Row | Payment code and date, receipt and method, amount and currency, USD amount, ledgers |
| An empty value | "—" |
| Ledgers | One line per ledger with its amount; the same ledger listed twice is added up |
| No ledgers | The category badge (NCHE green, Guild amber, Semester Fee blue, Advance Deposit purple, Application Fee cyan, else grey) |
| USD amount | Converted at the payment day's rate |
| A USD payment | Shown as is |
| No rate for that day | "—", "No exchange rate recorded for {date}" on hover |
| Group and footer totals | "Total (USD)" |
| Some payments couldn't be converted | A warning, "{n} payments have no exchange rate … not included in this total" |
| All Currencies switch | Also "Paid in UGX … · KES …" |
| Footer | "Showing {n} of {total} payment records" |
| Category filter | Semester Fee, NCHE Fee, Guild Fee, Advance Deposit or Application Fee |
| List filter | Matches receipt, payment code, method, semester, ledger or category |
| Nothing recorded | "No payments recorded" |
| Filters match nothing | "No matching payments" with a "Clear filters" button that clears both |

### Receipt actions

| Test | What should happen |
|---|---|
| View Receipt | Opens the receipt pop-up with the payment, the student and the programme |
| Print Receipt with `print` permission | Opens it set to print |
| Print Receipt without it | "You don’t have permission to print receipts. Ask an administrator to grant it." |
| Copy Receipt # | Only when there is a receipt; "Receipt Number copied to clipboard" |
| Copy Code | Only when there is a payment code; "Payment Code copied to clipboard" |
| Close the receipt | Pop-up closed and print switched off |

### Outstanding items

| Test | What should happen |
|---|---|
| Row | Description (or "Fee Assessment"), semester, category badge, amount in red, currency |
| No currency | "UGX" |
| Group header | "{n} dues" and the total per currency |
| Footer | "Showing {n} of {total} outstanding items" and "Total Current Outstanding: UGX … • USD …" |
| Nothing owed | "Fully settled" |
| Filters match nothing | "No matching items" |

### Future payments

| Test | What should happen |
|---|---|
| Row | Description, semester, amount due, currency |
| No category filter | The category dropdown is hidden on this tab |
| Group header | "{n} scheduled" and the total per currency |
| Footer | "Showing {n} of {total} future payments" and "Total Future Due" |
| None | "No future payments" |
| Filter matches nothing | "No matching scheduled items" |

### Statement PDF

| Test | What should happen |
|---|---|
| No student | The PDF button can't be clicked |
| With `print` permission | Opens the student's signed PDF in a new tab and shows "Opening official signed statement PDF…" |
| Without it | "You don’t have permission to print student statements. …" and nothing opens |

## 4. Data loading (Custom hooks: `hooks/student/useStudentStatement.ts`)

*What each data hook loads and when it is allowed to run.*

| Test | What should happen |
|---|---|
| Search (`useStudentStatementSearch`) | 15 per page; trimmed text in the key; runs only while no student is picked |
| Next page | Asked for only while fewer rows are loaded than the total |
| Statement (`useStudentStatement`) | Runs only once there is a student |
| Fee summary (`useStudentFeeSummary`) | Runs only once there is a student |
| Dropout Rejoin scope | Kept apart from the normal statement in the saved data |

## 5. Server requests (API calls: `lib/api/student/studentStatement.ts`)

*The exact requests sent to the server, and how the reply is tidied.*

| Test | What should happen |
|---|---|
| Search (`searchStudentStatement`) | GET `/api/v1/students/studentstatement/search` with the one filter, pageNumber and pageSize |
| No results | An empty page, not an error |
| Statement (`getStudentStatement`) | GET `/api/v1/students/studentstatement/{guid}` |
| Dropout Rejoin scope | GET `/api/v1/students/dropout-rejoin/statement/{guid}` |
| Application fee paid | Added as an "Application Fee" payment row |
| Application fee unpaid (0.00, no receipt) | Not added |
| Already in the payment list | Not added twice |
| Outstanding row with no category | NCHE (3) or Guild (4) by its description, else Semester Fee (1) |
| Future row's amount | Taken from `outstanding` when `amountDue` is missing, else 0 |
| Missing lists | Treated as empty |
| Fee summary (`getStudentFeeSummary`) | GET `…/{guid}/fee-summary` |
| PDF link (`getStudentStatementPdfUrl`) | `…/{guid}/pdf` |
| The server returns an error | The error's message is passed back to the page |
