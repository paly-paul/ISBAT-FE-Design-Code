# Repetition Tag: Unit Test Cases

**Page:** Academic → Course Unit Master → Repetition Tag

The Repetition Tag page ("Course Units Repetition Tag") lists the tags used to mark a course unit
that is repeated across programme levels, and lets staff create, view, edit and delete them.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The form checks, tested one input at a time.*

| Test | What should happen |
|---|---|
| Tag code left empty | "Repetition Tag Code is required" |
| Tag code longer than the limit | "Repetition Tag Code must not exceed {max} characters" |
| Description left empty | "Description is required" |
| Description longer than the limit | "Description must not exceed {max} characters" |
| Code and description only spaces | Treated as empty |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Add / Edit Repetition Tag form (`RepTagFormModal`)

| Test | What should happen |
|---|---|
| Open "Add Repetition Tag" | An empty form opens |
| Open "Edit" | The form opens filled with the tag's saved details |
| Click Save with nothing filled in | Each required field shows its error, and nothing is saved |
| Code already used | "A repetition tag with this code already exists." |
| Fill everything correctly and Save | "Repetition Tag Added!" (or "Repetition Tag Updated!") message |
| Saving is in progress | The button can't be clicked again |
| Click Cancel or ✕ | The form closes and nothing is saved |
| Click outside the form | The form stays open |

### View Repetition Tag pop-up (`ViewRepTagModal`)

| Test | What should happen |
|---|---|
| Open "View" | Shows the tag's code, description and programme level |
| The user is allowed to edit | An **Edit** button is shown and opens the edit form |
| The user isn't allowed to edit | No Edit button |

## 3. The whole page (Page: `app/academic/repetition-tag/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The title "Course Units Repetition Tag" and the list of tags are shown |
| The list loads | Each row shows the code, description and programme level |
| Search for "rep" | Only tags whose code or description match are listed |
| Search with just 1 letter | Nothing happens yet (needs at least 2) |
| Filter by programme level | Only tags for that level are listed |
| No tags | An empty message is shown |
| The user isn't allowed to add / edit / delete | That button is hidden |
| Delete, then Cancel | Nothing is deleted |
| Delete, then confirm | "Repetition tag deleted successfully", and the row disappears |

## 4. Data loading (Custom hooks: `useRepetitionTags.ts`)

*The code that fetches and saves tag data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading a page of tags | Asks the server for the right page, search and level filter |
| Creating, editing or deleting | Saves to the server, then refreshes the list |

## 5. Server requests (API calls: `lib/api/academic/repetitionTag.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the tag list | The request includes the page, search and filter, and leaves out empty ones |
| The server sends back nothing | The page shows an empty list instead of crashing |
| Creating, editing or deleting | Sent to the right address; any server error is passed back to the page |
