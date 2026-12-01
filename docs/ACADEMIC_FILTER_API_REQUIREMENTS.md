# Academic Module: Filter API Requirements

**Date:** 2026-12-01
**For:** Backend team
**Scope:** Academic module pages, as listed in the current menu

## Why

Some Academic table filters can't work properly with the APIs we have today. Each list API only
returns one page of rows, and has no parameter for these columns. So the frontend could only:

- download the **whole table** and filter it in the browser (slow, many requests), or
- filter **only the 10 rows on screen**, which misses matches on other pages.

Until the parameters below are added, these filters have been **removed** from the frontend.
Each one will be added back as soon as its parameter is available.

## General rules for every new parameter

- **Query parameters on the existing list API:** every "new parameter" below is a query-string
  parameter on that page's **existing** `GET` list endpoint, the same request that returns the
  table rows. No new endpoints are needed (except the financial-year options in item 3), and the
  response shape doesn't need to change. Example:
  `GET /api/v1/academic/courseunits?pageNumber=1&pageSize=10&search=net&mid=1&cw=0`
- **Several values:** where a parameter says "several values", repeat it in the query string, the
  same way `GET /academic/batches` already does: `?programGuids=a&programGuids=b`.
- **Optional:** leaving it out returns everything, as today.
- **Combines with the rest:** works together (AND) with the existing `search` and paging
  parameters and with the other filters.
- **Accurate `totalCount`:** `totalCount` reflects the filtered result, so paging stays correct.
- **No match:** an unknown value returns an empty list, not an error.

---

## Priority 1: pages that used to download the whole table

### 1. Course Units

**API:** `GET /api/v1/academic/courseunits`
**Page:** Academic → Course Unit Master → Course Units

| New parameter | Type | Meaning | Filter it brings back |
|---|---|---|---|
| `mid` | int (0 / 1) | Units where `mid` matches | Mid column |
| `cw` | int (0 / 1) | Units where `cw` matches | CW column |
| `ca` | int (0 / 1) | Units where `ca` matches | CA column |
| `programGuid` | guid | Only units assigned to this programme (via program-course-units) | "All Programmes" filter |

Options for the Programme filter already come from `GET /academic/program-master/dropdown`.

### 2. Fee Structure

**API:** `GET /api/v1/academic/Programfee-structure`
**Page:** Academic → Programme Master → Fee Structure

| New parameter | Type | Meaning | Filter it brings back |
|---|---|---|---|
| `intakeGuid` | guid | Fee structures for this intake | Intake column |
| `localOrForeign` | int (0 = Local, 1 = Foreign) | Matches `localOrForeign` | Local / Foreign column |
| `status` | int (1 = Active, 0 = Inactive) | Matches `status` | Status column |
| `programGuid` | guid, **several values** | Already supported for one value; please accept several (e.g. `programGuids=a&programGuids=b`) | Programme column |

Options already come from `GET /academic/program-master/dropdown` and `GET /academic/intakes/dropdown`.

---

## Priority 2: filters that only checked the rows on screen

### 3. Intake Master

**API:** `GET /api/v1/academic/intakes`
**Page:** Academic → Academic Core → Intake Master

| New parameter | Type | Meaning | Filter it brings back |
|---|---|---|---|
| `financialYear` | int (start year, e.g. `2025` for 2025–26) | Matches `financialYear` | Fin. Year column |

**Also needed:** a way to get the list of financial years for the filter options, for example
`GET /api/v1/academic/intakes/financial-years` returning the distinct values. Otherwise, please
confirm whether a fixed list of years is acceptable.

### 4. Programme Approval

**API:** `GET /api/v1/academic/program-master/not-approved`
**Page:** Academic → Programme Master → Programme Approval

| New parameter | Type | Meaning | Filter it brings back |
|---|---|---|---|
| `programGroupGuid` | guid | Programmes in this group | Group column |

Options already come from `GET /academic/program-groups/dropdown`.

### 5. Event Management

**API:** `GET /api/v1/students/events`
**Page:** Academic → Events and Announcements → Event Management

| New parameter | Type | Meaning |
|---|---|---|
| `search` | string | Case-insensitive contains-match on `subject` and `eventBody` |

**Also please confirm:** the frontend sends `page` and `pageSize`, but the docs list no query
parameters for this API. Are paging parameters supported?

### 6. Announcement Management

**API:** `GET /api/v1/students/announcements`
**Page:** Academic → Events and Announcements → Announcement Management

| New parameter | Type | Meaning |
|---|---|---|
| `search` | string | Case-insensitive contains-match on `subject`, `announcementBody` and the programme name |

**Also please confirm:** the same paging question as Event Management.

On both pages the search box currently only searches the rows on screen. It stays in place until
`search` is available.

---

## Priority 3: optional, to reduce the number of requests

These filters already work, but picking several values sends one request per value (or per
combination of values).

### 7. Course Allocation

**API:** `GET /api/v1/academic/program-plannings`
**Page:** Academic → Course Unit Master → Course Allocation

Please accept **several values** for each of these existing parameters, e.g. `lecturerGuids=a&lecturerGuids=b`:

- `lecturerGuid`
- `unitGuid`
- `schoolGuid`
- `intakeGuid`

Today, picking 3 lecturers and 3 units sends 9 requests.

### 8. Repetition Tag

**API:** `GET /api/v1/academic/course-unit-repetitions`
**Page:** Academic → Course Unit Master → Repetition Tag

Please accept **several values** for the existing `programLevelGuid` parameter.

### 9. Session Movement: only if column filters are wanted

**API:** `GET /api/v1/academic/session-management`
**Page:** Academic → Academic Core → Session Movement

The table has no column filters today. Adding Programme / Batch / Semester / Admission Intake
filters would need these parameters. The rows come back with names and codes only, no IDs.

| New parameter | Type | Meaning | Filter it would add |
|---|---|---|---|
| `programGuid` | guid, ideally several values | Sessions for this programme | Programme column |
| `batchGuid` | guid, ideally several values | Sessions containing this batch | Batch column |
| `semCode` | int, ideally several values | Matches `semesterCode` | Semester column |
| `admissionIntakeGuid` | guid | The batch's own admission intake (shown as `intakeText`), separate from the `intakeGuid` scope | Admission Intake column |

Options would come from `/academic/program-master/dropdown`, `/academic/batches/dropdown` and
`/academic/intakes/dropdown`. Semester has no all-semesters dropdown (only per programme), so it
would use a fixed list of semester numbers.

Note: `term` is still marked "Reserved filter param, not yet active" in the docs.

---

## Question to confirm

**`GET /api/v1/academic/program-master`:** the 2026-11-27 change removed the `isApproved = true`
gate, so the API now returns all programmes by default. Is it intended that the Programme Master
page now also lists programmes that are still waiting for approval?

---

## Already done on the frontend (no backend change needed)

These pages now use the filter parameters already listed in the API docs:

| Page | Filters | Parameters used |
|---|---|---|
| Programme Master | Group, Programme Level, Faculty, Admission Status | `programGroupGuid`, `programLevelGuid`, `facultyGuid`, `pgmStatus` |
| Programme Approval | Programme Level | `programLevelGuid` |
| Intake Master | Academic, Admission | `currentIntake`, `currentAdmissionIntake` |
| Batch Management | all columns | `GET /academic/batches/filter-options` |
