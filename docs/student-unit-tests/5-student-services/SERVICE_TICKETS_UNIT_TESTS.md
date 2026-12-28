# Service Tickets: Unit Test Cases

**Page:** Student → Student Services → Service Tickets

The list of requests students have raised, such as a missing transcript or a library card that
doesn't work. Staff open a ticket, move it to another category if needed, change its status and write
a response. Every save notifies the student in the app and by email.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and check values. They live inside the page,
so they're checked through what the page shows.*

| Test | What should happen |
|---|---|
| Status name | "InProgress" from the server shows as "In Progress" |
| Status colour | Open amber, In Progress blue, Closed green, Pending orange, anything else grey |
| Dates | Day, short month and year, with the time in the ticket panel; "—" when there's none |
| Reason for a failure | The server's words; a plain sentence when it gave none |

## 2. The forms and pop-ups (Components)

*Each piece tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Ticket panel: opening

| Test | What should happen |
|---|---|
| Click Open on a ticket | "Loading ticket…", then the ticket |
| What it shows | The student's name and registration number, the status, when it was raised, the category and the student's own words |
| The form | The ticket's category, status and earlier response are already filled in |
| The ticket no longer exists | The panel closes, "Ticket Not Found", and the list loads again |
| It can't be loaded for another reason | The reason, with a Retry button |
| The ticket's category is no longer in the list | The ticket's own category still shows, not another one |
| Categories or statuses can't be loaded | Says so under the dropdown, with the reason |

### Ticket panel: the form

| Test | What should happen |
|---|---|
| Nothing changed | Save & Notify can't be clicked, and says "Nothing has changed." |
| Change the category, status or response | Save & Notify can be clicked |
| Change it back | Save & Notify can't be clicked again |
| Response | Stops at 5,000 characters, with a count that turns amber above 4,500 |
| Closed Date | Shown only when the ticket was closed before and the status picked is Closed |

### Ticket panel: saving

| Test | What should happen |
|---|---|
| Click Save & Notify | Sends the category, status and response; the panel closes and "Ticket Updated!" shows the ticket code |
| While it's saving | "Saving...", and nothing in the panel can be changed or closed |
| The ticket, category or student is gone | The panel closes, "Ticket Not Found", and the list loads again |
| The user no longer has access | "You no longer have access to manage service tickets." |
| Any other refusal | "Couldn't Save Ticket" with the server's message |
| After a refusal that keeps the panel open | The category, status and response entered are still there, even if the ticket can't be loaded again or was changed by someone else |

### Ticket panel: closing

| Test | What should happen |
|---|---|
| Click ✕ or Cancel with changes | Asks "Discard changes?" first |
| Click ✕ or Cancel with no changes | Closes straight away |
| Click outside the panel | Stays open |

## 3. The whole page (Page: `app/student/service-tickets/page.tsx`)

*The full page as staff use it, with a fake server behind it.*

### The list

| Test | What should happen |
|---|---|
| Open the page | Every ticket, 10 to a page, with the total beside "Ticket Queue" |
| Each row | Ticket code, student name and registration number, category, date and status |
| A name, number or category is missing | "—" |
| Still loading | "Loading tickets..." |
| No tickets | "No tickets match the current filters." |
| Loading fails | "Couldn't load tickets" with the reason and a Retry button, and no old rows |
| Go to the next page | Loads that page; the rows are dimmed until it arrives |
| A save empties the last page | Goes back to the last page that has tickets |

### Filters

| Test | What should happen |
|---|---|
| Status | "All statuses", then the statuses from the server |
| Category | "All categories", then the categories from the server |
| Pick a status or category | Loads the matching tickets from page 1 |
| Pick both | Both are sent together |
| No filters set | Clear can't be clicked |
| Click Clear | Both filters are emptied and every ticket is back |
| Nothing matches the filters | The empty message, with a button to clear the filters |
| Statuses or categories can't be loaded | Says so under the filter, with the reason; the list still works |

## 4. Data loading (Custom hooks)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| The statuses (`useTicketStatuses`) | Loaded once and kept |
| The list (`useServiceTicketQueue`) | Loads again when a filter or the page changes; the old rows stay until the new ones arrive |
| One ticket (`useServiceTicket`) | Loads only once a ticket is opened, and again each time it's opened |
| After saving (`useUpdateServiceTicket`) | The list and the ticket are loaded again, whether the save worked or not |

## 5. Server requests (API calls)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| The statuses | GET `/api/v1/students/enums/ticket-statuses` |
| The categories | GET `/api/v1/students/service-categories/dropdown` |
| The list | GET `/api/v1/students/service-tickets` with the page and page size; status and category only when picked |
| One ticket | GET `/api/v1/students/service-tickets/{ticket}` |
| Saving | PUT `/api/v1/students/service-tickets/{ticket}` with the category, the status name and the response |
| The server sends nothing back | An empty list, not a crash |
| Mock mode | Sample data, and nothing is sent. A saved ticket shows its new status and response |
