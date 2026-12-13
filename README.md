# Morning sheet

One page a four-site restaurant group reads before opening: did yesterday make money, what did the suppliers quietly change, and who works tomorrow. No model runs on a page view; every figure is arithmetic you can check.

[![Live demo](https://img.shields.io/badge/live-morning--sheet.tasti.io-0abab5)](https://morning-sheet.tasti.io)
[![CI](https://github.com/Tasti-io/demo-morning-sheet/actions/workflows/ci.yml/badge.svg)](https://github.com/Tasti-io/demo-morning-sheet/actions/workflows/ci.yml)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6)](tsconfig.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-121615)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/hero-dark.png">
  <img alt="The morning sheet for Harbour & Co: yesterday's net sales, labour and food cost drift across four sites" src="docs/media/hero-light.png">
</picture>

## Try it

Open **[morning-sheet.tasti.io](https://morning-sheet.tasti.io)**. Three tabs, each with its own address:

- **The sheet**: yesterday for four sites, each against its own normal, and sixteen weeks of supplier invoices priced per kilogram.
- **Tomorrow** ([#tomorrow](https://morning-sheet.tasti.io/#tomorrow)): a half-hour forecast per room, the usual rota moved toward it under British Columbia's rules, and an approve-or-keep on every change. `#tomorrow/YYYY-MM-DD` opens any of the next seven days.
- **How it works** ([#how](https://morning-sheet.tasti.io/#how)): both pipelines, the one rule, and what is real.

## What it proves

**The job.** A point of sale knows what you sold. It does not know what you paid, because that arrives as PDFs from distributors. So the question an owner has at 7 a.m., whether yesterday made money, is the one a POS dashboard never answers. By the third location nobody is filling that gap by hand any more, and a cheese price can creep for eight months before anyone notices.

**The numbers it surfaces.** Which sites traded outside their own normal for that weekday, and why (sales, labour share, void rate, an early last sale). Which supplier prices moved enough to be worth $150 a month, with the invoices that prove it and the menu item that did not move with them. And tomorrow: how many orders each room should expect per half hour, what the usual rota can carry, and the smallest set of named changes that closes the gap, costed to the cent.

**What it will not do.** Guess. An unknown product, an unreadable pack size or an invoice that does not add up is held back for a person. The planner never invents a person, never gives anyone two shifts, never proposes daily overtime, and never changes the rota without a manager's click. Approving sends nothing.

| Light                                             | Dark                                            | Phone                                                            |
| ------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------- |
| ![The sheet, light](docs/media/sheet-light.png)   | ![The sheet, dark](docs/media/sheet-dark.png)   | ![The sheet at 375 px](docs/media/mobile-sheet-light.png)        |
| ![Tomorrow, light](docs/media/tomorrow-light.png) | ![Tomorrow, dark](docs/media/tomorrow-dark.png) | ![Tomorrow at 375 px, dark](docs/media/mobile-tomorrow-dark.png) |

<details>
<summary>The "How it works" tab</summary>

![How it works: two numbered pipelines, the one rule, the BC rules](docs/media/how-it-works-light.png)

</details>

## Architecture

```mermaid
flowchart LR
  page["Page<br/>src/app (React)"] -- GET --> sheet["api/sheet.ts"]
  page -- GET --> costs["api/costs.ts"]
  page -- "GET ?date" --> tom["api/tomorrow.ts"]
  sheet --> sq{"DEMO_SOURCE<br/>= square?"}
  sq -- yes --> square["server/square.ts<br/>sandbox only, zod"]
  sq -- no --> pos["Sample POS day<br/>seeded by date"]
  square -. fails .-> pos
  square --> build["src/core/sheet.ts<br/>each site vs its own median"]
  pos --> build
  costs --> inv["Stored invoice lines<br/>16 weeks"]
  inv --> drift["src/core/invoices<br/>units, catalog, drift"]
  tom --> wx{"DEMO_LIVE_WEATHER"}
  wx -- on --> om["server/weather.ts<br/>Open-Meteo, 2.5 s"]
  wx -- off --> none["no weather"]
  om -. no answer .-> none
  om --> plan["src/core/forecast<br/>demand, plan, BC rules"]
  none --> plan
  build --> page
  drift --> page
  plan --> page
```

```mermaid
sequenceDiagram
  autonumber
  actor M as Manager
  participant P as Page (React)
  participant F as /api/tomorrow
  participant W as Open-Meteo
  participant C as Core (src/core)
  M->>P: Open #tomorrow
  P->>F: GET /api/tomorrow
  F->>F: Vancouver date, next 7 days only
  F->>W: Daily forecast for Vancouver
  W-->>F: Rain, temperature (or nothing in 2.5 s)
  F->>C: plan(date, weather)
  C-->>F: Forecast, changes, rota, costs (integer cents)
  F-->>P: 200 JSON, cached at the edge
  P->>P: zod check, then draw chart and timeline
  M->>P: Keep the usual shift, with a reason
  P->>P: Take that change back out of the totals
  M->>P: Approve all four rooms
  P-->>M: Approved. Nothing is sent.
```

The forecast-to-rota pipeline, and the rest, in [docs/architecture.md](docs/architecture.md).

## The one rule

**No model on a page view. The model transcribes invoices once, on arrival, and never calculates.**

The page is three plain functions over stored data, so a link like this one costs nothing to open however many people do, and a stranger cannot run up a bill by refreshing. Claude appears in exactly one place, `server/anthropic.ts`, used by `npm run parse` to read a real invoice into line items as printed. Everything after that, every price per kilogram, percentage, forecast and wage, is ordinary tested code. A test reads every file a request runs and fails if any of them imports the model call.

## Guards

1. **No model in the request path.** Enforced by a test over the import graph, not by convention.
2. **Sandbox only.** The Square base URL is pinned to `connect.squareupsandbox.com` in the function and the seeder. There is no production branch to switch to.
3. **Kill switches.** `DEMO_SOURCE=fixtures` (the default) never calls Square. `DEMO_LIVE_WEATHER=false` never calls Open-Meteo. Both say so on the page.
4. **Same-code fallback.** A Square or weather failure falls back to the sample or to no weather, through the same core, with a notice that names the reason and never echoes a provider's response.
5. **Edge cache.** Five minutes for the sheet and invoices, fifteen for tomorrow, so a busy link costs one function run per window.
6. **Nothing is stored.** No database. Approvals live in the browser tab; only a weekly override count is kept, in `localStorage`.

## Decisions

<details>
<summary><b>Each site against its own median, over a group average</b></summary>

We chose to compare a site with the median of its own last few same weekdays, over the group, because a ninety-seat flagship and a food-hall counter have nothing to say about each other, and a Sunday has nothing to say about a Tuesday. Voids are a rate, not a count, so three voids on a four-hundred-order day stay quiet.
</details>

<details>
<summary><b>A $150 a month floor, over reporting every move</b></summary>

We chose to report a cost move only when it is worth about $150 a month at the volume actually bought, over every statistically real change, because a 35% rise on an item you spend $15 a month on is true and useless, and a page that prints it stops being read by the second week.
</details>

<details>
<summary><b>Start from the manager's rota, over building one from nothing</b></summary>

We chose to propose at most four changes a room to the rota a manager would copy forward anyway, over an optimised rota from scratch, because only the differences then need reading, each with a named person and a reason. Productivity is learned from that same rota, so the planner never says "you need 3.4 servers".
</details>

<details>
<summary><b>BC's Employment Standards Act in the core, over a generic rule set</b></summary>

We chose to encode s.40 (daily overtime after 8 hours), s.32 (meal break after 5), s.34 (two-hour minimum), s.45 and s.46 (statutory holiday pay) and the manager exemption directly, over a configurable rules engine, because these are the rules a planner built for the United States gets wrong, and a demo for Vancouver operators should get them right. The holiday table covers 2026 and 2027.
</details>

<details>
<summary><b>Drizzle is not rain, over any precipitation</b></summary>

We chose 2 mm as the line for "a wet day", over any reading above zero, because a Vancouver drizzle does not empty a waterfront patio. A rain code with no amount counts only when rain is likely.
</details>

<details>
<summary><b>Approvals in the browser, over a fake backend</b></summary>

We chose to keep approvals and override reasons in the tab, over a database that pretends to send the rota, because the honest thing a demo can say is "here nothing is sent". In a live build the reason is stored with the change, so a pattern of overrides becomes a correction to the forecast.
</details>

<details>
<summary><b>A hand-rolled SVG chart and timeline, over a chart library</b></summary>

We chose about 150 lines of SVG and CSS for the forecast chart and the rota timeline, over a charting dependency, because the page needs exactly two shapes (bars with two step lines, and horizontal bars on a clock), drawn at the real pixel width so labels stay legible at 375 px.
</details>

<details>
<summary><b>Vite and Vercel Functions, over Next.js</b></summary>

We chose a static Vite build plus `api/*.ts` functions with Web `Request`/`Response`, over a framework, because the page needs no server rendering. `dev/vite-api.ts` serves the same handlers in-process during `npm run dev` and `vite preview`, so there is no `vercel dev` step.
</details>

## Run it locally

Node 22 or newer.

```bash
npm ci
npm run dev        # http://localhost:3010, the page and all three /api functions together
```

Without any variables it runs on the sample with live weather. To read a real invoice or seed a Square sandbox, copy `.env.example` to `.env.local`. On Vercel the same variables are project settings:

| Variable               | Meaning                                                                   |
| ---------------------- | ------------------------------------------------------------------------- |
| `DEMO_SOURCE`          | `fixtures` (default) or `square`. `?source=` overrides it per request.    |
| `SQUARE_SANDBOX_TOKEN` | Square sandbox access token, for `DEMO_SOURCE=square` and `npm run seed`. |
| `DEMO_LIVE_WEATHER`    | `false` turns the Open-Meteo call off. The tests and CI run with it off.  |
| `ANTHROPIC_API_KEY`    | Only for `npm run parse`. No request the page makes uses it.              |

```bash
npm run parse -- ~/Downloads/invoice.pdf   # read one real invoice: lines, price per kg, reconciliation
npm run seed:dry                           # what the Square seeder would create
npm run seed                               # four locations, a day of orders and shifts, in the sandbox
```

## Tests

```bash
npm run typecheck  # tsc, strict + noUncheckedIndexedAccess
npm run lint       # Biome
npm test           # Vitest: 235 tests, no network, no key
npm run e2e        # builds, then Playwright: 10 smoke tests x desktop 1440 px and phone 375 px
npm run media      # re-captures docs/media and public/og.png from the running app
```

What is covered:

- **Sheet** (`src/core/sheet.test.ts`, `money.test.ts`): every exception rule and its edges, the group totals, the needs-attention list, and the same sample on any day of a year.
- **Invoices** (`src/core/invoices/*.test.ts`): pack parsing in every shape the suppliers use, pounds against kilograms, catalog matching by code and by words, the three planted findings on every week of the year, the dollar floor, reconciliation (subtotal, total, one cent tolerance), and every held-back reason.
- **BC rules** (`src/core/bc.test.ts`): the 2026 and 2027 holidays, long weekends, Vancouver's midnight in summer and winter, meal breaks, the two-hour minimum, overtime, holiday pay and the manager exemption.
- **Planner** (`src/core/forecast/plan.test.ts`): 60 days of plans with no double shifts, no invented people, no new overtime, no shift under three hours, at most four changes a room, paid minutes and cents that add up exactly, a chart that matches the changes, rain and drizzle and warm days, Thanksgiving against an ordinary Tuesday.
- **Server** (`server/*.test.ts`): Square through a fake fetch (sandbox URL, token header, safe errors, labour failing alone), Open-Meteo replies and every failure, the transcription call's tool, recovery and refusal.
- **Endpoints** (`api/api.test.ts`): each handler with a fixed clock and fake services, the fallbacks and their notices, date validation, cache headers, 405s; plus the design rules over the source (no model import, no clock or network in the core, `.js` specifiers, no production Square URL, no logging) and the words (no em dashes, the invented group is named, indexable).
- **End to end** (`e2e/smoke.spec.ts`): against the built app, the sheet and invoices render, `#tomorrow` and `#tomorrow/DATE` open the right day and keep it in the address, keep-usual with a reason changes the totals and the weekly count, approve-all and un-approve, keyboard tabs, theme persistence, and nothing overflows at 375 px on any tab.

## Project layout

```
src/
  core/        pure domain: money, bc (calendar + ESA), sites, sheet, invoices/, forecast/, fixtures/ (+ tests)
  harbour/     Harbour & Co data, vendored from harbour-data (do not edit)
  ui/          tokens.css (vendored), fonts, Button, Card, Chip/Dot, Money, Tabs, Frame, Skeleton
  app/         the screens: SheetTab, TomorrowTab, ForecastChart, Rota, HowItWorks, api client
api/           sheet.ts, costs.ts, tomorrow.ts: Vercel functions (+ tests)
server/        square.ts, weather.ts, anthropic.ts (CLI only), http.ts
scripts/       parse-invoice.ts, seed-square.ts
dev/           vite-api.ts: serves api/*.ts in-process for dev and preview
e2e/           Playwright smoke test and media capture
docs/          architecture.md, media/
```

---

Part of the [Tasti.io demos](https://demo.tasti.io). The data is the fictional Harbour & Co from [harbour-data](https://github.com/Tasti-io/harbour-data); the product these demos come from is [Tasti Desk](https://desk.tasti.io). Harbour & Co is invented. The machinery is not.
