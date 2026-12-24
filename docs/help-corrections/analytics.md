# Analytics: help corrections

4 pages. See [README.md](README.md) for how to read the tables.

## Transaction Report (Medium)

`/finance/reports/transaction`

| Section | The doc says | Change to |
|---|---|---|
| Filters | "Open Show filters if they are hidden" | Click **Filters** to open them |
| Filters | Choose any of: "…Ledgers, Pay mode, Source and Currency" | The filter is called **Payment types**, not Pay mode. Source and Currency are not in the filter panel. They are filtered from their column headers in the results table |
| Filters | Does not mention **Show cancelled** | Add: **Show cancelled** is ticked by default. Untick it to leave cancelled payments out |
| Results | Does not mention cancelled payments | Add: with **Show cancelled** ticked, cancelled payments are listed in their own **Cancelled transactions** table, with who cancelled them, when and why. They are not counted in any total |
| Export to Excel | A Detailed file has Report Info, Summary and Transaction Details sheets | Add: with **Show cancelled** ticked, the file also has a Cancelled Transactions sheet |

## Application Status Report (Medium)

`/admission/reports/application-status`

| Section | The doc says | Change to |
|---|---|---|
| Run the report | "If needed, choose Payment from, Payment to, Stage, Campus or Programme" | Add **App Ref No** and **Student name** |
| Stages and applicant list | The number of applicants at each stage is shown above the list | Add: click a stage to show only its applicants |

## Exam Schedule Report (Low)

`/assessment/reports/exam-schedule`

| Section | The doc says | Change to |
|---|---|---|
| Preview | "Show filters opens them again" | **Filters** opens them again |

## IA Evaluation Report (Low)

`/assessment/reports/ia-evaluation`

| Section | The doc says | Change to |
|---|---|---|
| Preview | "Click Show filters to change the filters" | Click **Filters** |
| Choose the filters | "Choose one or more Sponsors and Course units" | The filter is called **Unit** |
