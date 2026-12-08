# Intake Master: Test Cases

**Module:** Academic → Intake Master (`/academic/intake-master`)
**Date:** 2026-12-07
**Covers:** the intake list, the two "current intake" cards, search, column filters, paging, View,
Create, Edit and Delete.

**Examples assume today's date is in 2026**, so the year dropdowns offer *Current Year (2026)* and
*Next Year (2027)*. Adjust the years if you run these later.

**APIs used by the page**

| Action | API |
|---|---|
| List, search, filters, paging | `GET /api/v1/academic/intakes?page=&pageSize=10&search=&financialYear=&currentIntake=&currentAdmissionIntake=` |
| Fin. Year filter options | `GET /api/v1/academic/intakes/financial-years` |
| Current intake cards | `GET /api/v1/academic/intakes/dropdown`, then `GET /api/v1/academic/intakes/{guid}` |
| View / Edit prefill | `GET /api/v1/academic/intakes/{guid}` |
| Create | `POST /api/v1/academic/intakes` |
| Update | `PUT /api/v1/academic/intakes/{guid}` |
| Delete | `DELETE /api/v1/academic/intakes/{guid}` |

---

## 1. Access and permissions

| ID | Scenario | Steps | Expected result |
|---|---|---|---|
| IM-001 | User with view permission | Log in as a user with view access and open Intake Master | Table loads with intakes; each row has an Actions menu with **View** |
| IM-002 | User without view permission | Open the page as a user without view access | Table shows "No permission to view records"; pagination is hidden |
| IM-003 | Create permission | Open as a user with add/create permission | **New Intake** button is shown in the page header |
| IM-004 | No create permission | Open as a user without add/create permission | **New Intake** button is hidden |
| IM-005 | Edit permission | Open a row's Actions menu as a user with edit/update permission | **Edit** is shown |
| IM-006 | Delete permission | Open a row's Actions menu as a user with delete permission | **Delete** is shown |
| IM-007 | Edit button inside View | Open View as a user with edit/update permission, then as one without | With edit or update permission the View modal footer shows **Edit**; without, only **Close** |
| IM-008 | Update-only user | Open the page as a user with `update` but not `edit` | **Edit** shows both in the row menu and inside View |

## 2. Current intake cards

| ID | Scenario | Steps | Expected result |
|---|---|---|---|
| IM-010 | Current academic intake set | Open the page when one intake is flagged as the academic intake | Blue card shows its description, "Code: {intakeCode} · Teaching in progress", and Sem Start, Term 1 End and Sem End from its 1st semester |
| IM-011 | Current admission intake set | Open the page when one intake is flagged as the admission intake | Green card shows its description, "Code: {intakeCode} · Admissions open", the Grievance Window (start – end) and the Last Re-registration Date |
| IM-012 | No current academic intake | No intake is flagged as academic | Blue card reads "No intake is currently flagged as the active academic intake." |
| IM-013 | No current admission intake | No intake is flagged as admission | Green card reads "No intake is currently flagged as the active admission intake." |
| IM-014 | Missing dates on a card | The current intake has no 1st-semester calendar or an empty date | The missing date shows as "—", the card doesn't break |

## 3. Intake list

| ID | Scenario | Steps | Expected result |
|---|---|---|---|
| IM-020 | Columns | Open the page | Columns: Actions, Code, Description, Fin. Year, Grievance End, Last Re-registration, Academic, Admission |
| IM-021 | Fin. Year format | Look at an intake with financial year 2025 | Shows "2025–26" |
| IM-022 | Current flags | Look at the current academic and admission intakes | Their Academic / Admission column shows a green "✓ Current" badge; other rows show "—" |
| IM-023 | Current academic row highlight | Look at the current academic intake's row | Row is highlighted |
| IM-024 | Empty dates | An intake has no grievance end or re-registration date | Cell shows "—" |
| IM-025 | Loading state | Open the page on a slow connection | A loading row shows until the data arrives |
| IM-026 | No intakes | The API returns no intakes | Empty state is shown |

