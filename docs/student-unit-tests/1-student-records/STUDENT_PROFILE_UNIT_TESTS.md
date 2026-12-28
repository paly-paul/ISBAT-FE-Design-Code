# Student Profile: Unit Test Cases

**Page:** Student → Student Records → Student Profile

Everything about one student in one place. Staff search for a student, or arrive from Student Master,
and see their details in four tabs: Profile Info, Timeline, Academic Record and ID Card. The ID Card
tab is where a card is issued, renewed, downloaded and printed. Sponsor, discount, refugee status and
transfers are managed on other pages, which this page links to.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and check values. Each test gives one input
and checks the output. The ones marked "page" live inside the page, so they're checked through what
it shows.*

| Test | What should happen |
|---|---|
| Fill in the student from a link (`normalizeStudentDetail`) | Reg no., programme, semester and batch are taken from the server's other field names when the usual ones are missing |
| Current card (`currentCardIssue`) | The card with the latest issue date, whatever order the history comes in; none when there's no card |
| Initials (page) | "Kato Samuel" → **KS**; at most 2 letters |
| Discount (page), with a name | The name |
| Discount with no name | "25%" for a percentage, "Amt 600,000" for an amount |
| Discount cancelled, or none | "None" |
| Discount for one semester only | "{discount} · one semester" while the student is in that semester, then "None" |
| Intake (page) | "Spring 2027 (20271)" from either its code or its name; shown as sent when it isn't in the intake list |
| Dates (`formatDate`) | dd/mm/yyyy; "—" when empty or not a date |
| Photo link (`sameOriginApiUrl`) | A link to our API keeps only its path; any other link is unchanged |

## 2. The forms and pop-ups (Components)

*Each piece tested on its own: does it show the right things, and react correctly when the user
types, picks or clicks?*

### Student search (`StudentLookup`)

| Test | What should happen |
|---|---|
| Type a number, or a name | Searches by registration number, or by name |
| Pick a student | That student is loaded |
| Clear | Only offered once a student is loaded; empties the box |

### Timeline tab (`StudentTimeline`)

| Test | What should happen |
|---|---|
| Open it | Joined, Joined Intake, Current Semester and History Records, then each record from oldest to newest |
| Something changed since the record before | The new value with "was {old value}" |
| A value missing on either record | Not marked as a change |
| The current record | Marked "Current" |
| No history | "No history has been recorded for this student since joining." |
| Fails to load | "Couldn’t load the timeline" with the reason and Try again |
| No permission, or the student isn't found | The reason, without Try again |

### Academic Record tab (`StudentAcademicRecord`)

| Test | What should happen |
|---|---|
| Open it | Credits Earned, Units Passed, Awaiting Results and Current Semester, with the semester the server picks opened |
| Click a semester | Opens or closes it |
| Expand all, Collapse all | Opens or closes every semester; not offered with only one |
| A unit | Code, name, credits, IA and UE marks ("—" when not entered) and Pass, Fail, Result Late or Pending |
| Only the credit summary fails | "Couldn’t load the credit summary."; the semesters still show |
| The semesters fail | "Couldn’t load the academic record" with the reason and Try again |
| No permission, not found, or no programme assigned yet | The reason, without Try again |
| No units set up, or none in a semester | "No curriculum units are set up for this student’s programme yet." or "No units in this semester." |

### QR code (`IdCardQrImage`, `IdCardQrScan`)

| Test | What should happen |
|---|---|
| The QR picture can't be loaded | "QR code not available" |
| Click Verify QR | Scan Result, Student, Reg. No. and Card Expiry |
| The scan finds no active card | "No active card", "Expired" or "Revoked" in red |
| The scan returns nothing | "The scan returned no details." |
| The scan fails | The server's message, or "Could not verify the QR code." |

### Change Photo pop-up (`ChangePhotoModal`)

| Test | What should happen |
|---|---|
| Open it | "Take Photo" and "Upload Photo" |
| Upload a file that isn't JPG or PNG | "Photo must be a JPG or PNG image." |
| Upload an empty file or one over 2 MB | "Photo must be 2 MB or smaller." |
| Upload a valid photo | "Photo Updated!" |
| The save fails | "Couldn't Save Photo" with the reason; closing it lets the user try again |
| Take a photo | The camera starts; Capture, then Use Photo or Retake |
| The camera is blocked, missing or in use | The reason, with Try Again and Upload Photo |
| Close the camera | The camera is switched off |

### Photo viewer (`PhotoLightbox`)

| Test | What should happen |
|---|---|
| Open it | The photo with the student's name, number and programme |
| Click ✕ or press Escape | It closes |
| The photo can't be loaded | "This photo couldn’t be loaded." |

## 3. The whole page (Page: `app/student/profile/page.tsx`)

*The full page as staff use it, with a fake server behind it.*

### Loading a student

