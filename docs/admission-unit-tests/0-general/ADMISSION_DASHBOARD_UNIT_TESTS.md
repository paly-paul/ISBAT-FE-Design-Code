# Admission Dashboard: Unit Test Cases

**Page:** Admission → General → Dashboard

A one-page overview of admissions: where the current intake's applicants came from, how many move
forward at each stage, the newest applications, and who is waiting for vetting or registration.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*These live inside the page and aren't exported, so they're checked through what the page shows.*

| Test | What should happen |
|---|---|
| Initials for a name (`initials`) | "Nakato Sarah" → "NS"; one word gives one letter; no letters gives "?" |
| Initials with no name | Taken from the application ref instead |
| Time since submitted (`timeAgo`) | "just now", "5m ago", "3h ago", "2d ago" |
| No submitted date | "—" |
| A submitted date in the future, or not a date | "recently" |
| Colour of a conversion step (`stepTone`) | Green from 80%, amber from 50%, red below 50% |
| Counts (`fmtCount`) | 1234 is shown as "1,234" |
| Slices of the source chart (`donutSegments`) | One slice per source with applicants; a source with none gets no slice |

## 2. The forms and pop-ups (Components)

The page has no form of its own. It opens the **View Applicant** pop-up (`ViewApplicantModal`), which
is shared with All Applicants and tested there.

## 3. The whole page (Page: `app/admission/dashboard/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

### Header

| Test | What should happen |
|---|---|
| Open the page | The title "Admission Dashboard" and its description are shown |
| Click "New Application" | Goes to Application Payment |
| User can't add payments | "New Application" and the "New" button on Recent Applications are hidden |

### Admission Progress

| Test | What should happen |
|---|---|
| Title | "Admission Progress — {intake name} ({code})", or just the code when the intake has no name |
| Under the title | "Application source mix + stage-to-stage conversion · {n} applicants, {n} active", with a "Current intake" label |
| While loading | A placeholder is shown in place of the charts |
| No admission intake is open | "No admission intake is open" and "Progress appears here once an intake is set as the current admission intake." |
| Loading fails | "Admission progress couldn’t load" with the server's message, or "The dashboard service didn’t return any data." |

#### Application Source Mix

| Test | What should happen |
|---|---|
| Source list | Each source's name, count and percentage, exactly as the server sends them |
| A source with no applicants | Still listed, greyed out |
| Centre of the chart | The total, with "APPLICANTS" |
| Point at a source | The centre shows that source's count and "{n}% OF TOTAL"; moving away brings the total back |
| Counsellor-Driven and Self-Service | Their percentages, labelled "Direct + CRM" and "ODel + Online" |
| Top Source | The source's name and "{n} applicants" |
| No applicants yet | Top Source is hidden |

#### Stage-to-Stage Conversion

| Test | What should happen |
|---|---|
| Steps | Five, in order: Enquiry → App. Payment → App. Filing → Vetting → Reg. Payment → Active Student |
| Each step | "{from} → {to}" counts and the percentage moving forward |
| First step | Applicants who didn't continue are shown as "{n} lost" |
| Other steps | Shown as "{n} pending" |
| Overall Conversion | The percentage, with "{n} enquiries · {n} active students" |

### Recent Applications

| Test | What should happen |
|---|---|
| The list loads | 6 per page, across all intakes: Ref No., Applicant Name, Phone, Programme, Intake, Status and Date |
| Missing values | Shown as "—" |
| Programme column | "{code} — {name}"; just the one it has if the other is missing; "—" if both are |
| Change page | The next 6 applications are loaded |
| Click a ref no., a name, or Actions → View | The View Applicant pop-up opens for that applicant |
| Actions → Review | Only for a "Submitted" application, when the user can open Vetting Desk; goes there |
| Actions → Register | Only for a "Vetted" application, when the user can register students; goes to Registrar's Desk |
| Actions → Student Profile | Only for a registered student, when the user can open Student Profile; goes to that student |
| Click "View All" | Goes to All Applicants; hidden if the user can't open it |
| No applications | "No applications found" |
| Loading fails | "Couldn't load recent applications" with the server's message and Retry, which loads the list again |
| The server refuses access (403) | The whole section is hidden |

### Vetting Queue and Ready to Register

| Test | What should happen |
|---|---|
| Each box | The total waiting, and the first 5 applicants with name, ref no. and programme |
| Vetting Queue row | "Docs {uploaded}/{total}" and how long ago it was submitted |
| Ready to Register row | The registration fee as "Paid" or "Pending" |
| Click a row, press Enter on it, or click "Open" | Goes to Vetting Desk or Registrar's Desk |
| User can't open that page | "Open" is hidden and the rows can't be clicked |
| While loading | "Loading queue…" |
| Nobody waiting | "No applicants in vetting queue" / "No applicants waiting to register" |
| Loading fails | "Couldn't load the vetting queue." / "Couldn't load the registration queue." with Retry, which loads that box again |
| The server refuses access (403) to one box | That box is hidden and the other takes the full width |
| The server refuses access to both | Neither box is shown |

## 4. Data loading (Custom hooks)

*The code that fetches the figures, tested without the page. The other three lists use the All
Applicants, Vetting Desk and Registrar's Desk hooks, which are tested with those pages.*

| Test | What should happen |
|---|---|
| Loading the progress figures (`useAdmissionDashboard`) | Loads the current admission intake when no intake is given |
| A specific intake | Loaded and remembered separately from the current one |

## 5. Server requests (API calls: `lib/api/admission/dashboard.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Loading the figures (`getAdmissionDashboard`) | GET `/api/v1/admissions/dashboard` |
| A specific intake | `?intakeGuid=…` is added |
| Mock mode is on | Returns sample figures and sends nothing |
| The server returns an error | The error's message is passed back to the page |
