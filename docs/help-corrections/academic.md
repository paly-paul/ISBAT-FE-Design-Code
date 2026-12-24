# Academic: help corrections

8 pages. See [README.md](README.md) for how to read the tables.

## Programme Approval (High)

`/academic/programme-approval`

| Section | The doc says | Change to |
|---|---|---|
| Purpose | An admin "either approves or rejects" programmes | The admin reviews and approves programmes, or deletes them. There is no reject action |
| Review full details | "Click a programme row to open the full details panel" | Click **View** in the row's actions menu |
| Approve programme | Open the programme, then click Approve | Click **Approve** in the row's actions menu and confirm |
| Reject programme | Open the programme and click Reject | Remove this section |
| Constraints | "Rejecting a programme does not create a separate 'rejected' status…" | Remove |
| Missing | – | Add **Delete**, in the row's actions menu for users with the delete permission |

## Session Movement (High)

`/academic/session-movement`

| Section | The doc says | Change to |
|---|---|---|
| Session list | Each row shows the scheduling status (CW1, MID, MOK, CW2, UE) | Each row shows the admission intake, programme, batch, semester, remarks and session movement |
| Check movement status | Click **Check Status** on a row | There is no such button. Eligibility is checked automatically, and the reason a session can't move is shown on the row |
| Move single session | Click **Move** | Click **Move Session** |
| Bulk move all sessions | Click **Move All** | Click **Bulk Session Movement** |
| Constraints | "The Move button is disabled for sessions already marked as moved" | Those sessions show **Session Movement Completed** instead of a button |

## Programme Master (High)

`/academic/programme-master`

| Section | The doc says | Change to |
|---|---|---|
| Create programme | Click **New Programme** | Click **Add Programme** |
| Create programme | Only code, name and level are required; programme group and faculty are optional | Programme group, faculty, number of course units, application fee, late fee and currency are required too. Specialization is optional |
| Create programme | Doesn't mention the intake | The intake is filled in from the current academic intake |
| Course unit allocation, Fee structure allocation | Open the **Course Units** tab or **Fee Structures** tab | The form has three steps: programme details, course units, then fee structures |
| Copy fee structure | Open the source programme, choose the target, click **Copy** | In the fee structure step of the programme you are filling in, pick an existing structure under **Copy Fee Code** |
| Delete programme | "blocked by usage guard" | "A programme that is in use cannot be deleted" |

## Batch Management (High, waiting for an answer)

`/academic/batch-management`

| Section | The doc says | Change to |
|---|---|---|
| Delete batch | "A batch with enrolled students cannot be deleted" | **Don't change yet.** The page warns but still allows Delete. The backend team needs to confirm the rule |
| Batch list, filters and summary | Lists six columns that can be filtered | Add **Programme Head** and **Status** |

## Intake Master (Medium)

`/academic/intake-master`

| Section | The doc says | Change to |
|---|---|---|
| Intake list and search | Tick **Current academic intake only** or **Current admission intake only** | Use the filter icon on the **Academic** or **Admission** column and choose Current |
| Intake list and search | With both ticked, the list shows intakes that match either one | With both chosen, only intakes that are current for both are shown |
| Create intake | Enter the duration in weeks | The duration is calculated from the semester dates and can't be typed |
| Create intake | "Intake type must be 1 (Spring) or 2 (Fall)" | "Choose Spring or Fall". Users don't see the numbers |

## Fee Structure (Medium)

`/academic/fee-structure`

| Section | The doc says | Change to |
|---|---|---|
| View fee structures | Lists the structures for a selected programme | Lists structures for all programmes. Filter by programme, Local / Foreign or status |
| Create fee structure | The description is optional | The description is required |
| Create fee structure | No button is named | Click **New Fee Structure** |
| Copy fee structure | Choose the source, choose the target programme, click **Copy** | Create a new structure, choose its programme, then pick the one to copy from under **Copy Fee Code** |

## Event Management (Medium)

`/student/event-management`

| Section | The doc says | Change to |
|---|---|---|
| Event list | Search by subject or filter by event date | Search by topic or event. There is no date filter |
| Create event | Click **New Event** | Click **Add Event** |
| Create event, Edit event | The fields are called subject and body | They are called **Topic** and **Event** |
| Delete event, Constraints | "soft-deleted and not physically removed from the database" | Remove. Saying the event no longer appears is enough |

## Announcement Management (Medium)

`/student/announcement-management`

| Section | The doc says | Change to |
|---|---|---|
| Announcement list | Filter by global or programme-scoped, search by subject | Search by subject or content. There is no such filter |
| Create announcement | Click **New Announcement** | Click **Add Announcement** |
| Create, Edit | The fields are called announcement date and body | They are called **Visible Upto** and **Announcement** |
| Create, Edit | Programme is required when the announcement is not global | Leave **Programme** empty to show it to all programmes, or choose one |
