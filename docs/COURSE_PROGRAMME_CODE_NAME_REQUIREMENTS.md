# Course Unit and Programme: Code + Name in API Responses

**Date:** 2026-12-07
**For:** Backend team
**Scope:** Every table in the ERP frontend that shows a course unit or a programme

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
- Course unit: return both `unitCode` and `unitName` (or `courseUnitCode` and `courseUnitName`,
  whichever naming the API already uses).
- Use `null` when the value can't be resolved, as the existing fields do.
- Where the API is a report `…/preview`, please add the column to the matching `…/export` file too,
  so the download matches the screen.

---

## 1. Programme code missing (API returns `programName` only)

### Admission

| Page | Table | API |
|---|---|---|
| All Applicants; Admission Dashboard (recent applicants) | Applicants list | `GET /api/v1/admissions/application-filling/applicants` |
| Registration | Registrar desk list | `GET /api/v1/admissions/registrar-desk/applications` |
| Vetting | Vetting queue | `GET /api/v1/admissions/vetting/applications` |
| Vetting | Waiting list | `GET /api/v1/admissions/vetting/waiting-list` |
| Vetting | Rejections | `GET /api/v1/admissions/vetting/rejections` |
| Paid Students | Paid students list | `GET /api/v1/admissions/application-payments/paid-students` |
| Reports → Application Status | Report table | `GET /api/v1/admissions/reports/application-status/preview` |
| Reports → Enquiry | Report table | `GET /api/v1/admissions/reports/enquiry/preview` |

### Student

| Page | Table | API |
|---|---|---|
| Student Master | Student list | `GET /api/v1/students/filter` |
| Intake Transfer (dropout / rejoin) | Dropout students | `GET /api/v1/students/dropout-rejoin` |
| Learning Mode Report | Report table | `GET /api/v1/students/learning-mode/report` |
| Learning Mode Approval | Pending approvals | `GET /api/v1/students/learning-mode/pending-approvals` |
| Refugee Approval | Pending approvals | `GET /api/v1/students/refugee/pending-approvals` |
| Passout Confirmation | Candidates | `GET /api/v1/students/passout-confirmation/candidates` |
| Reports → Batch Lifecycle | Report table | `GET /api/v1/admissions/reports/batch-lifecycle/preview` |

### Assessment

| Page | Table | API |
|---|---|---|
| Gown Collection | Search results | `GET /api/v1/assessment/gown-collection/search` |
| Graduate Transcript | Pending list | `GET /api/v1/assessment/graduate-transcript/pending` |
| Graduate Transcript → Collection | Collection list | `GET /api/v1/assessment/graduate-transcript/collection/list` |
| Resit Applications | Applications list | `GET /api/v1/assessment/resit-application/applications` |
| Resit Apply | Eligible students | `GET /api/v1/assessment/resit-application/students` |
| Resit Mark Update | Mark update list | `GET /api/v1/assessment/resit-mark-updates` (field is `programmeName`) |
| Reports → Exam Schedule | Report table | `GET /api/v1/assessment/reports/exam-schedule/preview` |
| Reports → IA Evaluation | Report table and unit summary | `GET /api/v1/assessment/reports/ia-evaluation/preview` |

### Finance

| Page | Table | API |
|---|---|---|
| Finance Dashboard | Outstanding | `GET /api/v1/finance/dashboard/outstanding` |
| Finance Dashboard | Recent payments | `GET /api/v1/finance/dashboard/recent-payments` |
| Finance Dashboard | Blocked students (list popup) | `GET /api/v1/finance/dashboard/blocked-students` |
| Finance Dashboard | Cleared students (list popup) | `GET /api/v1/finance/dashboard/cleared-students` |
| Payment History | Receipt register | `GET /api/v1/finance/payment-console/payment-history` |
| Reports → Transaction | Report table | `GET /api/v1/finance/reports/transaction/preview` |
| Reports → Discount | Report table | `GET /api/v1/finance/reports/discount/preview` |
| Reports → Outstanding | Report table | `GET /api/v1/finance/reports/outstanding/preview` |

---

## 2. Programme name missing (API returns `programCode` only)

| Page | Table | API |
|---|---|---|
| Assessment → Result & Moderation | Results table (Programme column) | `GET /api/v1/assessment/generate-results` |
| Assessment → Resit IA Results | Results table (and its Excel export) | `GET /api/v1/assessment/resit-ia-results` |
| Student → Communications (bulk email) | Student picker list | `POST /api/v1/studentsearch/search` |

---

## 3. Course unit: nothing missing in the docs

Every course-unit table we checked already gets both the code and the name from its API. The
remaining course-unit gaps are frontend-only (see below).

---

## No backend change needed (frontend will fix)

The API already returns both fields; the page just doesn't show one of them yet.

| Page | Table | Missing on screen | Already in the API |
|---|---|---|---|
| Academic → Batch Management | Batch list | Programme code | `programCode` on `GET /api/v1/academic/batches` |
| Assessment → Exam Grievances | Grievance list | Programme name | `programName` on `GET /api/v1/students/exam-grievances` |
| Assessment → Result & Moderation | "Skipped" list after moderation | Course unit name | `unitName` on the moderation response |
| Academic → Timetable | Eligible batches (slot modal) | Course unit name | The page already has the selected unit's name |
| Assessment → Resit IA Results | Results table | Course unit code | `unitCode` on `GET /api/v1/assessment/resit-ia-results` |