| Test | What should happen |
|---|---|
| Open the page | "No Student Selected" and the search |
| Pick a student | "{name} profile loaded", with Profile Info open |
| Arrive from Student Master | The student is loaded, and "Back to Student Master" goes back |
| Click Clear | Back to "No Student Selected"; a student that came from a link doesn't load again |
| Arrive from Student Master, and the student can't be loaded | "Couldn't load this student's profile." with the reason |
| Load another student | Opens on Profile Info again, with nothing left over in the ID card form |

### Banner

| Test | What should happen |
|---|---|
| A loaded student | Name, student number, programme, campus, Registration No., Batch, Semester, Joined Intake, Learning Mode and Fee Structure |
| No student number | The registration number instead |
| No fee structure on the student | The one on their current timeline record |
| Sponsor | The sponsor just assigned, else the one on the student, else "Unassigned"; opens the Sponsor pop-up on Student Master |
| Discount | Opens Discount Allocation for that student |
| Refugee Status | "Checking…" while loading, then "Refugee · ID {id}", "Not a refugee" or "—"; opens the Refugee Status pop-up on Student Master |
| Student Actions menu | Batch Transfer, Prog. Transfer and Learning Mode, each opened for that student |
| The student has dropped out | Dropout Rejoin is offered too |
| User has no edit permission | No Actions menu and no way to change the photo |
| Click the photo | Opens it full size, with "Change photo" for users who can edit |
| No photo, or it can't be loaded | The student's initials; clicking opens Change Photo for users who can edit |

### Profile Info tab

| Test | What should happen |
|---|---|
| Personal details | First Name, Last Name, Gender, Nationality, Primary Email and Mobile, read-only |
| Nationality not sent by name | Looked up from the country list; "—" when it isn't there |
| Academic details | Programme and faculty, Joined Intake, Academic Intake ("Current" when it is), Registration Type and Registration Date |
| No registration date on the student | The joining date from the timeline |
| A refugee student | Refugee Details with the refugee ID; not shown for anyone else |

### ID Card tab

| Test | What should happen |
|---|---|
| No card yet | "Not issued yet", empty dates and a Remarks box |
| A card exists | "Issued", with its dates filled in and no Remarks box |
| Click Issue Card with no card yet | Sends the dates and remarks; "ID Card Issued!" |
| A card already exists | No Issue Card; Renew and Save Dates instead |
| Click Renew | Saves the dates on the current card; "ID Card Renewed!" |
| Click Save Dates | Saves the dates on the current card; "Card Dates Updated!" |
| Click Save Dates with a date missing | "Enter both the joining date and the expiry date."; nothing is sent |
| The server refuses | "Couldn't Issue ID Card", "Couldn't Renew ID Card" or "Couldn't Update Card Dates", with its message |
| While the card is loading | "Loading…" and no Issue Card |
| The card can't be loaded | "Status unavailable" with the reason, and no Issue Card |
| User has no edit permission | No Issue Card, Renew or Save Dates |
| Change a date | The card preview changes with it |
| Card preview | Name, programme, semester, reg no., photo, QR code, card no., batch, batch time, nationality and dates |
| Click Download | Saves the preview as `ID_Card_{reg no}.png`; "Could not download the ID card" when it fails |
| Click Print | Prints only the card |
| User can't download or print | That button is hidden |

### Leaving with unsaved changes

| Test | What should happen |
|---|---|
| Change a card date or remark, then click Clear, Back, a banner link or an action, or pick another student | Asks "Discard changes?" first |
| Nothing changed | Goes straight there |

## 4. Data loading (Custom hooks)

*The code that fetches the data, tested without the page.*

| Test | What should happen |
|---|---|
| Student and timeline (`useStudent`, `useStudentTimeline`) | Load only once a student is chosen |
| ID card (`useIdCard`) | Loads only once a student is chosen |
| Issue a card or save its dates | The student's card is loaded again |
| Save a photo (`useUpdateStudentPhoto`) | The student and their card are loaded again |
| Verify QR (`useScanIdCardQr`) | Asks the server only when clicked |
| Credits and units (`useCreditAccumulation`, `useProgramUnits`) | Load only once a student is chosen |
| Dropped-out check (`useDropoutStudents`) | Searches by the student's registration number |

## 5. Server requests (API calls)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| One student and their timeline | GET `/api/v1/students/{student}` and `/students/{student}/timeline` |
| Saving a photo | PUT `/api/v1/students/{student}/photo` with the file |
| Credits and units | GET `/api/v1/students/{student}/academic-record/credit-accumulation`, and the student's units |
| The ID card | GET `/api/v1/students/id-cards/{student}`; "not found" means no card, any other error is passed on |
| Issuing a card | POST `/api/v1/students/id-cards` with the student, dates, remarks and whether it's a renewal |
| Saving the dates | PUT `/api/v1/students/id-cards/{card}` with both dates |
| Verifying the QR code | GET `/api/v1/students/id-cards/qr/{student}` |
| The QR picture | `/api/v1/students/id-cards/{student}/qr-image` |
| Mock mode | Sample data, and nothing is sent |
