# Ledger Adjustments: Unit Test Cases

**Page:** Finance → Payment Collection → Ledger Adjustments

**This page is still a demo.** It has no server behind it: the five students and two ledger rows are
built into the page, and saving an adjustment only shows a message. The tests check the screen as
it works today.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The page has no helper functions of its own.*

## 2. The forms and pop-ups (Components)

### Adjust Ledger Entry pop-up (`AdjustLedgerModal`)

| Test | What should happen |
|---|---|
| Open on a row | Fee Type "{fee type} — {semester}" and Original Amount "{currency} {amount}", read-only; Adjust To and Justification empty; Currency set to the row's |
| Save with nothing filled in | "New amount is required" and "Justification is required for the audit trail" |
| Fix a field | Its message goes away |
| Change the currency | USD or UGX can be picked |
| Save with both filled in | "Ledger adjusted. Audit trail updated." and the pop-up closes |
| Click Cancel or ✕ | The pop-up closes and nothing is saved |

## 3. The whole page (Page: `app/finance/ledger-adjustments/page.tsx`)

| Test | What should happen |
|---|---|
| Open the page | The first demo student is shown, with the historical records hidden |
| Hidden records | "Historical records hidden. Enable toggle above with authorised credentials to expand." |
| Tick "Expand Historical Semesters" | The two ledger rows show: semester, fee type, original amount and paid |
| Type part of a student number or name | Up to 8 matching students in the list |
| Pick one from the list | That student is shown, the records are hidden again, and "Student ledger loaded." |
| Click Load Ledger with nothing typed | "Enter a student number or name." |
| Click Load Ledger with no match | "Student not found." |
| Click Load Ledger with a match | The first matching student is loaded |
| Click Adjust on a row | The Adjust Ledger Entry pop-up opens for that row |
| No `edit` permission | No Adjust action |

## 4. Data loading (Custom hooks)

*None: the page has no server data.*

## 5. Server requests (API calls)

*None: the page has no server data.*
