# Finance Module: Unit Test Cases

One file per page. The pages are grouped the same way as the menu response (`menu-response.txt`):
the Finance module's own sections first, then the Finance sections that sit under the Analytics and
Configuration modules. Two finance pages sit outside the Finance menus, so they are kept in a
separate group at the end.

Each file follows the same five parts: small calculations (utility functions), forms and pop-ups
(components), the whole page, data loading (custom hooks) and server requests (API calls).

These docs were written from the app's current code, so they describe what the page does today.
When reviewing, mark any row where the page should behave differently. Those rows are the bugs.

App changes made after the tests were written are listed, with dates, in
[Pending Test Updates](PENDING_TEST_UPDATES.md). Those tests and docs still need updating.

## 1. Finance → General

- [Dashboard](1-general/FINANCE_DASHBOARD_UNIT_TESTS.md)
- [Student Statement](1-general/STUDENT_STATEMENT_UNIT_TESTS.md)

## 2. Finance → Payment Collection

- [Payment Console](2-payment-collection/PAYMENT_CONSOLE_UNIT_TESTS.md)
- [Payment Refund](2-payment-collection/PAYMENT_REFUND_UNIT_TESTS.md)
- [Discount Allocation](2-payment-collection/DISCOUNT_ALLOCATION_UNIT_TESTS.md)
- [Refugee Status](2-payment-collection/REFUGEE_STATUS_UNIT_TESTS.md)
- [Advanced Payments](2-payment-collection/ADVANCED_PAYMENTS_UNIT_TESTS.md)

## 3. Analytics → Finance

- [Payment History](3-analytics-finance/PAYMENT_HISTORY_UNIT_TESTS.md)
- [Discount Report](3-analytics-finance/DISCOUNT_REPORT_UNIT_TESTS.md)
- [Transaction Report](3-analytics-finance/TRANSACTION_REPORT_UNIT_TESTS.md)
- [Outstanding Report](3-analytics-finance/OUTSTANDING_REPORT_UNIT_TESTS.md)
- [Shared Report Parts](3-analytics-finance/SHARED_REPORT_PARTS_UNIT_TESTS.md) (export button, summary, downloads, filter lists)

## 4. Configuration → Finance

Not written yet. The pages are Exchange Rates, Cooperates, Discounts, Ledgers, Other Ledgers,
Currency Master, Receipt Books, General Settings, Banks, Bank Branches, Proc Banks and
Proc GL Accounts.

## 5. Outside the Finance menus

- [NCHE & Guild Payment](5-outside-finance-menu/NCHE_GUILD_PAYMENT_UNIT_TESTS.md): the menu places it
  under Student → Operations. Its code lives in the finance module, so its doc stays here.
- [Ledger Adjustments](5-outside-finance-menu/LEDGER_ADJUSTMENTS_UNIT_TESTS.md): not in the menu
  response at all, so users can't open it (a page missing from the menu shows Access Denied). It is
  also a demo page with no server behind it.
