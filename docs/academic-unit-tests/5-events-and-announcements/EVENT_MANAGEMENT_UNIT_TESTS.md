# Event Management: Unit Test Cases

**Page:** Academic → Events and Announcements → Event Management

The Event Management page lists academic calendar events shown to students, and lets staff add,
view, edit and delete them.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The form checks and helpers, tested one input at a time.*

| Test | What should happen |
|---|---|
| Topic left empty | "Topic is required" |
| Topic longer than 100 characters | "Topic must be 100 characters or fewer" |
| Event date left empty | "Event Date is required" |
| Event text left empty | "Event is required" |
| Event text longer than 5000 characters | "Event must be 5000 characters or fewer" |
| Event date is after today | Marked **Upcoming** |
| Event date is before today | Marked **Past** |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Add / Edit Event form (`EventFormModal`)

| Test | What should happen |
|---|---|
| Open "Add Event" | An empty form opens |
| Open "Edit" | "Edit Event" opens filled with the event's saved details |
| The event can't be loaded | "Couldn't Load Event" with "Failed to load event details." |
| Click Save with nothing filled in | Each required field shows its error, and nothing is saved |
| Fill everything correctly and Save | "Event Added!" with "The new event has been saved successfully." (or "Event Updated!") |
| Saving is in progress | The button says "Adding…" / "Updating…" and can't be clicked again |
| Save fails | "Couldn't Add Event" (or "Couldn't Update Event") with the reason |
| Click Cancel or ✕ | The form closes and nothing is saved |
| Click outside the form | The form stays open |

### View Event pop-up (`EventViewModal`)

| Test | What should happen |
|---|---|
| Open "View" | Shows the topic, date, Upcoming/Past badge and the event text |
| The event has no topic | Shown as "Untitled event" |
| The event can't be loaded | "Couldn't Load Event" with "Failed to load the event." |

## 3. The whole page (Page: `app/student/event-management/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Event Management" and the list of events are shown |
| The list loads | Each row shows the topic, event date and event text |
| Search for "exam" | Only events on the current page whose topic or text match are listed |
| Go to page 2 | The next 10 events are loaded |
| The user isn't allowed to add / edit / delete | That button is hidden |
| Delete, then Cancel | Nothing is deleted |
| Delete, then confirm | "Event deleted successfully", and the row disappears |
| Delete the only event on a later page | Goes back one page |
| Delete fails | "Failed to delete event" (or the server's message) |

## 4. Data loading (Custom hooks: `useEventManagement.ts`)

*The code that fetches and saves event data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of events | Asks the server for the right page and page size |
| Opening a pop-up for an event | Loads only that event, and only once the pop-up is open |
| Creating, editing or deleting | Saves to the server, then refreshes the list |

## 5. Server requests (API calls: `lib/api/student/eventManagement.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the event list | The request includes the page and page size (the server has no search) |
| The server sends back nothing | The page shows an empty list instead of crashing |
| Creating, editing or deleting | Sent to the right address; any server error is passed back to the page |