## 4. Search

| ID | Scenario | Steps | Expected result |
|---|---|---|---|
| IM-030 | Below minimum length | Type 1 character in the search box | No search request is sent; the table is unchanged |
| IM-031 | Search by code | Type `2026` | Table shows only intakes whose code, description or month contains "2026"; a results dropdown lists up to 8 matches (code + description) |
| IM-032 | Search by description | Type `Fall` | Only intakes whose description contains "Fall" |
| IM-033 | Search by month | Type `Aug` | Intakes whose month is August are included |
| IM-034 | Case-insensitive | Type `fall` | Same result as `Fall` |
| IM-035 | No match | Type `zzzz` | Empty state with an option to clear filters |
| IM-036 | Pick a search result | Type `2026` and click a result in the dropdown | View modal opens for that intake; the search box is cleared |
| IM-037 | Search resets paging | Go to page 2, then search | Paging goes back to page 1 |

## 5. Column filters

| ID | Scenario | Steps | Expected result |
|---|---|---|---|
| IM-040 | Fin. Year options | Open the Fin. Year filter | Options are the financial years that exist on any intake, newest first, shown as "2026–27" etc. |
| IM-041 | Fin. Year single choice | Pick 2026–27 | Only intakes with financial year 2026; only one year can be picked at a time |
| IM-042 | Academic = Current | Open the Academic filter and pick Current | Only the current academic intake is listed |
| IM-043 | Admission = Current | Open the Admission filter and pick Current | Only the current admission intake is listed |
| IM-044 | Academic and Admission both Current | Set both filters to Current | Only an intake that is **both** the academic and the admission intake is listed; if none, empty state |
| IM-045 | Filters combine with search | Set Fin. Year 2026–27 and search `Fall` | Only intakes matching both |
| IM-046 | Clear one filter | Clear the Fin. Year filter | That filter is removed, others stay |
| IM-047 | Reset all filters | Use the table's reset filters / clear filters option | All filters and search are cleared; full list returns on page 1 |
| IM-048 | Filter resets paging | Go to page 2, then change a filter | Paging goes back to page 1 |
| IM-049 | Close filter by clicking outside | Open a filter, click elsewhere on the page | The filter dropdown closes |

## 6. Paging

| ID | Scenario | Steps | Expected result |
|---|---|---|---|
| IM-050 | Page size | Have more than 10 intakes | 10 rows per page; total count and page numbers shown |
| IM-051 | Next / previous page | Move between pages | Rows change; no stale rows from the previous page remain |
| IM-052 | Filtered totals | Apply a filter | Total count and page count reflect the filtered result |

## 7. View intake

| ID | Scenario | Steps | Expected result |
|---|---|---|---|
| IM-060 | Open View | Actions → View | Modal "View Intake — {code}" opens on the **Intake Details** tab |
| IM-061 | Intake Details tab | Check the fields | Description, Financial Year, Exam Year, Exam Month (name), Intake Sequence (Spring/Fall), Set As badges, Last Date for Re-registration, Grievance Start and End Date. Empty values show "—" |
| IM-062 | Set As badges | View a current academic intake | "Academic Intake" badge is green; "Not Admission Intake" badge is grey (or green if also admission) |
| IM-063 | Planning Calendar tab | Click Planning Calendar | Tab shows "{n} sems" count; one collapsible section per semester, ordered by semester; the 1st is open |
| IM-064 | Semester details | Expand a semester | All 16 dates shown (admission, re-entry, semester/term, lump sum, resit, final exam, clearance); 1st semester also shows Duration (weeks) |
| IM-065 | No calendar | View an intake with no calendar | One semester section with "No dates set" |
| IM-066 | Load failure | View when the API fails | "Couldn't Load Intake" popup with the error message |
| IM-067 | Edit from View | Click **Edit** in the View footer | View closes; Edit modal opens for the same intake |
| IM-068 | Close | Click **Close** or ✕ | Modal closes |
| IM-069 | Click outside doesn't close | Click on the dark area outside the modal | Modal stays open |

