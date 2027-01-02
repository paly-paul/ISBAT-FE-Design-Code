# Table Column Filters and Nested Filters: Remaining API Requirements

**Date:** 2027-01-02
**For:** Backend team
**Scope:** Filter needs that are not in the two documents below
**Checked against:** `erp-docs` at commit `5381579` (2027-01-02)

| Document | Covers |
|---|---|
| `CONFIGURATION_FILTER_API_REQUIREMENTS.md` | Table column filters on the Configuration pages |
| `IA_EVALUATION_AND_EMPLOYEE_FILTER_API_REQUIREMENTS.md` | IA Evaluation and Employee Master |

Those two are still open. Nothing in them is repeated or changed here.

## Rules for every new parameter

- **On the existing list API:** each one is an optional query parameter on the existing `GET`
  endpoint. The response shape doesn't change.
- **Optional:** leaving it out returns everything, as today.
- **Combines with the rest:** works together (AND) with `search`, paging and the other filters.
- **Several values:** where the type says "several values", repeat the parameter in the query string:
  `?semCodes=1&semCodes=2`.
- **Accurate `totalCount`:** reflects the filtered result, so paging stays correct.
- **No match:** returns an empty list, not an error.

Parameter names below are suggestions, except in section 2.

---

## 1. Table column filters: new parameters

These column filters are already on screen. The frontend has no parameter to send, so it downloads
the list page by page and filters it in the browser. That means many requests, and rows past the
download limit are missed.

### Enquiry Followup Master

**API:** `GET /api/v1/admissions/enquiry-followup-master`

| New parameter | Type | Column | Options from |
|---|---|---|---|
| `enquiryStatusGuids` | guid, several values | Enquiry Status | `GET /admissions/enquiry-statuses/dropdown` |
| `followUpStatusGuids` | guid, several values | Follow-up Status | `GET /admissions/follow-up-statuses/dropdown` |
| `enquirySourceGuids` | guid, several values | Source | `GET /admissions/enquiry-sources/dropdown` |

### Session Movement

**API:** `GET /api/v1/academic/session-management`

| New parameter | Type | Column | Options from |
|---|---|---|---|
| `programGuids` | guid, several values | Programme | `GET /academic/program-master/dropdown` |
| `batchGuids` | guid, several values | Batch | `GET /academic/batches/dropdown` |
| `semCodes` | int, several values | Semester | Fixed list of semester numbers |
| `admissionIntakeGuids` | guid, several values | Admission Intake | `GET /academic/intakes/dropdown` |

`admissionIntakeGuids` is the batch's own admission intake, separate from the `intakeGuid` the page
already sends.

These four were first listed as optional in `ACADEMIC_FILTER_API_REQUIREMENTS.md`
(2026-12-01). The page has the filters now, so they are needed.

**Docs update:** the page reads each session's batches from `batchCodes`, but the docs don't list that
field. Please add it.

### Registration

**API:** `GET /api/v1/admissions/registrar-desk/applications`

| New parameter | Type | Column | Options from |
|---|---|---|---|
| `regPaid` | bool | Reg. Fee | Paid / Not Paid |

**Docs update:** each row already comes back with `regPaid`, but the docs don't list it. Please add it.

---

## 2. Table column filters: already sent, not in the docs

These filters are on screen and the frontend sends the parameter. Please add each one to the docs if it
works, or add the parameter if it doesn't. If the API ignores it, the user picks a value and the list
doesn't change.

### Resit Applications

**API:** `GET /api/v1/assessment/resit-application/applications`

| Parameter | Type | Column |
|---|---|---|
| `programGuid` | guid | Programme |
| `campusGuid` | guid | Campus (the student's current campus, as in `campusName`) |
| `ueType` | int (`0` / `1`) | Type |
| `cw` | bool | CW |
| `ue` | bool | UE |

### Resit IA Results

**API:** `GET /api/v1/assessment/resit-ia-results`

| Parameter | Type | Column |
|---|---|---|
| `programGuid` | guid | Programme |
| `courseUnitGuid` | guid | Course Unit |

---

## 3. Nested filters: questions

A nested filter is one where the first choice narrows the next, for example Campus then Programme.
We need these answers before adding more of them.

1. **Is `GET /api/v1/academic/program-course-units/{programGuid}/dropdown` live?** Its doc says it is
   not on develop yet. We would use it for Programme then Course Unit on the UE Exam Attendance and
   UE Absentee reports.
2. **Can a student in the chosen intake belong to a batch from another intake?** If so, narrowing
   Batch by Intake on the Student List and Dropout reports would hide valid batches, and we won't do it.

---

## No backend change needed

**Student Master:** `GET /api/v1/students/filter` already takes every column filter and returns the
filter options with the list.
