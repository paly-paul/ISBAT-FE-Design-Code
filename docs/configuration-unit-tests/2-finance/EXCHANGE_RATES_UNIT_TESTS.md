# Exchange Rates: Unit Test Cases

**Page:** Configuration → Finance → Exchange Rates

Staff enter each currency's rate for the day, compared with the day before. A payment in a foreign
currency can't be taken until its rate is set. A history table below lists every saved rate.

The tests are grouped into five parts, from the smallest piece of code to the whole page.

---

## 1. Small calculations (Utility functions)

*The little helper functions the page uses to work out and show values.*

### On the page

| Test | What should happen |
|---|---|
| Match currency ids (`guidKey`) | Capitals and surrounding spaces make no difference |
| Today's date (`todayYmd`) | The computer's own date, as 2026-12-10 |
| Add or take away days (`addDays`) | Moves across months and years (e.g. the day before 2026-01-01 is **2025-12-31**) |
| Show a date (`toDisplayDate`) | 2026-12-10 becomes **10/12/2026**; an incomplete date is left as it is |
| Show a rate (`fmtRate`) | 2 decimals (e.g. **4,277.71**); a rate under 1 keeps up to 6 |

### Change since yesterday (`Delta`)

| Test | What should happen |
|---|---|
| No rate yesterday | "No rate yesterday" |
| No rate typed yet | "—" |
| Changed by less than 0.01% | "No change" |
| Gone up or down | Up or down arrow with the difference and the percentage |

### Market rates (`lib/api/finance/marketRates.ts`)

| Test | What should happen |
|---|---|
| Rate for a currency (`marketRateFor`) | How much of the base currency 1 unit is worth |
| Either currency isn't in the feed | No rate |
| Currency codes in small letters | Still found |

## 2. The forms and pop-ups (Components)

### Rate board (one row per currency)

| Test | What should happen |
|---|---|
| The base currency | Not listed: it has no rate |
| No rate saved | "Not set", and the button reads "Save" |
| Rate saved and can be edited | "Saved", and the button reads "Update" |
| Rate typed but not saved | "Unsaved" |
| Rate can no longer be edited | "Locked", read-only, "This rate can't be edited any more — delete it in Rate history to re-enter." |
| Nothing changed, or the rate is blank, 0 or negative | The row's button can't be clicked |
| Press Enter on a changed rate | It saves |
| Yesterday column | The day before's rate and the change; "—" when there wasn't one |

### Market rates strip

| Test | What should happen |
|---|---|
| The date is today | The strip shows |
| A past date, no base currency or no other currency | The strip is hidden |
| Fetch market rates | Fills each rate (2 decimals) without saving; "Market Rates Filled!" pop-up naming the currencies |
| Some currencies aren't in the feed | "No market rate for {codes}." |
| None are in the feed | "No Market Rates Found" pop-up |
| The fetch fails | "Couldn't Fetch Market Rates" pop-up with the reason |
| A market rate was changed by hand | "Market {rate} · use" puts it back |
| User can't add or edit | The button can't be clicked |

### Rate history

| Test | What should happen |
|---|---|
| Columns | Date, Currency, Rate, and a delete button |
| Today's rates | A "Today" tag |
| Filter by currency, From or To | The list reloads from page 1 |
| No matches | "No rates match these filters." and a Clear filters button |
| Nothing saved yet | "No rates saved yet." |
| More than 10 rates | Prev and Next, 10 per page |
| Click delete | The browser asks "Delete the exchange rate {code} · {date}? …" |
| Cancel that | Nothing is deleted |
| Delete succeeds | "Exchange rate deleted." |
| Delete fails | The server's message, or "Failed to delete exchange rate." |
| No `delete` permission | No delete button |

## 3. The whole page (Page: `app/finance/exchange-rates/page.tsx`)

*The page with its data loading replaced by stand-ins. Checks what the user sees and what happens
when they pick a date, save rates or fetch market rates.*

### Opening the page