## 8. Create intake: step 1 (Intake Details)

| ID | Scenario | Steps | Expected result |
|---|---|---|---|
| IM-100 | Open Create | Click **New Intake** | "Create New Intake" opens on step 1 with every field empty and both Set As boxes unticked |
| IM-101 | Financial Year options | Open Financial Year | Only "Current Year (2026)" and "Next Year (2027)" |
| IM-102 | Exam Year follows Financial Year | Pick Financial Year 2027 | Exam Year is set to 2027 and its list offers only "Next Year (2027)" |
| IM-103 | Clearing Financial Year | Clear Financial Year | Exam Year is cleared too |
| IM-104 | Intakes options | Open Intakes | Only Spring and Fall |
| IM-105 | Intake Code is derived | Pick Financial Year 2027 and Intakes Fall | Intake Code shows **20272** (read-only); Spring gives 20271 |
| IM-106 | Intake Code placeholder | Before both are picked | Intake Code shows "Set Financial Year and Intakes first" |
| IM-107 | Description auto-fill | Pick Financial Year 2027 and Intakes Fall, without typing a description | Description becomes "Fall 2027"; changing Intakes to Spring updates it to "Spring 2027" |
| IM-108 | Typed description is kept | Type a description, then change Financial Year or Intakes | The typed description is not overwritten |
| IM-109 | Required fields | Click **Continue** with every field empty | Stays on step 1 with: "Description is required", "Financial Year is required", "Exam Year is required", "Please select an Exam Month", "Intakes is required", "Last Date for Re-registration is required", "Grievance Start Date is required", "Grievance End Date is required"; the page scrolls to the first error |
| IM-110 | Error clears on fix | Trigger the errors, then fill a field | That field's error disappears |
| IM-111 | Grievance order (live) | Grievance Start 15-Jan-2027, then Grievance End 10-Jan-2027 | "Grievance End Date must be on or after the Grievance Start Date" shows at once |
| IM-112 | Grievance order fixed from Start | With the error above, change Start to 05-Jan-2027 | Error clears |
| IM-113 | Grievance same day | Start and End both 10-Jan-2027 | No error |
| IM-114 | Set As flags optional | Leave both Set As boxes unticked and Continue | Moves to step 2 |
| IM-115 | Valid step 1 | Fill every required field correctly and click Continue | Moves to step 2 (Semester Planning Calendar) |
| IM-116 | Cancel | Click **Cancel** or ✕ on step 1 | Modal closes; nothing is saved; reopening shows a blank form |
| IM-117 | Click outside doesn't close | Click on the dark area outside the modal | Modal stays open, entered values kept |

## 9. Create intake: step 2 (Semester Planning Calendar)

Examples below use **Spring 2027** (earliest allowed date 01-Oct-2026) unless stated.

