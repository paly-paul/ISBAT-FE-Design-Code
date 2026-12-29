# Unit tests

Vitest + React Testing Library, running in jsdom. The test cases are described in plain words in
`docs/admission-unit-tests/` and `docs/finance-unit-tests/`; the files here are those cases as code.

## Running

```bash
npm test             # run everything once
npm run test:watch   # re-run on save
npx vitest run tests/admission/pages            # one folder
npx vitest run tests/admission/pages/VettingPage.test.tsx   # one file
```

No backend or browser is needed: every API call is mocked. `NEXT_PUBLIC_AUTH_MOCK` is forced to
`false` in tests (see `vitest.config.mts`) so the real request-building code runs against the mocks.

## Layout

```
tests/
  setup.ts            jest-dom matchers; stubs for what jsdom lacks (scrollIntoView, matchMedia,
                      ResizeObserver, IntersectionObserver, URL.createObjectURL); cleanup per test
  helpers/ui.tsx      renderUi (render + user-event + a fresh react-query client),
                      pickOption / pickOptionFor (choose from a SearchSelect),
                      fieldOf / shownIn (a form field by its label, and what its dropdown shows),
                      fakeMutation (a stand-in for a react-query mutation)
  admission/
    api/              part 5: request URLs, params, payloads and error handling (lib/api/admission);
                      mockMode.test.ts runs with NEXT_PUBLIC_AUTH_MOCK on
    utils/            part 1 rules that live in shared helpers (date limits, name and sponsor checks)
    hooks/            part 4: what each data hook loads, when it may run, what it refreshes
    components/       part 2: the pop-ups and form fields
    pages/            part 3: each page with its data hooks and pop-ups replaced by stand-ins
  finance/            same split (api, hooks, components, pages); the docs follow the menu
                      response (docs/finance-unit-tests/): Finance → General (Dashboard with its
                      student-list pop-up, Student Statement), Finance → Payment Collection
                      (Payment Console, Payment Refund, Discount Allocation, Refugee Status,
                      Advanced Payments), Analytics → Finance (Payment History so far), and
                      outside the Finance menus (NCHE & Guild, Ledger Adjustments)
  academic/core/      Academic → Academic Core: one file per page, run with its real hooks and requests
                      against a fake server (helpers.tsx); academicCoreData covers the rest of parts 4-5
  academic/course-unit-master/  Academic → Course Unit Master: one file per page, in the same way
                      (uses academic/core/helpers.tsx); requests are at the end of each file
  academic/programme-master/    Academic → Programme Master: one file per page, plus ProgrammeForm for the
                      three-step Add / Edit form
```

Part 1 (utility functions) has no folder of its own. Exported helpers, such as
`formatEnquiryPhone` and `isValidEnquiryEmail`, are tested next to the module that exports them.
Helpers kept inside a page file can't be imported, because Next.js allows a page to export only
its component. They are tested by rendering the page.

## What the tests can't reach

Every row of the 11 docs in `docs/admission-unit-tests/` has a test, except where the app behaves
differently from what the doc says. Those rows are listed here; the app code was not changed to suit them.

- **The form doesn't allow it.** These boxes stop at their limit, so the "too long" message can't
  appear:
  - phone, at 15 digits;
  - enquiry notes, at 100;
  - follow-up remarks, at 300;
  - the email box, at 50.

  The phone country code (On-Desk and sponsor) jumps back to Uganda when cleared.

  Filing's form also blocks three rows:
  - "Select an application above first": Save only appears after an applicant is picked.
  - "Name has numbers": typing strips digits, so it only applies to prefilled names.
  - A duration outside 1–10: the box blocks it, so only the server can give that message.

  The tests check the limit or the reset instead.
- **The page differs from the doc.**
  - Enquiry List searches on every keystroke from the 2nd character, with no typing pause.
  - A verified email is locked rather than editable.
  - Enquiry List hides the pager when there are 0 enquiries.
  - Filing has no per-row qualification Save. Save All offers "Next: Documents" instead of moving on
    by itself.
  - Uploading a photo and submitting an application don't refresh any list.
- **Finance: Payment Console and Payment History.**
  - Payment Console's tuition currency always defaults to UGX, so "Please select the currency
    received." only appears when no currencies load at all. The test covers that case.
  - The duplicate-ledger message can't be reached: the ledger picker hides ledgers already used in
    other rows. The test checks that the ledger isn't offered.
  - The cancel-payment permission check is commented out in the app, so cancelling isn't tested as
    permission-gated.
- **Finance: Payment Collection, NCHE & Guild and Ledger Adjustments.**
  - NCHE & Guild: the "required" and "must not exceed 20 characters" reference messages are switched
    off in the app for now (`REFERENCE_REQUIRED` is false). The tests check that a blank or long
    reference is accepted, and that the box stops at 20.
  - Discount Allocation: the Assign button is hidden without the `add` permission and for an applicant
    who isn't a student yet, so "You do not have permission to assign discounts." and "This applicant
    hasn't been registered…" can't appear. Any status other than Active is treated as no discount, so
    the "Cancelled" and "Status {n}" badges never show.
  - Ledger Adjustments is a demo with no server: only the screen is tested. It also isn't in the
    menu response, so users can't open it.
- **Finance: General (Dashboard and Student Statement).**
  - Dashboard: the page's number and date helpers (`fmtShort`, `scaleWords`, `buildTrend` and so on)
    aren't exported, so they're checked through what the page shows.
  - Dashboard: a breakdown list folds only when it has 2 or more rows past its limit. With 9 rows
    against a limit of 8, all 9 show. The test uses 10 rows.
  - Dashboard: jsdom has no layout, so the page test gives the trend chart a fixed width to draw in.
  - Student Statement: the "Total Future Due" footer adds every currency into one figure with no
    currency (UGX 50,000 + USD 900 shows as 50,900.00). The test records this as current behaviour.
  - Student Statement: the receipt pop-up is shared with Payment History and has no tests of its own
    yet. Here it's a stand-in, and the test only checks what it's given.
- **jsdom can't do it.** Resizing a large photo (`compressPhotoFile`) needs a real canvas. Only the
  under-300 KB pass-through is tested.

## Conventions

- Mock at the module boundary: `vi.mock('@/hooks/...')` in page and component tests, and
  `vi.mock('@/lib/api/...')` in hook tests.
- A pop-up that has its own tests is replaced by a small stand-in in page tests. The stand-in shows
  the props the page passes in.
- Find elements the way a user would: by role, label, placeholder or visible text, not by CSS class.
  The only exception is the icon-only Actions trigger (`.act-trigger`), which has no label.
