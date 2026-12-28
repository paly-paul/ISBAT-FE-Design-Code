# Vetting Desk: Unit Test Cases

**Page:** Admission → Admission Flow → Vetting Desk

The Vetting Desk is stage 3 of admission. The Assistant Registrar reviews each submitted application's
documents and minimum standards, then approves it, rejects it with a reason, or puts it on hold while
original documents are awaited. The page has three tabs: Vetting Queue, Waiting List and Rejections.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Show a date | Shown in the app's short date format |
| Show an empty value | Shown as **—** |
| Work out why Approve is blocked | No current intake → "No current admission intake is configured."; a different intake → "Only applications and payments of the current admission intake can be approved. This application is for {intake}; the current admission intake is {code} — {description}."; the current intake → not blocked |
| Count remarks characters | Spaces at the ends aren't counted |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Review pop-up (`VettingReviewModal`)

| Test | What should happen |
|---|---|
| Open "Review" | The applicant's details, photo, documents and review summary are shown |
| The application can't be loaded | "Couldn't Load Application" pop-up with the server's message, or "Failed to load application details." |
| Click a document | It opens in the preview |
| Approve is blocked by the intake | The reason is shown, with "You can still reject it or place it on hold.", and Approve is disabled |
| Click Approve | "Application Approved!" pop-up: "{name}'s application has been approved." |
| Click "Wait for Original Documents" | "Application On Hold" pop-up: "{name} is now waiting on original documents." |
| Hold remarks | Optional, up to 500 characters, with a live count |
| Opened from the Waiting List | Only Approve and Reject are shown |
| Opened from Rejections | "View only. This application has been rejected — revert the rejection to vet it again." |
| User has no approve, reject or hold permission | "View only. You don't have permission to approve, reject or hold applications." |
| Only some permissions | Only those buttons are shown |
| An action fails | "Action Failed" pop-up with the server's message |
| Action in progress | Button reads "Approving…" / "Saving…" and can't be clicked again |
| Click outside the pop-up | The pop-up stays open |

### Reject pop-up (`RejectModal`)

| Test | What should happen |
|---|---|
| Click "Confirm Rejection" with nothing filled in | "Please select a Rejection Reason", "Detailed Remarks are required" |
| Fix a field | Its message disappears |
| Remarks | Shown with a live "(N/max)" count; can't go past the maximum |
| Reject correctly | "Application Rejected" pop-up: "The applicant has been notified of the outcome." |
| The server rejects it | "Couldn't Reject Application" with the server's message |
| Rejecting is in progress | Button reads "Rejecting…" and can't be clicked again |
| Click Cancel or ✕ | The pop-up closes and the form is cleared; if anything was entered, "Discard changes?" asks first |

### Revert rejection pop-up (`RevertRejectionModal`)

| Test | What should happen |
|---|---|
| Open "Revert" | Shows the current rejection reason |
| Click "Revert to Queue" | "Rejection Reverted" pop-up: "{name}'s application is back in the Vetting Queue." |
| The server rejects it | "Couldn't Revert Rejection" with the server's message |
| Reverting is in progress | Button reads "Reverting…" and can't be clicked again |
| Click Cancel or ✕ | The pop-up closes and nothing changes |

## 3. The whole page (Page: `app/admission/vetting/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | Title "Stage 3 · Application Vetting Desk", the subtitle "Assistant Registrar reviews documents & minimum standards" and the three tabs are shown |
| Tab counts | Vetting Queue shows the pending count; Waiting List and Rejections show their totals once loaded |
| Vetting Queue | Lists applicant name, documents and submitted date; search by Application Ref No. or student, applied shortly after the user stops typing |
| Waiting List | Lists applicant, contact, submitted, waiting since and remarks; search by ref no, phone, email or name |
| Waiting List is empty | "No applications on hold" — "Applications marked as waiting at vetting will show here." |
| Rejections | Lists applicant, contact, submitted, rejected and reason |
| Rejections is empty | "No rejected applications" — "Applications rejected at vetting will show here with their reason." |
| Programme column (all three tabs) | "{code} — {name}"; just the one it has if the other is missing; "—" if both are |
| Filters match nothing | The empty message with a "clear filters" option |
| Click Review or the applicant's name | Opens the Review pop-up |
| Click Reject in the Review pop-up | Opens the Reject pop-up |
| An application is approved, held, rejected or reverted | The lists and counts refresh |

## 4. Data loading (Custom hooks: `hooks/admission/useVetting.ts`)

*The code that fetches and saves vetting data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading the queue (`useVettingQueue`) | Asks the server for the right page and filters |
| Loading the Waiting List and Rejections | Only loads when that tab is open |
| Loading one application (`useVettingApplicationDetail`) | Loads only once the Review pop-up is open |
| Approving or rejecting (`useVetApplication`) | Saves, then refreshes the queue, Waiting List and Rejections |
| Putting on hold (`useWaitApplication`) | Saves, then refreshes the queue and Waiting List |
| Reverting (`useRevertApplicationRejection`) | Saves, then refreshes Rejections and the queue |

## 5. Server requests (API calls: `lib/api/admission/vetting.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Asking for the queue (`getVettingQueue`) | GET `/api/v1/admissions/vetting/applications` with page and filters; empty filters are left out |
| Asking for one application (`getVettingApplicationDetail`) | GET `/api/v1/admissions/vetting/applications/{guid}` |
| Asking for the Waiting List (`getVettingWaitingList`) | GET `/api/v1/admissions/vetting/waiting-list` |
| Asking for Rejections (`getVettingRejections`) | GET `/api/v1/admissions/vetting/rejections` |
| Putting on hold (`waitApplication`) | Sent to `/api/v1/admissions/vetting/applications/{guid}/wait`, with remarks if given |
| Approving or rejecting (`vetApplication`) | Sent to `/api/v1/admissions/application-filling/{guid}/vet` |
| Reverting (`revertApplicationRejection`) | POST to `/api/v1/admissions/vetting/applications/{guid}/revert-rejection` |
| The server sends back nothing | The page shows an empty list instead of crashing |
| The server returns an error | The error's message is passed back to the page |
