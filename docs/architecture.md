# Architecture

The morning sheet is a static React page and three Vercel functions. The page draws; the
functions gather; a pure core does every piece of arithmetic in between. No model runs on a
page view.

## The dependency rule

```
src/app  ──┐
           ├──> src/core     (pure: no I/O, no clock, no network, no env, no randomness)
api/     ──┤         └──> src/harbour  (vendored Harbour & Co data, do not edit)
           └──> server/      (Square sandbox, Open-Meteo, the CLI's model call, HTTP helpers)
```

- `src/core` imports nothing but its own files and `src/harbour`. A test reads every file in
  it and fails on `Date.now`, `new Date()`, `fetch(`, `process.env` or `Math.random`.
  "Today" always arrives as an argument (`vancouverToday(now())` in the function).
- `server/` holds what touches the outside: `square.ts` (sandbox only, the base URL is
  pinned), `weather.ts` (Open-Meteo, 2.5 s timeout, `null` on any failure), `anthropic.ts`
  (the invoice transcription, used only by `scripts/parse-invoice.ts`, never by a request),
  `http.ts` (JSON and cache headers). Every outside call takes an injected `fetchImpl`.
- `api/*.ts` are `createHandler(deps)` plus `GET`. The deps are the env, the clock and the
  outside calls, so the tests run each handler with a fixed clock and fake services.
- `src/app` validates every response with zod (`src/app/api.ts`) before drawing it. The only
  arithmetic in the page is taking a manager's kept-back changes out of a room's totals,
  which is a subtraction of numbers the server already computed per change.

## The three requests

### `GET /api/sheet`

1. Source: `?source=square|fixtures`, else `DEMO_SOURCE`, else the sample.
2. Square: `loadSquare()` lists active locations, searches yesterday's orders (Vancouver
   day) and labour shifts per location, and checks each reply with zod. Any failure becomes
   the sample plus a notice naming the reason in words, never the provider's body.
3. Sample: `loadPos(today)` is seeded by the date, so a day reads the same all day.
4. `buildSheet()` compares each site with its own median for that weekday and returns
   the exceptions per site. Cached at the edge for five minutes.

### `GET /api/costs`

1. `loadInvoices(asOf)` is sixteen weeks of stored invoice lines, as the transcription
   step would have left them.
2. `findMoves()` normalises every pack to a price per kilogram, litre or each, holds back
   what it cannot price or reconcile, and reports a creep, a relief or a supplier spread
   only when it is worth at least $150 a month. Cached at the edge for five minutes.

### `GET /api/tomorrow?date=YYYY-MM-DD`

1. The date must be one of the next seven days in Vancouver; anything else is tomorrow.
2. Weather from Open-Meteo, unless `DEMO_LIVE_WEATHER=false`. No answer means no weather
   adjustment, and a notice that says so.
3. `forecast()` per room: the median of the last four ordinary same weekdays per half
   hour, times labelled calendar and weather effects.
4. `plan()` per room: start from the usual rota for that weekday, find the half hours where
   the lead role is short or idle, and propose at most four changes (add, start later,
   finish earlier, stand down), each with a named person who is free that day, under
   British Columbia's Employment Standards Act. Then cost both rotas to the cent.
5. Cached at the edge for 15 minutes; the browser always revalidates.

```mermaid
flowchart LR
  hist["Same weekday,<br/>last 4 ordinary weeks"] --> base["baseline()<br/>median per half hour"]
  cal["BC calendar<br/>holidays, long weekends"] --> adj["adjustments()"]
  wx["Open-Meteo<br/>or off"] --> adj
  base --> fc["forecast()<br/>orders per half hour"]
  adj --> fc
  rota["Usual rota<br/>for the weekday"] --> cap["What the lead role<br/>can carry"]
  fc --> gap{"Short or idle<br/>past the threshold?"}
  cap --> gap
  gap -- yes --> ch["Smallest change<br/>named person, reason"]
  ch --> esa{"ESA s.40, s.32,<br/>s.34, s.45/46<br/>one shift each"}
  esa -- passes --> plan["Proposed rota<br/>+ cost to the cent"]
  esa -- fails --> skip["Not proposed"]
  gap -- no --> plan
  plan --> mgr["Manager:<br/>approve or keep usual"]
```

## Approvals

Approving, keeping the usual shift and the reason for it are state in the browser tab.
Nothing is sent. The one thing kept between visits is the number of overrides this week,
in `localStorage` under `tasti-overrides-YYYY-Www`, read and written through a wrapper that
treats blocked storage as zero.

## Local development

`dev/vite-api.ts` is a small Vite plugin that serves `api/*.ts` in-process, for both
`vite` (dev) and `vite preview` (the built app the end-to-end test runs against). It turns
the Node request into a Web `Request`, calls the module's exported `GET`, and streams the
Web `Response` back, which is the same contract Vercel uses.

## Import specifiers

Code that runs inside a Vercel function (`api/`, `server/`, `src/core/`, `src/harbour/`)
imports with a `.js` extension, which TypeScript maps to `.ts` and which still resolves
after Vercel compiles each file to ESM on its own. A test enforces it. Browser-only code
(`src/app/`, `src/ui/`) is bundled by Vite and imports without extensions.

## Harbour & Co data

`src/harbour/` and `src/ui/tokens.css` are copied from
[Tasti-io/harbour-data](https://github.com/Tasti-io/harbour-data) by its `sync.mjs` and
are not edited here. CI checks out harbour-data and runs `sync.mjs . --check`, so a local
edit or a stale copy fails the build.
