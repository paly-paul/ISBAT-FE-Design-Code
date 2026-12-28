# Pending Test Updates

App changes made after the unit tests were written. Until the tests and test docs listed for a
change are updated, those tests fail or describe old behaviour.

How to use this list:

1. Add an entry, with its date, whenever app code changes in a way that affects existing tests.
2. To clear an entry, update its tests and the matching doc in this folder, then run
   `npx vitest run`, `npx tsc --noEmit -p .` and `npx eslint tests`.
3. Remove the entry once everything passes.

## 2026-12-09: Programme shown as code — name (Admission and Student tables)

Source: backend doc update for `COURSE_PROGRAMME_CODE_NAME_REQUIREMENTS.md`.

- **What changed:**
  - 16 tables now show the programme as "code — name", using the new `codeName` helper in
    `src/lib/codeName.ts`.
  - The tables are on these pages: All Applicants, the Admission Dashboard queues, Vetting (all
    three tabs), Registration, Paid Students, the Application Status and Enquiry reports, Student
    Master, Intake Transfer, the Learning Mode report and approvals, Refugee Approval, Passout
    Confirmation, the Batch Lifecycle report, and the Communications student picker.
  - Each list type gains an optional `programCode`. The bulk-email rows also gain `programName`.
  - The doc's 5 frontend-only items now use the same one-line format: Batch Management, Exam
    Grievances (list and detail), the moderation "Skipped" pop-up, the Timetable eligible batches
    and the Resit IA Results unit column. They previously showed both halves on two lines or as
    "Name (CODE)".
- **Done 2026-12-28:** `codeName` itself, and the All Applicants, Application Payment Status,
  Registrar's Desk, Vetting and Admission Dashboard tables, and the bulk email student search.
- **Tests to add:** the tables in the other modules.

## 2026-12-09: Payment Console, Currency Received default

Source: backend handover.

- **What changed:**
  - The dropdown no longer defaults to UGX. When a student loads, `current-semester-payable` is
    called without `currencyGuid`.
  - `feeStructureCurrencyGuid` is preselected if it matches an option, then the endpoint is called
    again with that currency.
  - The cashier's own pick is never overwritten. The default comes back after a reset: a new
    student, New Payment, or a saved payment.
  - The dropdown stays unselected if the three fields are null, or if the call returns 404.
- **Files:**
  - `src/lib/api/finance/paymentConsole.ts` (3 new response fields)
  - `src/app/finance/payment-console/page.tsx`
- **Tests to fix:** 22 failing tests in `tests/finance/pages/PaymentConsolePage.test.tsx`. They
  relied on UGX being picked by default, so their mocks need `feeStructureCurrencyGuid`, or the
  tests need to pick a currency first.
- **Tests to add:**
  - The default is picked from `feeStructureCurrencyGuid`.
  - The second call is sent with `currencyGuid`.
  - Null fields leave the dropdown unselected.
  - A 404 leaves the dropdown unselected.
  - The cashier's pick is not overwritten.
- **Docs to fix:**
  - [Payment Console](2-payment-collection/PAYMENT_CONSOLE_UNIT_TESTS.md) (done 2026-12-10)
  - The `tests/README.md` note "tuition currency always defaults to UGX"
- **Backend status:** pushed but not merged as of 2026-12-09.

## 2026-12-09: Discount Allocation, corporate sponsor sent as `cooperateGuid` (breaking)

Source: backend handover.

- **What changed:**
  - Assign and update send `cooperateGuid` instead of `cop`.
  - The response has `cooperateGuid`, `cooperateCode` and `cooperateName`. `cop` is removed.
  - The Corporate field is now required, marked with *. Leaving it empty shows "This discount
    requires a corporate sponsor." under the field.
  - Server 400 messages that mention "corporate sponsor" also show under the field.
  - The summary shows the sponsor as code — name.
- **Files:**
  - `src/lib/api/student/studentDiscount.ts`
  - `src/app/finance/discount-allocation/page.tsx`
- **Tests to fix:** 4 failing tests in `tests/finance/pages/DiscountAllocationPage.test.tsx`. They
  still use `cop`.
- **Docs to fix:** [Discount Allocation](2-payment-collection/DISCOUNT_ALLOCATION_UNIT_TESTS.md) (done 2026-12-10)
- **Release:** must ship together with the Academic service deployment. The backend team will
  confirm when.

