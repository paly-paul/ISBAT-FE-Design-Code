# Changes by One User Don't Appear for Another: Cause and Options

**Date:** 2027-01-02
**Reported on:** https://ismis.isbatuniversity.ac.ug/ (Programme Master)
**Status:** For discussion. Nothing described here has been changed yet.

## Summary

- **Problem:** when User 1 adds or edits a record, User 2 on the same page doesn't see it until they
  refresh.
- **Cause:** the frontend keeps loaded data until that same user saves something, changes page or
  refreshes. Nothing tells User 2's browser that the data changed.
- **Scope:** this is an app-wide setting, so it affects almost every list, not only Programme Master.
- **Options:** three possible approaches are described below, each with its flow and limitations.

## How to reproduce

1. User 1 and User 2 both open Programme Master.
2. User 1 edits a programme and saves.
3. User 1's list updates. User 2's list still shows the old value.
4. User 2 refreshes the page, and the new value appears.

## Cause

| | What happens |
|---|---|
| User 1 saves | Their own browser reloads its list |
| User 2 is on the same page | Their browser isn't told, and sends no new request |

Two settings in `src/app/providers.tsx` cause this:

- `staleTime: Infinity`: loaded data never counts as out of date by itself.
- `refetchOnWindowFocus: false`: returning to the browser tab doesn't reload anything. This was turned
  off on purpose, to avoid repeated requests to the server.

Page data is cleared when the user moves to another page in the app, which is why leaving and coming
back also shows the new value.

**CloudFront isn't the cause of this.** User 2's browser sends no request, so there is nothing for
CloudFront to answer.

The backend has a live connection (`/hubs/notifications`), but it is documented only for notifications
and job or report status. It has no "this record changed" message.

## Related risk: overwriting another user's changes

If User 2 has already opened a programme's edit form, opening it again can show the old values. If they
save, they could overwrite User 1's changes without knowing. The Programme Master API docs don't
describe any check that prevents this.

## Options

| Option | When User 2 sees the change | Needs |
|---|---|---|
| **A. Reload at key moments** | At their next action, not while only looking at the page | Frontend |
| **B. Option A, plus a timed reload** | Within about a minute | Frontend; more server requests |
| **C. Live update from the backend** | Almost immediately | Backend and frontend |

### What User 2 sees in each scenario

User 1 has just saved a change. User 2 has the same page open.

| What User 2 is doing | Today | Option A | Option B | Option C |
|---|---|---|---|---|
| **Only looking at the page (the reported case)** | No update | **No update** | Within about a minute | Almost immediately |
| Comes back from another browser tab | No update | Updates | Updates | Already up to date |
| Goes to a table page, search or filter not used yet on this visit | Updates | Updates | Updates | Already up to date |
| Goes back to a table page, search or filter already used on this visit | Can show old rows | Updates | Updates | Already up to date |
| Opens an edit form for the first time | Current values | Current values | Current values | Current values |
| Opens an edit form again | Can show old values | Current values | Current values | Current values |
| Already has an edit form open when User 1 saves | Old values stay | Old values stay | Old values stay | Old values stay, but the page could show a warning |
| Goes to another page in the app and comes back | Updates | Updates | Updates | Updates |
| Refreshes the browser | Updates | Updates | Updates | Updates |

No option should replace the values in an edit form that is already open, because User 2 would lose what
they have typed. See the overwriting section below.

### Option A: reload at key moments

**Flow**

1. User 1 saves a change.
2. User 2's page stays as it is.
3. User 2 does one of these: returns to the browser tab, changes the table page, search or filter, or
   opens an edit form.
4. The page requests the current data and shows the change.

**Limitations**

- If User 2 stays on the page and does nothing, they don't see the change. This is the reported case.
- It adds some API calls, because data already loaded on this visit is requested again.
- An edit form that is already open keeps its old values.

### Option B: timed reload

**Flow**

1. User 2 opens a list. The page requests that list again every 60 seconds while it stays open.
2. User 1 saves a change.
3. At the next timed reload, User 2's list shows the change.
4. The actions in Option A also reload the data.

The timed reload would cover only the list on screen, pause while the browser tab is in the background,
and stop if a request fails.

**Limitations**

- User 2 can wait up to the full interval to see the change.
- It makes more API calls, even when nothing has changed. They grow with the number of users who have a
  list open.
- A shorter interval means less waiting but more calls:

| Reload every | Longest wait | Extra calls with 50 users on a list |
|---|---|---|
| 30 seconds | 30 seconds | About 100 a minute |
| 60 seconds | 1 minute | About 50 a minute |
| 2 minutes | 2 minutes | About 25 a minute |

- If a request fails, the timed reload stops until the user reloads the list themselves.
- An edit form that is already open keeps its old values.

### Option C: live update from the backend

**Flow**

1. User 1 saves a change.
2. The backend sends a short message to connected users, saying which type of record changed.
3. If User 2 has an affected page open, that page requests its list again through the normal API.
4. User 2 sees the change almost immediately.

Example message (the format would need to be agreed with the backend team):

```json
{ "entity": "program-master", "action": "updated", "guid": "<record guid>" }
```

It carries no record data, so the normal API permissions still apply. It might be able to use the
existing `/hubs/notifications` connection.

**Limitations**

- It needs backend work: a message for each type of record that should update live.
- It needs frontend work to link each message to the lists it affects.
- If User 2's live connection drops, changes made during that time are missed until the list is loaded
  again.
- One save makes every open page it affects request its list at about the same time.
- An edit form that is already open keeps its old values, although the page could show a warning.

## Limitation shared by all three options: overwriting

None of the options fully prevents User 2 from saving old values over User 1's changes. That would need a
backend check: return a version or last-updated value with each record, and reject a save that is based
on an older one.

## Separate issue found during this check

On three pages, **the user who adds a record** doesn't see it in their own list until they refresh. The
save works, but the page doesn't reload its list afterwards. Editing and deleting aren't affected.

| Page | Action |
|---|---|
| Room Management | Add Room |
| Skill Management | Add skills to an employee |
| Programme Master | Add Programme |

This is a small frontend fix and doesn't depend on the options above.
