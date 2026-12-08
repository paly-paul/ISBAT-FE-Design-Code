# Announcement Management: Unit Test Cases

**Page:** Academic → Events and Announcements → Announcement Management

The Announcement Management page lists announcements shown to students, either to everyone or to
one programme, and lets staff add, view, edit and delete them, with an optional attachment.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Programme of a campus-wide announcement | **All Programmes** |
| Programme of an announcement whose programme was removed | **Programme unavailable** |
| Table preview of `<p>Fee <b>due</b> &amp; payable</p>` | **Fee due & payable** (tags removed, `&amp;` turned back into &) |
| Body with an image | The first image is used as the row's thumbnail |
| Body with no image, or the image fails to load | A "No image" tile |
| Subject left empty | "Subject is required" |
| Subject longer than 150 characters | "Subject must be 150 characters or fewer" |
| Visible Upto left empty | "Visible Upto is required" |
| Announcement text left empty | "Announcement is required" |
| Attachment with no file extension | "Attachment must have a file extension" |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Add / Edit Announcement form (`AnnouncementFormModal`)

| Test | What should happen |
|---|---|
| Open "Add Announcement" | An empty form opens; Programme shows "All Programmes" |
| Open "Edit" | "Edit Announcement" opens filled with the saved details |
| Edit an announcement | Subject can't be changed ("Subject cannot be changed after creation") |
| Edit one with an attachment | "Current attachment" is shown; it can be replaced but not removed |
| Pick a new file while editing, then undo | "Keep the current attachment" puts the old one back |
| The announcement can't be loaded | "Couldn't Load Announcement" with "Failed to load announcement details." |
| Fill everything correctly and Save | "Announcement Added!" with "The new announcement has been saved successfully." (or "Announcement Updated!") |
| Saving is in progress | The button says "Adding…" / "Updating…" and can't be clicked again |
| Save fails | "Couldn't Add Announcement" (or "Couldn't Update Announcement") with the reason |
| Click Cancel or ✕ | The form closes and nothing is saved |
| Click outside the form | The form stays open |

### View Announcement pop-up (`AnnouncementViewModal`)

| Test | What should happen |
|---|---|
| Open "View" | Shows the subject, programme, Visible Upto date and the full text |
| Visible Upto is in the future | "Visible to students" |
| Visible Upto has passed | "No longer visible" |
| The announcement can't be loaded | "Couldn't Load Announcement" with "Failed to load the announcement." |

### Attachment preview (`DocumentPreviewModal`)

| Test | What should happen |
|---|---|
| Click the attachment icon on a row | The file opens in the preview, titled "Attachment — {subject}" |
| The row has no attachment | No attachment icon |

## 3. The whole page (Page: `app/student/announcement-management/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Announcement Management" and the list are shown |
| The list loads | Each row shows the thumbnail, subject and preview, programme, Visible Upto and attachment |
| Search for "fee" | After a short pause, every page is searched by subject and text, and the list goes back to page 1 |
| While the search is loading | A loading row is shown instead of the old results |
| The user isn't allowed to add / edit / delete | That button is hidden |
| Delete, then confirm | "Announcement deleted successfully", and the row disappears |
| Delete the only announcement on a later page | Goes back one page |
| Delete fails | "Failed to delete announcement" (or the server's message) |

## 4. Data loading (Custom hooks: `useAnnouncementManagement.ts`)

*The code that fetches and saves announcement data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of announcements | Asks the server for the right page, page size and search |
| Opening a pop-up for an announcement | Loads only that announcement, and only once the pop-up is open |
| Creating, editing or deleting | Saves to the server, then refreshes the list |

## 5. Server requests (API calls: `lib/api/student/announcementManagement.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the list | The request includes the page, page size and search, and leaves out an empty search |
| Saving with an attachment | The file is sent along with the announcement details |
| "All Programmes" picked | No programme is sent (it's campus-wide) |
| The server sends back nothing | The page shows an empty list instead of crashing |
| Creating, editing or deleting | Sent to the right address; any server error is passed back to the page |