| ID | Scenario | Steps | Expected result |
|---|---|---|---|
| IM-120 | Step 2 layout | Reach step 2 | Left list with "Semester 1" ("No dates set"), **Add Semester** button; right panel "1st Semester Planning Calendar · Semester 1 of 1" |
| IM-121 | Add semester | Click **Add Semester** | "Semester 2" is added and opened; the count shows (2) |
| IM-122 | Remove semester | With 2 semesters, click the bin on Semester 2 | Semester 2 is removed; the bin is hidden when only one semester is left |
| IM-123 | Remove the open semester | Open Semester 2 of 3, remove it | The list renumbers (Semesters 1–2) and a remaining semester is shown |
| IM-124 | Switch semester | Click a semester in the left list | Its dates are shown on the right; each semester keeps its own dates |
| IM-125 | Semester start in list | Set Semester 1 start to 01-Feb-2027 | Left list shows "Starts 2027-02-01" |
| IM-126 | Required dates | Click **Save Intake** with the semester dates empty | "Semester 1 start date is required", "Semester 1 term 1 end date is required", "Semester 1 term 2 start date is required", "Semester 1 end date is required" |
| IM-127 | Required on a later semester | Fill Semester 1 fully, leave Semester 2 empty, Save | Semester 2 opens automatically and shows its "Semester 2 … is required" errors |
| IM-128 | Optional dates | Leave admission, re-entry, lump sum, resit, final exam and clearance dates empty | Saves without errors |
| IM-129 | Semester end before start | Start 01-Feb-2027, End 31-Jan-2027 | "Semester 1 end date must be on or after its start date" |
| IM-130 | Before earliest date (Spring) | Spring 2027, Start 30-Sep-2026 | "Semester 1 start date can't be before 01-Oct-2026" |
| IM-131 | On earliest date (Spring) | Spring 2027, Start 01-Oct-2026 | No error |
| IM-132 | Before earliest date (Fall) | Fall 2027, Term 1 End 31-Dec-2026 | "Semester 1 term 1 end date can't be before 01-Jan-2027" |
| IM-133 | Earliest date on every term field | Set each of start, term 1 end, term 2 start and end before the earliest date | Each field shows its own "can't be before …" error |
| IM-134 | No upper limit | Fall 2027, End 31-May-2028 | No error (an intake may run into the next year) |
| IM-135 | Admission more than 6 months early | Start 01-Feb-2027, Admission Start 31-Jul-2026 | "Semester 1 admission start date can't be more than 6 months before the semester start date" |
| IM-136 | Admission exactly 6 months early | Start 01-Feb-2027, Admission Start 01-Aug-2026 | No error |
| IM-137 | Admission check re-runs on start change | Admission Start 01-Sep-2026, then change Start to 01-Apr-2027 | The 6-month error appears without touching the admission date |
| IM-138 | Admission late fee order | Admission Start 10-Jan-2027, Late Fee 05-Jan-2027 | "Admission late fee date must be on or after the admission start date" |
| IM-139 | Admission end order | Late Fee 15-Jan-2027, Admission End 10-Jan-2027 | "Admission end date must be on or after the admission late fee date" |
| IM-140 | Re-entry late fee order | Re-entry Start 10-Jan-2027, Late Fee 05-Jan-2027 | "Re-entry late fee date must be on or after the re-entry start date" |
| IM-141 | Re-entry end order | Re-entry Start 10-Jan-2027, End 05-Jan-2027 | "Re-entry end date must be on or after the re-entry start date" |
| IM-142 | Resit order | Resit Start 10-Jul-2027, End 05-Jul-2027 | "Resit end date must be on or after the resit start date" |
| IM-143 | Final exam order | Final Exam Start 10-May-2027, End 05-May-2027 | "Final exam end date must be on or after the final exam start date" |
| IM-144 | Error clears when either side is fixed | Trigger IM-138, then move Admission Start earlier | Late fee error clears |
| IM-145 | Same-day pairs | Each pair set to the same date | No errors |
| IM-146 | Duration (weeks) | Start 01-Feb-2027, End 31-May-2027 | Duration shows **17** (rounded up), read-only, only on Semester 1 |
| IM-147 | Back keeps data | Fill step 2, click **Back**, then **Continue** | Step 1 and step 2 values are kept |

## 10. Create intake: save

