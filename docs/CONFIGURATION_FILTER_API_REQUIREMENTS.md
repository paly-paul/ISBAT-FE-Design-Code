# Configuration Module: Filter API Requirements

**Date:** 2027-01-02
**For:** Backend team
**Scope:** Configuration module pages, as listed in the current menu
**Checked against:** `erp-docs` at commit `5381579` (2027-01-02)

## Why

The Configuration tables load one page of rows at a time. A column filter therefore needs a
parameter on the table's list API. Without one it could only filter the 10 rows on screen and would
miss matches on other pages.

This document lists:

1. parameters the frontend already sends that aren't in the docs (**please check these first**)
2. new parameters needed for column filters
3. two lists that have no `search`
4. what needs no backend change

**This replaces part of an earlier document.** `FINANCE_FILTER_API_REQUIREMENTS.md` (2026-12-07) said
the Finance master pages needed no backend change, because each page loaded its full list and filtered
it in the browser. Those pages now load one page at a time from the server, so they do need the
parameters in Priority 2.

Parameter names below are suggestions, except the ones in Priority 1 marked as already sent.

## General rules for every new parameter

- **On the existing list API:** each one is a query parameter on that page's existing `GET` list
  endpoint. No new endpoints are needed, and the response shape doesn't change.
- **Optional:** leaving it out returns everything, as today.
- **Combines with the rest:** works together (AND) with `search`, paging and the other filters.
- **Accurate `totalCount`:** reflects the filtered result, so paging stays correct.
- **No match:** returns an empty list, not an error.

---

## Priority 1: already sent by the frontend, not in the docs

These search boxes and filters are already on screen. If the API ignores the parameter, the user
searches and the list doesn't change. For each one, please **add the parameter, or add it to the docs
if it already works**.

### `search`

The fields are the ones each page's table shows.

| Page | API | `search` should match |
|---|---|---|
| Cooperates | `GET /api/v1/finance/cooperates` | `cooperateCode`, `cooperateName` |
| Discounts | `GET /api/v1/finance/discounts` | `discountCode`, `discountName` |
| Ledgers | `GET /api/v1/finance/ledgers` | `ledgerCode`, `ledgerName` |
| Other Ledgers | `GET /api/v1/finance/ledger-others` | `ledgerCode`, `ledgerName` |
| Currency Master | `GET /api/v1/finance/currencies` | `currencyCode`, `currencyName` |
| Receipt Books | `GET /api/v1/finance/receipt-books` | `bookCode`, `prefix` |
| General Settings | `GET /api/v1/finance/gen-sets` | `type`, `condition` |
| Banks | `GET /api/v1/finance/banks` | `shortCode`, `bankName` |
| Bank Branches | `GET /api/v1/finance/bank-branches` | `shortCode`, `branchName` |
| Proc Banks | `GET /api/v1/finance/proc-banks` | `shortCode`, `bankName` |
| Proc GL Accounts | `GET /api/v1/finance/proc-gl-accounts` | `shortCode`, `accName` |
| Fee Clearance Master | `GET /api/v1/assessment/assessment-types` | `assessmentCode`, `assessmentName` |
| Question FAQs | `GET /api/v1/assessment/question-faqs` | `questionText`, `answerText` |

### Filters

| Page | API | Parameter | Type | Today |
|---|---|---|---|---|
| Exam Rules | `GET /api/v1/assessment/exam-rules` | `sectionType` | int (`1` MCQ, `2` Descriptive) | Already sent. Should return rules where any of sections A, B or C has this `type` |
| General Settings | `GET /api/v1/finance/gen-sets` | `type` (new) | string, e.g. `LEF` | The Type filter sends its value as `search`. It needs its own parameter with an exact match |

---

## Priority 2: new parameters for column filters

### Finance

