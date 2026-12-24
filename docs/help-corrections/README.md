# Page help corrections

The ISMIS docs are now shown inside the ERP, in the "How this page works" panel on each page. On 64 pages the text doesn't match what the user sees on screen. These files list what to change.

| Module | Pages to correct | File |
|---|---|---|
| Academic | 8 | [academic.md](academic.md) |
| Admission | 3 | [admission.md](admission.md) |
| Finance | 2 | [finance.md](finance.md) |
| Student | 11 | [student.md](student.md) |
| Assessment | 36 | [assessment.md](assessment.md) |
| Analytics | 4 | [analytics.md](analytics.md) |

Another 22 pages have no doc at all. They are listed in [missing-docs.md](missing-docs.md).

## How to use these files

- Each page is listed with its `url` from the docs content. Some Academic pages have a `/student/...` url because that is how the docs list them.
- "Section" is the feature title in the doc, or "Purpose" or "Constraints".
- **High** means the text would mislead someone using the page. **Medium** means a step, field or filter is wrong. **Low** means only a button name differs.
- Please make the changes in the ISMIS docs. The ERP copies its help text from there, so let the frontend team know when they are done and the panel will be updated.

## Needs an answer first

**Batch Management, deleting a batch that has students.** The doc says this is refused. The page shows a warning but still lets the user click Delete. The backend team needs to confirm which is right. Please leave that text as it is until then.

## What was checked

89 pages that have the help panel were checked: Academic, Admission, Finance, Student, Assessment and Analytics. Button names were compared on every page, and the main fields and steps on the pages that looked doubtful. Rules enforced only by the backend were not checked, so smaller differences may remain.

assessment.md also covers three Configuration pages: Exam Rules Master, Fee Clearance Master and Question FAQs. The other 39 Configuration pages have not been fully checked yet.