| ID | Scenario | Steps | Expected result |
|---|---|---|---|
| IM-160 | Successful create | Fill both steps correctly and click **Save Intake** | Button shows "Saving…" and is disabled; then "Intake Created!" popup; after closing, the new intake is in the list |
| IM-161 | Request body | Check the POST request | `intakeCode` = financialYear × 10 + intakes; `month` = exam month name; `semCode` = 1, 2, 3… in list order; `term1StartDate` = semester start; `term2EndDate` = semester end; empty dates sent as `null`; dates sent as `YYYY-MM-DDT00:00:00` |
| IM-162 | durationInWeeks sent | Semester 1 = 17 weeks, Semester 2 = 19 weeks | `durationInWeeks` = longest semester + 2 = **21** |
| IM-163 | Set as academic intake | Create with **Academic Intake** ticked | After save, the blue card and the Academic "Current" badge show the new intake |
| IM-164 | Set as admission intake | Create with **Admission Intake** ticked | After save, the green card and the Admission "Current" badge show the new intake |
| IM-165 | Backend validation error | Cause a backend rejection (e.g. a rule the form doesn't check) | "Couldn't Create Intake" popup shows the backend message; closing it returns to the form with values kept |
| IM-166 | Double submit | Click Save twice quickly | Only one intake is created |
| IM-167 | Back-fill to older intakes | Create a new intake, then view older intakes of the previous periods | Older intakes have the new calendar copied as later semesters (backend back-fill), where they didn't already have that semester |

## 11. Edit intake

| ID | Scenario | Steps | Expected result |
|---|---|---|---|
| IM-180 | Open Edit | Actions → Edit | "Loading intake details…", then "Edit Intake — {code}" on step 1 |
| IM-181 | Prefill step 1 | Check step 1 | Every field matches the saved intake, including Set As boxes and dates |
| IM-182 | Old financial year kept | Edit an intake whose financial year is 2024 | Financial Year shows 2024 as an extra option besides Current / Next Year |
| IM-183 | Description not auto-changed | Change Intakes on Edit | The saved description is kept |
| IM-184 | Intake Code recalculated | Change Financial Year or Intakes | Intake Code updates to the new value |
| IM-185 | Prefill step 2 | Go to step 2 | One semester per saved calendar entry, in semester order, with saved dates |
| IM-186 | Intake without calendar | Edit an intake with no calendar | Step 2 shows one empty semester |
| IM-187 | Same validation as Create | Repeat IM-109 to IM-146 on Edit | Same errors and behaviour |
| IM-188 | Saved bad data caught | Edit an intake whose saved dates break a rule (e.g. end before start) and click Save | The error is shown and the save is blocked |
| IM-189 | Successful update | Change a date and click **Update Intake** | "Intake Updated!" popup; the list and cards show the change |
| IM-190 | Add / remove semesters on Edit | Add a semester, or remove one, then save | View shows the new number of semesters |
| IM-191 | Update failure | Cause a backend error | "Couldn't Update Intake" popup with the backend message; form values kept |
| IM-192 | Load failure | Edit when the GET fails | "Couldn't Load Intake" popup |

## 12. Delete intake

| ID | Scenario | Steps | Expected result |
|---|---|---|---|
| IM-200 | Confirm prompt | Actions → Delete | Prompt "Delete {description}?" with "This will permanently delete this intake. This can't be undone." |
| IM-201 | Cancel | Click **Cancel** | Prompt closes; intake stays |
| IM-201a | Click outside doesn't close | Click on the dark area outside the prompt | Prompt stays open |
| IM-202 | Successful delete | Delete an unused, non-current intake | Button shows "Deleting…"; then "Intake deleted successfully" toast and the row is gone |
| IM-203 | Current intake | Delete the current academic or admission intake | Error toast with the backend message (`intake_is_current`); intake stays |
| IM-204 | Intake in use | Delete an intake used by batches, students, payments etc. | Error toast listing the modules (`intake_in_use`); intake stays |
| IM-205 | Usage check unavailable | Delete while another service is down | Error toast (`intake_usage_check_failed`); intake stays |
| IM-206 | Already deleted | Delete the same intake from a second tab after it was deleted | Error toast with the backend message (`bad_request` or `not_found`) |

---