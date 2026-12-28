# On-Desk Enquiry: Unit Test Cases

**Page:** Admission → Enquiry → On-Desk Enquiry

The On-Desk Enquiry page is where front-desk staff record a walk-in enquiry: the candidate's
details, contact information, the programme and campus they're interested in, and optional sponsor
details. The candidate's email must be verified with a one-time code before the enquiry can be saved.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and format values. Each test gives one input
and checks the output.*

| Test | What should happen |
|---|---|
| Format a phone number with its country code | The dial code and number are joined into one phone value (`formatEnquiryPhone`) |
| Work out the latest allowed date of birth | Today minus 10 years |
| Work out the earliest allowed enquiry date | Today minus 3 months |
| First and last name together | Their combined length is counted, including the space between them |
| Check a name | Letters and spaces pass; digits or symbols fail |
| Check an email | `name@domain.com` passes; `name@`, `name.com` and text with spaces fail |
| Check a phone number | 7 to 15 digits pass; fewer or more fail |

## 2. The forms and pop-ups (Components)

*Each pop-up tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Enquiry form (on the page)

| Test | What should happen |
|---|---|
| Click Save with nothing filled in | "First Name is required", "Last Name is required", "Phone is required", "Email is required", "Gender is required.", "Date of Birth is required", "Programme is required.", "Please select a Campus", "Please select a Country", "Enquiry date is required." |
| Name has digits or symbols | "Student name must contain only letters and spaces." |
| First and last name too long together | "First and last name together must be 50 characters or fewer (now N)" |
| Phone has too few or too many digits | "Phone must be 7 to 15 digits" |
| Phone entered without a country code | "Select the phone’s country code" |
| Email typed wrongly | "Enter a valid email" |
| Email not yet verified | "Verify the email before saving" |
| Date of birth less than 10 years ago, or more than 100 years ago | "Date of birth must be between {earliest date} and {latest date}." |
| Enquiry date in the future or older than 3 months | "Enquiry date must be within the last 3 months and not in the future." |
| Notes longer than 100 characters | "Notes must be 100 characters or fewer" |
| Sponsor phone has too few or too many digits | "Sponsor phone must be 7 to 15 digits" |
| Sponsor phone without a country code | "Select the sponsor phone’s country code" |
| Sponsor email typed wrongly | "Enter a valid sponsor email" |
| Sponsor fields left empty | No error: the sponsor section is optional |
| No admission intake is open | "No admission intake is open right now. Please contact the admissions office." |
| No "Direct" enquiry source is set up | 'No "Direct" enquiry source exists — add it in Config › Enquiry Source first' |
| Look at the Source and Preferred Intake fields | Both are read-only (Source shows "Direct") |
| Programme picked before Campus | The Programme list is empty until a campus is picked |
| Change the campus | The picked programme is cleared |
| Fix a field that had an error | That field's message disappears |
| Several fields wrong | The page scrolls to the first one |

### Email field (`EnquiryEmailField`)

| Test | What should happen |
|---|---|
| Type a valid email | The Verify button is enabled |
| Email too long | "Email must be N characters or fewer." |
| Change the email after verifying it | The verified tick is removed; it must be verified again |
| The verification has expired | "Verification expired. Verify the email again to save." |
| Email not verified | Status line reads "Verify the candidate’s email to enable saving." and Save is disabled |
| Email verified | Status line reads "Email verified. You can save the enquiry now." and Save is enabled |

### Email code pop-up (`EnquiryEmailVerifyModal`)

| Test | What should happen |
|---|---|
| Open the pop-up | "Sending a 6-digit code…" is shown, then the code boxes |
| Just after a code is sent | "Resend in Ns" counts down; the resend link is disabled |
| The countdown finishes | "Send a new code" becomes clickable |
| Enter a wrong or old code | "Wrong or expired code. Check it and try again, or send a new code." |
| Too many codes asked for today | "You have reached the OTP limit for this email. Try again tomorrow." |
| The code can't be sent | "Couldn’t send the code. Please try again." |
| Enter the right code | The pop-up closes and the email shows as verified |
| Click ✕ | The pop-up closes; the email stays unverified |

### Save result pop-ups

| Test | What should happen |
|---|---|
| Save succeeds | "Enquiry Saved!" pop-up: "Enquiry {code} has been recorded." |
| Close the success pop-up | The form is cleared, ready for the next enquiry |
| The server rejects a field (e.g. duplicate phone) | The server's message is shown under that field |
| Any other server error | "Couldn't Save Enquiry" pop-up with the server's message |

## 3. The whole page (Page: `app/admission/ondesk-enquiry/page.tsx`)

*The page tested as the user sees it, with fake data in place of the real server.*

| Test | What should happen |
|---|---|
| Open the page | The enquiry form is shown, with the current admission intake filled in |
| Fill everything correctly, verify the email and Save | The enquiry is sent once and "Enquiry Saved!" is shown |
| Saving is in progress | The Save button can't be clicked again |
| Click Clear with details entered | "Discard changes?" pop-up. "Keep editing" loses nothing; "Discard & clear" resets every field and message, including the verified email |
| Campus, programme, gender and country lists | Each is filled from the server |

## 4. Data loading (Custom hooks: `hooks/admission/useEnquiries.ts`)

*The code that fetches and saves enquiry data, tested without the page.*

| Test | What should happen |
|---|---|
| Loading the gender list (`useEnquiryGenders`) | Asks the server once and keeps the result |
| Reloading the dropdowns (`useReloadEnquiryDropdowns`) | Fetches the dropdown lists again |
| Creating an enquiry (`useCreateEnquiry`) | Sends the form, then refreshes the enquiry list and counts |
| Asking for an email code (`useRequestEnquiryEmailOtp`) | Sends the email; passes any error back |
| Checking an email code (`useVerifyEnquiryEmailOtp`) | Sends the email and code; returns whether it was accepted |

## 5. Server requests (API calls: `lib/api/admission/enquiry.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| Saving an enquiry (`createEnquiry`) | POST to `/api/v1/admissions/enquiries`; empty optional fields are left out |
| Asking for a code (`requestEnquiryEmailOtp`) | POST to `/api/v1/admissions/enquiries/email-otp/request` |
| Checking a code (`verifyEnquiryEmailOtp`) | POST to `/api/v1/admissions/enquiries/email-otp/verify` |
| Loading genders (`getEnquiryGenders`) | Returns a list, or an empty list if the server sends nothing |
| Mock mode is on | Returns fake data and sends nothing to the server |
| The server returns an error | The error's message is passed back to the page |
