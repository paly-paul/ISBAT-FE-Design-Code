# Repetition Tag: Unit Test Cases

**Page:** Academic → Course Unit Master → Repetition Tag

The Repetition Tag page ("Course Units Repetition Tag") lists the tags that mark course units as the
same subject taught under different codes. Each tag has a code, a description and a programme level.
Staff can search, create, view, edit and delete tags.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The form checks, tested one input at a time.*

| Test | What should happen |
|---|---|
| Tag code left empty, or only spaces | "Repetition Tag Code is required" |
| Description left empty, or only spaces | "Description is required" |
| No programme level picked | "Please select a Programme Level" |
| Type "rt cu 1" as the code | Becomes **RTCU1** (capitals, no spaces) |
| Typing past the limit | The code box stops at 50 characters and the description at 100 |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Add / Edit Repetition Tag form (`RepTagFormModal`)

| Test | What should happen |
|---|---|
| Open "Add Repetition Tag" | An empty form opens |
| Open "Edit" | "Loading repetition tag details…", then the form filled with the tag's saved details |
| Edit can't load the tag | "Couldn't Load Repetition Tag" with the reason |
| The programme levels can't be loaded | Says so under the Programme Level box |
| Click Save with nothing filled in | Each required field shows its error, and nothing is saved |
| Correct a field | Its error goes away |
| Code already used | "A repetition tag with this code already exists." under the code |
| The programme level was removed | "This programme level no longer exists. Pick another one." |
| Any other failure | "Couldn't Add Repetition Tag" (or "Couldn't Update…") with the reason; Try Again returns to the filled form |
| Fill everything correctly and Save | "Repetition Tag Added!" (or "Repetition Tag Updated!") |
| Saving is in progress | The button shows "Adding…" / "Updating…" and can't be clicked again |
| Close the form while it is saving, then open Add again | An empty form opens, not the last tag's success message |
| Click Cancel or ✕ with nothing changed | The form closes |
| Click Cancel or ✕ with changes | Asks whether to discard them first |
| Click outside the form | The form stays open |

### View Repetition Tag pop-up (`ViewRepTagModal`)

| Test | What should happen |
|---|---|
| Open "View" | Shows the tag's code, description and programme level |
| It can't be loaded | "Couldn't Load Repetition Tag" with the reason |
| The user is allowed to edit | An **Edit** button is shown and opens the edit form |
| The user isn't allowed to edit | No Edit button |

## 3. The whole page (Page: `app/academic/repetition-tag/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Course Units Repetition Tag" and the list of tags are shown |
| The list loads | Each row shows the code, description and programme level, 10 to a page |
| The list can't be loaded | An error with the reason and a Retry button, not "No data yet" |
| Search for "rep" | The server is asked for matching tags, from page 1 |
| Search with just 1 letter | Nothing happens yet (needs at least 2) |
| Type a word quickly | One search once the typing stops, not one per letter |
| Pick a search result | The View pop-up opens for that tag |
| Filter by one or more programme levels | Only tags for those levels are listed, from page 1 |
| No tags | "No data yet"; with a search or filter, "No results found" and a Clear filters button |
| The user isn't allowed to add / edit / delete | That button is hidden |
| Add a tag | The new tag is in the list straight away |
| Delete, then Cancel | Nothing is deleted |
| Delete, then confirm | "Repetition tag deleted successfully", and the row disappears |
| Delete a tag that course units still use | A message says which tag, and to clear it in Course Units first |
| Delete the only tag on the last page | The page before it is shown |

## 4. Data loading (Custom hooks: `useRepetitionTags.ts`)

*The code that fetches and saves tag data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of tags | Asks the server for the right page, search and level filter |
| Opening a pop-up | Loads only that tag, and only once the pop-up is open |
| Editing or deleting | Saves to the server, then refreshes the list and the Course Units tag picker |
| Creating | Saves to the server, then refreshes the same two lists |

## 5. Server requests (API calls: `lib/api/academic/repetitionTag.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the tag list | Includes the page and page size; search and levels only when used, levels one by one |
| The server sends back nothing | An empty list instead of a crash |
| Creating or editing | Sends the code, description and programme level, without spaces around them |
| Creating, editing or deleting | Sent to the right address; any server error is passed back to the page |
