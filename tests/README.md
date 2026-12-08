# Unit tests

Vitest + React Testing Library, running in jsdom. The test cases are described in plain words in
`docs/admission-unit-tests/`; the files here are those cases as code.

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
```

Part 1 (utility functions) has no folder of its own. Exported helpers, such as
`formatEnquiryPhone` and `isValidEnquiryEmail`, are tested next to the module that exports them.
Helpers kept inside a page file can't be imported, because Next.js allows a page to export only
its component. They are tested by rendering the page.

## What the tests can't reach

Every row of the 10 docs in `docs/admission-unit-tests/` has a test, except where the app behaves
differently from what the doc says. Those rows are listed here; the app code was not changed to suit them.

- **The form doesn't allow it.** These boxes stop at their limit, so the "too long" message can't
  appear:
  - phone, at 15 digits;
  - enquiry notes, at 100;
  - follow-up remarks, at 300;
  - the email box, at 50.

  These pickers jump back to Uganda when cleared:
  - the phone country code (On-Desk and sponsor);
  - Payment's Country.

  Filing's form also blocks three rows:
  - "Select an application above first": Save only appears after an applicant is picked.
  - "Name has numbers": typing strips digits, so it only applies to prefilled names.
  - A duration outside 1–10: the box blocks it, so only the server can give that message.

  The tests check the limit or the reset instead.
- **The page differs from the doc.**
  - Enquiry List searches on every keystroke from the 2nd character, with no typing pause.
  - A verified email is locked rather than editable.
  - Enquiry List hides the pager when there are 0 enquiries.
  - Payment's Cancel asks for confirmation even on an untouched form.
  - Filing has no per-row qualification Save. Save All offers "Next: Documents" instead of moving on
    by itself.
  - Uploading a photo and submitting an application don't refresh any list.
- **jsdom can't do it.** Resizing a large photo (`compressPhotoFile`) needs a real canvas. Only the
  under-300 KB pass-through is tested.

## Conventions

- Mock at the module boundary: `vi.mock('@/hooks/...')` in page and component tests, and
  `vi.mock('@/lib/api/...')` in hook tests.
- A pop-up that has its own tests is replaced by a small stand-in in page tests. The stand-in shows
  the props the page passes in.
- Find elements the way a user would: by role, label, placeholder or visible text, not by CSS class.
  The only exception is the icon-only Actions trigger (`.act-trigger`), which has no label.
