# IA Evaluation and Employee Master: Filter API Requirements

**Date:** 2027-01-02
**For:** Backend team
**Scope:** IA Evaluation (Assessment) and Employee Master (Employee)
**Checked against:** `erp-docs` at commit `5381579` (2027-01-02)

The Configuration module pages are in a separate document, `CONFIGURATION_FILTER_API_REQUIREMENTS.md`.

## Why

These tables load one page of rows at a time. A filter therefore needs a parameter on the list API.
Without one it can only check the 10 rows on screen and misses matches on other pages.

## Rules for every new parameter

- **On the existing list API:** each one is an optional query parameter on the existing `GET`
  endpoint. No new endpoints are needed, and the response shape doesn't change.
- **Optional:** leaving it out returns everything, as today.
- **Combines with the rest:** works together (AND) with `search`, paging and the other filters.
- **Accurate `totalCount`:** reflects the filtered result, so paging stays correct.
- **No match:** returns an empty list, not an error.

Parameter names below are suggestions.

---

## 1. IA Evaluation

**Please confirm first: are these two lists paged?** The docs list only `intakeGuid` and show a plain
array, but the frontend sends `page` and `pageSize=10`.

- **If they are paged:** please add `page` and `pageSize` to the docs, and add the parameters below.
  Today the page's search box and Assessment Type filter check only the rows on screen.
- **If they aren't paged:** no new parameter is needed.

| API | New parameter | Type | Should match |
|---|---|---|---|
| `GET /api/v1/assessment/internal-assessment-evaluations/pending` | `search` | string | `unitCode`, `unitName`, `categoryLabel` |
| | `category` | int (`2` Coursework1, `3` Coursework2) | `category` |
| `GET /api/v1/assessment/internal-assessment-evaluations/evaluated` | `search` | string | `unitCode`, `unitName`, `categoryLabel` |
| | `category` | int (`2` Coursework1, `3` Coursework2) | `category` |

---

## 2. Employee Master

**Done (2027-01-02):** the backend added `sex` and `status` and documented `statusName`; the page uses both. Nothing is needed here any more.

This was also sent as a separate message; it is repeated here so it is written down in one place.

| API | New parameter | Type | Why |
|---|---|---|---|
| `GET /api/v1/users/employees` | `sex` | byte (the stored code the list returns) | There is no parameter, so the Sex filter was removed from the page |
| | `status` | one value each for Active, Pending, Blocked and Locked | `isApproved` covers only Active and Pending, so Blocked and Locked can't be filtered |

**Docs update:** each row already comes back with the status name (`statusName`, e.g. `Blocked`), but the
response fields in the docs don't list it. Please add it.
