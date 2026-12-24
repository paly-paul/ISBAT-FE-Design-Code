# Student: help corrections

11 pages. See [README.md](README.md) for how to read the tables.

## Refugee Status Approval (High)

`/student/refugee-approval`

| Section | The doc says | Change to |
|---|---|---|
| Purpose | Staff assign, approve and remove refugee status here | This page is only for approving pending requests |
| Assign refugee status | Fill in the country, refugee ID and document, then click Submit | Remove from this page. Requests are started from **Refugee Status** in the Student Master row menu |
| Remove refugee status | Open the record and click Remove | Move to the Student Master doc. It is done there: row menu, **Refugee Status**, then **Remove Status** |
| Constraints | "the refugee flag is set to 1…" | Say what the user sees: the status changes to Approved |

## Learning Mode (High)

`/student/learning-mode`

| Section | The doc says | Change to |
|---|---|---|
| Purpose | Staff can apply the change directly, without approval | Every change made here is submitted for approval |
| Apply for learning mode change | Remarks are optional | Remarks are required |
| Apply for learning mode change | Click **Submit** | Click **Submit for Approval** |
| Direct admin update | Choose a mode and click **Update** | Remove. This page has no Update button |
| Constraints | The direct update "takes effect immediately" | Remove |
| Throughout | Campus (1), Blended (2), Online (3) | Drop the numbers. Users don't see them |

## Service Tickets (High)

`/student/service-tickets`

| Section | The doc says | Change to |
|---|---|---|
| Raise, Edit and Delete a ticket (student) | How students manage their own tickets | Remove from this page's help. The page is for staff, who can't do these here |
| Respond to a ticket | Click **Save** | Click **Save & Notify** |

## Student Profile (High)

`/student/profile`

| Section | The doc says | Change to |
|---|---|---|
| Constraints | "The profile is a read-only view" | The photo and the ID card dates can be changed here |
| Documents | Shows documents uploaded against the student | Remove. There is no Documents tab |
| Missing | – | List the tabs: **Profile Info**, **Timeline**, **Academic Record**, **ID Card**, **Communication & Access** |
| Missing | – | Add that the student actions menu opens Batch Transfer, Programme Transfer and Learning Mode, plus Dropout Rejoin for dropout students |

## Batch Transfer (High)

`/student/batch-transfer`

| Section | The doc says | Change to |
|---|---|---|
| Execute batch transfer | "Enter optional remarks" | Remarks are required |
| Execute batch transfer | Click **Transfer** | Click **Execute Transfer** and confirm |

## Fee Structure Transfer (High)

`/student/fee-structure-transfer`

| Section | The doc says | Change to |
|---|---|---|
| Execute fee structure transfer | "Enter optional remarks" | Remarks are required |
| Execute fee structure transfer | Click **Transfer** | Click **Submit**, then **Confirm & Execute** |
| Constraints | "The ChangeAllSemesters flag controls…" | Tick **Fee change apply to previous semester also** to recalculate earlier semesters too |
| Constraints | "an outbox worker retries the rebuild automatically" | Use plain words, for example "ISMIS retries this automatically" |

## Student Master (Medium)

`/student/student-master`

| Section | The doc says | Change to |
|---|---|---|
| Purpose | Transfers and terminations are launched from here | The row menu has **View**, **Learning Mode**, **Refugee Status** and **Sponsor** |
| Batch transfer, Programme transfer, Fee structure transfer, Terminate student, Dropout rejoin / Student resume | Each opens its page from here | Remove. Batch and programme transfer and dropout rejoin can be opened from the student's profile; the others have their own pages |
| Learning mode change, Refugee status | Opens the Learning Mode or Refugee Approval page | Opens a pop-up on the same page |
| Student search and list | "Click a student to open their record" | Click **View** in the row menu |

## Dropout Rejoin (Medium)

`/student/intake-transfer`

| Section | The doc says | Change to |
|---|---|---|
| Execute dropout rejoin | Select the new semester and batch | Select the target semester, batch time, target batch and fee head. All four are required |
| Execute dropout rejoin | Click **Rejoin** | Click **Rejoin** on the row to open the student, then **Rejoin Student** to finish |

## Programme Transfer (Low)

`/student/prog-transfer`

| Section | The doc says | Change to |
|---|---|---|
| Execute programme transfer | Click **Transfer** | Click **Execute Transfer**, then **Confirm & Execute** |

## Passout Confirmation (Low)

`/student/passout-confirmation`

| Section | The doc says | Change to |
|---|---|---|
| Confirm passout | Click **Confirm** | Click **Confirm Passout** |

## Terminate Student (Low)

`/student/terminate-student`

| Section | The doc says | Change to |
|---|---|---|
| Terminate a student | "Enter remarks" | Remarks are optional |
| Terminate a student | Click **Terminate** | Click **Terminate Student**, then **Confirm & Terminate** |
| Constraints | "sets StudActive to Inactive…" | Say what the user sees: the student becomes inactive |