## 2026-12-09: Discounts master, edit lock on used discounts

Source: backend handover.

- **What changed:** no app code. The Discounts form already shows the server's `errors[0]` text in
  its failure pop-up, and closing the pop-up returns to the form.
- **Tests to add (optional):** the two new 400 messages are shown.

## 2026-12-09: Payment Console, "Due after discount" chip

Source: user request.

- **What changed:**
  - "Due after discount" is now a chip button like "Full semester balance". Clicking it fills
    Amount Received with the after-discount figure.
  - It shows as selected while the amount matches it.
  - It is disabled while an exchange rate is missing.
  - Checked in the browser on 2026-12-09.
- **Files:** `src/app/finance/payment-console/page.tsx`
- **Tests to add:**
  - Clicking the chip fills the amount.
  - The chip shows as selected while the amount matches.
  - The chip is disabled while a rate is missing.
- **Docs to fix:** [Payment Console](2-payment-collection/PAYMENT_CONSOLE_UNIT_TESTS.md) (done 2026-12-10)

## 2026-12-10: Payment Console totals, programme names and times

Source: backend handovers and user requests.

- **What changed:**
  - Payment Console totals use the server's after-discount figures (`currentSemesterNetPayable`,
    `semesterNetPayable`).
  - Only one shortcut button shows: "Due after discount" when there is a discount, otherwise "Full
    semester balance". This replaces the 2026-12-09 entry's behaviour of showing both.
  - Finance tables show the programme as "code — name".
  - Dates with a time show hours and minutes, without seconds.
- **Docs:** updated 2026-12-10.
- **Tests:** not updated yet.

## 2026-12-22: Finance bug fixes (review of the 7 Finance menu pages)

Source: Finance bug review, 2026-12-22.

- **What changed:**
  - Payment Console: the Cancel buttons follow `useCancelPermissions` again (tuition and other
    payments: Payment Console `cancel`; advance adjustments: Advanced Payments `cancel`).
  - Refugee Status: Remove Status opens a confirm popup first; the popup closes when the removal
    fails so the failure popup shows. A non-404 error loading the refugee detail shows an error with
    Retry instead of the Grant form.
  - Advanced Payments: a failed deposit list shows `TableErrorState` ("Couldn't load deposits", Retry)
    and hides the rows.
  - Student Statement: a failed student search says "Couldn't search students…" instead of
    "No students found matching your search".
- **Files:** `src/app/finance/payment-console/page.tsx`, `src/app/finance/refugee-status/page.tsx`,
  `src/app/finance/advanced-payments/page.tsx`, `src/app/finance/student-statements/page.tsx`
- **Tests to fix:**
  - `tests/finance/pages/PaymentConsolePage.test.tsx`: the `@/hooks/finance/usePaymentCancel` mock has
    no `useCancelPermissions`, so almost every test in the file fails. Add it to the mock.
  - `tests/finance/pages/RefugeeStatusPage.test.tsx`: "removes straight away and goes to Fee Structure
    Transfer", "remove fails" and "while removing" expect Remove to act without a confirm.
- **Tests to add:** Cancel hidden without the permission (console); the remove confirm and its Cancel;
  the refugee load error; the deposit list error; the statement search error.

## 2026-12-24: Clear icon (✕) on every table search box

Source: user request, 2026-12-24.

- **What changed:**
  - `TableSearch` shows its ✕ on every page once the box has text. It empties the box through
    `onChange`, unless the page passes `onClear`.
  - Resit Apply and Project Proposals pass `onClear`, so the ✕ also clears the applied search.
  - Moderation's separate ✕ button beside the box is removed.
- **Files:** `src/components/TableSearch.tsx`, and the `page.tsx` of `generate-result`,
  `resit-apply`, `project-proposals` and `moderation` in `src/app/assessment/`
- **Tests to fix:** it looks for a button named `/Clear/`, which now also matches the ✕
  ("Clear search text"). Use `/^Clear$/` for the lookup's own button.
  - `tests/finance/components/collectionModals.test.tsx`: "Clear empties the box and clears the student"
- **Tests to add:** the ✕ is hidden while the box is empty or disabled; it calls `onClear` when
  passed, otherwise `onChange('')`.