| Page | API | New parameter | Type | Column | Options from |
|---|---|---|---|---|---|
| Discounts | `GET /api/v1/finance/discounts` | `calcType` | int (`1` Amount, `2` Percentage) | Calculation Type | `GET /finance/enums/discount-calc-types` |
| | | `carryForward` | bool | Carry Forward | Yes / No |
| | | `isCorporate` | bool | COP | Yes / No |
| Ledgers | `GET /api/v1/finance/ledgers` | `procGlAccountGuid` | guid | GL Account | `GET /finance/proc-gl-accounts/dropdown` |
| Other Ledgers | `GET /api/v1/finance/ledger-others` | `procGlAccountGuid` | guid | GL Account | `GET /finance/proc-gl-accounts/dropdown` |
| Currency Master | `GET /api/v1/finance/currencies` | `isDefault` | int (`0` No, `1` Yes) | Default | Yes / No |
| Receipt Books | `GET /api/v1/finance/receipt-books` | `bookCategory` | int (`1` A, `2` B) | Book Category | `GET /finance/enums/receipt-book-categories` |
| | | `status` | int (`0` Inactive, `1` Active) | Status | `GET /finance/enums/receipt-book-statuses` |
| Banks | `GET /api/v1/finance/banks` | `status` | int (`1` Inactive, `2` Active) | Status | `GET /finance/enums/proc-bank-statuses` |
| Bank Branches | `GET /api/v1/finance/bank-branches` | `bankGuid` | guid | Bank | `GET /finance/banks/dropdown` |
| | | `status` | int (`1` Inactive, `2` Active) | Status | `GET /finance/enums/proc-bank-statuses` |
| Proc Banks | `GET /api/v1/finance/proc-banks` | `status` | int (`1` Inactive, `2` Active) | Status | `GET /finance/enums/proc-bank-statuses` |
| | | `blocked` | bool | Blocked | Yes / No |
| Proc GL Accounts | `GET /api/v1/finance/proc-gl-accounts` | `type` | int (`1` Asset, `2` Liability, `3` Equity, `4` Revenue, `5` Expense) | Type | `GET /finance/enums/proc-gl-account-types` |
| | | `status` | int (`1` Inactive, `2` Active) | Status | `GET /finance/enums/proc-gl-account-statuses` |
| | | `blocked` | bool | Blocked | Yes / No |

**Ledgers and Other Ledgers:** the list returns `intGlAccount`, but the dropdown returns only
`procGlAccountGuid`. Please accept the guid and match it to `intGlAccount` on the server.

### Other areas

| Page | API | New parameter | Type | Column | Options from |
|---|---|---|---|---|---|
| Faculty Master | `GET /api/v1/academic/faculties` | `campusGuid` | guid | Campus | `GET /academic/campus/dropdown` |
| | | `deanEmployeeGuid` | guid | Dean | `GET /users/employees/dropdown` |
| Followup Status | `GET /api/v1/admissions/follow-up-statuses` | `isClose` | int (`0` No, `1` Yes) | Closes Followup | Yes / No |
| Student Category Master | `GET /api/v1/students/sponsor-categories` | `mandatoryFeeCheck` | int (`0` No, `1` Yes) | Mandatory Fee Check | Yes / No |
| Designation Master | `GET /api/v1/users/designations` | `minQualificationGuid` | guid | Min. Qualification | `GET /users/course-levels/dropdown` |
| Country Master | `GET /api/v1/users/countries` | `defaultCountry` | int (`0` No, `1` Yes) | Default | Yes / No |

---

## Priority 3: lists with no `search`

These pages have no search box because the API takes only `page` and `pageSize`. Low priority, as both
lists are probably short.

| Page | API | `search` should match |
|---|---|---|
| Student Category Master | `GET /api/v1/students/sponsor-categories` | Category name |
| Service Category Master | `GET /api/v1/students/service-categories` | `categoryName` |

---

## Question to confirm

**Is `GET /api/v1/users/skills` paged?** The docs say it returns every skill as a plain array. The
frontend sends `page` and `pageSize` and can read either shape. If it is paged, Skill Management also
needs `approvalStatus` and `proficiency` parameters. If it isn't, nothing is needed.

---

## No backend change needed

### Done in the frontend (2027-01-02, not released yet)

| Page | Column filter | Parameter |
|---|---|---|
| Receipt Books | Category | `category` |
| Skill Management | Employee | `employeeGuid` |
| Programme Group | Programme Level | `programLevelGuid` |
| Specialization | Programme and Semester (dropdowns above the table) | `programGuid`, `semesterGuid` |

### Can be added in the frontend (not started)

| Page | What | How |
|---|---|---|
| Specialization Management | Search by Reg No or name; Current Stream filter | The whole batch's students are already loaded |
| Feedback Master | Feedback Type filter | All forms for the chosen intake are already loaded |
| Skill Management | Proficiency filter | All skills are already loaded, if the API isn't paged (see the question above) |

### Already covered

| Page | Filter |
|---|---|
| Room Management | Room type (`roomType`) |
| Exchange Rates, history | Currency and dates (`currencyGuid`, `fromDate`, `toDate`) |
| Faculty, Campus and Country Master | Faculty Name; Campus Name and Location; Nationality (through the documented `search`) |
| Skill Management | Approval Status (in the browser; see the question above) |
| Termination Reason Master | Search box (`search`) |

The remaining Configuration pages have only code, name or number columns, so `search` is enough.
**Service Types** has one column, so it needs no column filter.
