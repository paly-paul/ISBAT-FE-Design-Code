# Course Unit and Programme: Code + Name in API Responses

**Date:** 2026-12-07 (updated 2026-12-09)
**For:** Backend team
**Scope:** Every table in the ERP frontend that shows a course unit or a programme

## Status (2026-12-09)

- **Still pending: 18 APIs, all in Finance and Assessment** (listed below).
- **Done:** the 15 Admission and Student APIs that were missing `programCode`, and the Student
  Search API that was missing `programName` (`erp-docs` commit a39280d, 2026-12-07). The frontend
  now shows these as code — name.
- **Done:** the 5 frontend-only fixes. No backend change was needed for these.

## Why

Across the system, a course unit should always be shown as its **code and name** together
(e.g. `BNCS3104 — Intellectual Property Rights`), and a programme the same way
(e.g. `BBAIBS22 — Bachelor of Business Administration in International Business - S22`).

The tables below can't do that today because their API returns only one of the two. The frontend
can't fill in the missing half itself without an extra lookup per row, which is slow and can return
403 for users without the programme or course-unit permission.

## The ask

For each API below, add the missing field to every item in the response:

- Programme: return both `programCode` and `programName`.
- Use `null` when the value can't be resolved, as the existing fields do.
- Where the API is a report `…/preview`, please add the column to the matching `…/export` file too,
  so the download matches the screen.
- Please note the new field in each API's doc in `erp-docs`, as was done for the Admission and
  Student APIs. That is how the frontend picks up the change.

---

## 1. Programme code missing (API returns `programName` only): 16 APIs

### Finance

| Page | Table | API |
|---|---|---|
| Finance Dashboard | Outstanding | `GET /api/v1/finance/dashboard/outstanding` |
| Finance Dashboard | Recent payments | `GET /api/v1/finance/dashboard/recent-payments` |
| Finance Dashboard | Blocked students (list popup) | `GET /api/v1/finance/dashboard/blocked-students` |
| Finance Dashboard | Cleared students (list popup) | `GET /api/v1/finance/dashboard/cleared-students` |
| Payment History | Receipt register | `GET /api/v1/finance/payment-console/payment-history` |
| Reports → Transaction | Report table (and export) | `GET /api/v1/finance/reports/transaction/preview` |
| Reports → Discount | Report table (and export) | `GET /api/v1/finance/reports/discount/preview` |
| Reports → Outstanding | Report table (and export) | `GET /api/v1/finance/reports/outstanding/preview` |

### Assessment

| Page | Table | API |
|---|---|---|
| Gown Collection | Search results | `GET /api/v1/assessment/gown-collection/search` |
| Graduate Transcript | Pending list | `GET /api/v1/assessment/graduate-transcript/pending` |
| Graduate Transcript → Collection | Collection list | `GET /api/v1/assessment/graduate-transcript/collection/list` |
| Resit Applications | Applications list | `GET /api/v1/assessment/resit-application/applications` |
| Resit Apply | Eligible students | `GET /api/v1/assessment/resit-application/students` |
| Resit Mark Update | Mark update list | `GET /api/v1/assessment/resit-mark-updates` (field is `programmeName`) |
| Reports → Exam Schedule | Report table (and export) | `GET /api/v1/assessment/reports/exam-schedule/preview` |
| Reports → IA Evaluation | Report table and unit summary (and export) | `GET /api/v1/assessment/reports/ia-evaluation/preview` |

---

## 2. Programme name missing (API returns `programCode` only): 2 APIs

| Page | Table | API |
|---|---|---|
| Assessment → Result & Moderation | Results table (Programme column) | `GET /api/v1/assessment/generate-results` |
| Assessment → Resit IA Results | Results table (and its Excel export) | `GET /api/v1/assessment/resit-ia-results` |

---

## Course units

Every course-unit table we checked already gets both the code and the name from its API, so
nothing is needed from the backend for course units.

---

## Completed

### Backend: field added (`erp-docs` commit a39280d, 2026-12-07), shown on the frontend 2026-12-09

**Programme code added (15 APIs)**

| Module | Page | Table | API |
|---|---|---|---|
| Admission | All Applicants; Admission Dashboard (recent applicants) | Applicants list | `GET /api/v1/admissions/application-filling/applicants` |
| Admission | Registration; Admission Dashboard (Ready to Register queue) | Registrar desk list | `GET /api/v1/admissions/registrar-desk/applications` |
| Admission | Vetting; Admission Dashboard (vetting queue) | Vetting queue | `GET /api/v1/admissions/vetting/applications` |
| Admission | Vetting | Waiting list | `GET /api/v1/admissions/vetting/waiting-list` |
| Admission | Vetting | Rejections | `GET /api/v1/admissions/vetting/rejections` |
| Admission | Paid Students | Paid students list | `GET /api/v1/admissions/application-payments/paid-students` |
| Admission | Reports → Application Status | Report table | `GET /api/v1/admissions/reports/application-status/preview` |
| Admission | Reports → Enquiry | Report table | `GET /api/v1/admissions/reports/enquiry/preview` |
| Student | Student Master | Student list | `GET /api/v1/students/filter` |
| Student | Intake Transfer (dropout / rejoin) | Dropout students | `GET /api/v1/students/dropout-rejoin` |
| Student | Learning Mode Report | Report table | `GET /api/v1/students/learning-mode/report` |
| Student | Learning Mode Approval | Pending approvals | `GET /api/v1/students/learning-mode/pending-approvals` |
| Student | Refugee Approval | Pending approvals | `GET /api/v1/students/refugee/pending-approvals` |
| Student | Passout Confirmation | Candidates | `GET /api/v1/students/passout-confirmation/candidates` |
| Student | Reports → Batch Lifecycle | Report table | `GET /api/v1/admissions/reports/batch-lifecycle/preview` |

**Programme name added (1 API)**

| Module | Page | Table | API |
|---|---|---|---|
| Student | Communications (bulk email) | Student picker list | `POST /api/v1/studentsearch/search` |

### Frontend only: done 2026-12-09

The API already returned both fields. These pages now show them together as code — name.

| Page | Table | Now shown |
|---|---|---|
| Academic → Batch Management | Batch list | Programme code — name (was "Name (CODE)") |
| Assessment → Exam Grievances | Grievance list and detail | Programme code — name |
| Assessment → Result & Moderation | "Skipped" list after moderation | Course unit code — name |
| Academic → Timetable | Eligible batches (slot modal) | Course unit code — name |
| Assessment → Resit IA Results | Results table | Course unit code — name |