| Test | What should happen |
|---|---|
| Open the page | Title "Exchange Rate Management", today's date, the rate board and the history |
| Only the base currency is set up | "No currencies besides the base are set up. Add one in Currency Master to set its rate here." |
| Currencies fail to load | The server's message, or "Failed to load currencies." |
| Rates fail to load | The server's message, or "Failed to load rates for this date." |
| Pick a past date | That day's rates load, with a "Back to today" button |
| Pick a future date | The date picker refuses it |

### Saving one rate

| Test | What should happen |
|---|---|
| Save a new rate | Adds it for the chosen date; "Rate Saved!" pop-up, "{code} rate saved for {date}." |
| Update a saved rate | Changes the existing one |
| It fails | "Couldn't Save Rate" with the server's message |
| New rate without `add` permission | The button can't be clicked |
| Saved rate with neither `add` nor `edit` | The button can't be clicked |

### Saving all rates

| Test | What should happen |
|---|---|
| Nothing changed | "Save Rates", can't be clicked |
| Some changed | "Save {n} rates" ("Save 1 rate" for one) |
| Click it | Only changed rates are sent, one after another |
| All saved | "Rates Saved!", "Saved rates for {n} currencies." |
| Some failed | "Some Rates Weren't Saved" with how many saved and why the rest failed |
| All failed | "Couldn't Save Rates" with the reasons |
| While saving | "Saving…", can't be clicked |
| Neither `add` nor `edit` permission | Can't be clicked |

## 4. Data loading (Custom hooks: `hooks/finance/useExchangeRates.ts`)

*What each data hook loads, when it is allowed to run, and what it refreshes afterwards.*

| Test | What should happen |
|---|---|
| One day's rates (`useExchangeRatesByDate`) | Runs only when there is a date; checks again when the user comes back to the tab, unless it last failed |
| Several days' rates (`useExchangeRatesByDates`) | Each date is asked for once; blanks and repeats are left out |
| Rate history (`useExchangeRateHistory`) | The old page stays on screen while the next one loads |
| Is there a rate (`useExchangeRateExists`) | Runs only with a currency and a date |
| Add, edit or delete | Each refreshes every exchange rate list |
| A save or delete fails | Nothing is refreshed |

## 5. Server requests (API calls: `lib/api/finance/exchangeRate.ts` and `marketRates.ts`)

*The exact requests sent to the server.*

| Test | What should happen |
|---|---|
| One day's rates (`getExchangeRatesByDate`) | GET `/api/v1/finance/exchange-rates?date={date}` |
| That day has no rates (404) | An empty list, not an error |
| Any other error | Passed back to the page |
| History (`getExchangeRateHistory`) | GET `/api/v1/finance/exchange-rates/history` with page and pageSize, plus currency and dates when picked |
| Is there a rate (`getExchangeRateExists`) | GET `/api/v1/finance/exchange-rates/exists` with currency and date |
| One rate (`getExchangeRateByGuid`) | GET `/api/v1/finance/exchange-rates/{guid}` |
| Add (`createExchangeRate`) | POST `/api/v1/finance/exchange-rates` with currency, rate and date |
| Edit (`updateExchangeRate`) | PUT `/api/v1/finance/exchange-rates/{guid}` with rate and date |
| Delete (`deleteExchangeRate`) | DELETE `/api/v1/finance/exchange-rates/{guid}` |
| Market rates (`getMarketRates`) | GET the public daily currency feed (not our server) |
| The feed is down | "Market rates unavailable (HTTP {code})." |
| The feed sends something unexpected | "Market rates came back in an unexpected format." |

---

## Please check

*What the page does today that looks wrong. The tests will record it as it is unless you say otherwise.*

- Saving one rate reloads the board, which wipes any other rates typed but not yet saved.
- If the history can't be loaded, it says "No rates saved yet."
- Save Rates checks for `add` or `edit`, so a user with only `edit` can send a new rate. The row's own
  Save button correctly needs `add`.
- A rate the server sends without `canEdit` is treated as locked.
- A market rate below 0.005 is filled in as 0.00, which can't be saved.
