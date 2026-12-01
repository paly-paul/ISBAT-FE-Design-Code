# Admission Module: API Requirements

**Date:** 2026-12-01
**For:** Backend team
**Scope:** Admission module pages, as listed in the current menu

## Why

A few Admission screens make an **extra API call only to turn an ID into a display value**, because
the response carries the ID but not the value to show. Adding these fields to the existing
responses lets the frontend drop those calls.

## General rules

- **Response fields only:** every item below is a **new field in an existing response**. No new
  endpoints and no new query parameters.
- **Null for no value:** when the record has no value (e.g. no phone country saved), return
  `null`, the same as the existing `mobileCountryName` / `mobileCountryPrefix` fields.

---

## 1. Numeric dialling code for phone numbers

**APIs:**
- `GET /api/v1/admissions/enquiries` (list, each item)
- `GET /api/v1/admissions/enquiries/{guid}` (single enquiry)

**Pages:** Admission → Enquiry → Enquiry List (Phone column) and the enquiry details popup opened
from it.

Today each enquiry has `mobileCountryGuid`, `mobileCountryName` and `mobileCountryPrefix`, but the
prefix is the country master's short code (`"UG"`, `"IND"`, `"CAR"`), not the dialling code. To
show `+256 2637627` the frontend has to load the whole countries list
(`GET /users/countries?page=1&pageSize=200`) just to find `256`.

| New field | Type | Example | Meaning |
|---|---|---|---|
| `mobileDialCode` | string \| null | `"256"` | Numeric dialling code of `mobileCountryGuid` (the country's `countryCode`) |
| `spPhoneDialCode` | string \| null | `"236"` | Same, for the sponsor's phone (`spPhoneCountryGuid`) |

With these fields, Enquiry List and the enquiry details popup no longer need the countries call.
Forms where staff **pick** a country (On-Desk Enquiry, Application Payment, Application Filing)
still use the countries list for their pickers, which is expected.

---

## 2. Intake code / name on a single enquiry

**API:** `GET /api/v1/admissions/enquiries/{guid}`
**Page:** the enquiry details popup (opened from Enquiry List / Enquiry Followup)

The enquiry carries only `intakeGuid`. To show the Intake field (e.g. `20271 — Spring 2027`) the
popup loads the full intakes dropdown.

| New field | Type | Example | Meaning |
|---|---|---|---|
| `intakeCode` | string \| null | `"20271"` | Code of the enquiry's intake |
| `intakeName` | string \| null | `"Spring 2027"` | Description of the enquiry's intake |

Adding the same two fields to the list response (`GET /enquiries`) would also be useful for
consistency, though the list page doesn't show an Intake column today.

---

## Questions to confirm

1. **Two docs for All Applicants:** `get-all-applicants.md` and `get-applicants.md` both describe
   `GET /api/v1/admissions/application-filling/applicants`, with different `status` values. One
   accepts `Waiting, Submitted, Vetted, Rejected, Registered`; the newer one also accepts
   `Yet to Submit`. Which one is correct? The frontend currently follows the newer one,
   including `Yet to Submit`. Please remove the outdated doc.
2. **`campusName` on a single enquiry:** the frontend notes `campusName` used to come back `null`
   from `GET /enquiries/{guid}`, while the list response now fills it in. Is it now always
   filled in on the single-enquiry response too?

---

## Already done on the frontend (no backend change needed)

The column filters added on 2026-11-30 are now used:

| Page | Filters | Parameters used |
|---|---|---|
| Enquiry List | Programme Interest, Channel, Campus | `programGuid`, `enquirySourceName`, `campusGuid` |
| Enquiry Followup | Programme Interest | `programGuid` |
| Vetting Desk: Queue | Programme, Type | `programName`, `type` |
| Vetting Desk: Waiting / Rejected | Programme, Type | `programGuid`, `type` |
| All Applicants | Programme, Intake, Status | `programName`, `intakeCode`, `status` |
| Application Payment Status | Programme | `programName` |

The frontend also stopped making these lookup calls where the response already had the value:

- **Enquiry details popup:** the genders lookup now runs only when `genderLabel` is missing.
- **View Applicant popup:** the programme lookup now runs only when `programName` is missing.
- **Application Payment:** the full intakes list now loads only when a pre-filled intake isn't
  one of the open intakes.
- **Enquiry List:** the Status column now uses `enquiryStatusName` from the response.
