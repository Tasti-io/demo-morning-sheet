/**
 * "How it works": the two pipelines as numbered diagrams, the one rule, the BC rules the
 * planner will not break, and the plain-words account of what is real on this page.
 */
import type { ReactNode } from "react";
import { Card } from "../ui/Card";
import { Dot } from "../ui/Chip";
import { delay, vars } from "../ui/motion";

const SOURCE = "https://github.com/Tasti-io/demo-morning-sheet/blob/main/";

type Step = { title: string; who: "model" | "code"; text: string; file: string };

const LOOK_BACK: Step[] = [
  {
    title: "Yesterday",
    who: "code",
    text: "Sales, orders, voids and labour per site, from Square's sandbox or the sample.",
    file: "server/square.ts",
  },
  {
    title: "Its own normal",
    who: "code",
    text: "Each site against its own median for that weekday, never against the group.",
    file: "src/core/sheet.ts",
  },
  {
    title: "Transcribe",
    who: "model",
    text: "Once per invoice, on arrival: the page as printed. Never on a page view.",
    file: "server/anthropic.ts",
  },
  {
    title: "Per kilogram",
    who: "code",
    text: "5 x 2.5 KG and CASE 25 LB become one price per kilogram, litre or each.",
    file: "src/core/invoices/units.ts",
  },
  {
    title: "Drift",
    who: "code",
    text: "Last four weeks against six to sixteen weeks ago, weighted by what was delivered.",
    file: "src/core/invoices/drift.ts",
  },
];

const LOOK_AHEAD: Step[] = [
  {
    title: "Baseline",
    who: "code",
    text: "Per half hour, the median of the last four ordinary same weekdays. Holidays left out.",
    file: "src/core/forecast/demand.ts",
  },
  {
    title: "Calendar and weather",
    who: "code",
    text: "BC long weekends and holidays, and Open-Meteo for Vancouver. Effects labelled as assumed.",
    file: "src/core/forecast/weather.ts",
  },
  {
    title: "Against the rota",
    who: "code",
    text: "What the usual rota's lead role can carry, learned from that same rota.",
    file: "src/core/forecast/plan.ts",
  },
  {
    title: "Smallest change",
    who: "code",
    text: "At most four moves a room, each with a named person and a reason in words.",
    file: "src/core/forecast/plan.ts",
  },
  {
    title: "BC rules",
    who: "code",
    text: "Overtime, meal breaks, minimum call-in, holiday pay. One shift per person, nobody invented.",
    file: "src/core/bc.ts",
  },
];

const RULES = [
  [
    "No shift past 8 paid hours",
    "(s.40), because the time over costs 1.5 times. Where the usual rota already does that, it says so with the cost, and leaves the fix to the manager.",
  ],
  ["A meal break after 5 hours", "(s.32), treated as unpaid on the assumption the person is free to leave."],
  ["At least 2 paid hours", "for anyone called in (s.34); in practice it never adds a shift shorter than three."],
  [
    "On a statutory holiday",
    "1.5 times plus an average day's pay (s.46), so it wants a much bigger rush before adding anyone. Staff who are off are still owed a day (s.45), shown apart.",
  ],
  ["Managers", "sit outside the overtime rules (Employment Standards Regulation s.34(f))."],
  ["One shift per person per day", "across the whole group, and it never invents a person to fill a line."],
] as const;

function Pipeline({ steps, label }: { steps: Step[]; label: string }) {
  return (
    <ol
      aria-label={label}
      className="pipeline mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
      style={vars({ "--gap": "16px" })}
    >
      {steps.map((s, i) => (
        <li key={s.title} className="pipe-step card fade-up flex flex-col p-5" style={delay(i * 60)}>
          <span className="flex items-center justify-between">
            <span
              className={`num grid size-[38px] place-items-center rounded-full text-[14px] font-semibold ${
                s.who === "model" ? "bg-fg text-bg" : "bg-accent-soft text-accent-text"
              }`}
            >
              {i + 1}
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">{s.who}</span>
          </span>
          <h4 className="mt-4 text-[18px] font-bold">{s.title}</h4>
          <p className="mt-1.5 text-[13.5px] leading-[1.55] text-muted">{s.text}</p>
          <a
            href={`${SOURCE}${s.file}`}
            className="num mt-auto pt-4 text-[11px] break-all text-accent-text hover:underline"
          >
            {s.file}
          </a>
        </li>
      ))}
    </ol>
  );
}

function Prose({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article>
      <h3 className="text-[21px] font-bold">{title}</h3>
      <div className="mt-3 flex flex-col gap-3 text-[15px] leading-[1.65] text-muted [&_b]:font-semibold [&_b]:text-fg">
        {children}
      </div>
    </article>
  );
}

export function HowItWorks() {
  return (
    <div className="px-1 pb-4 sm:px-2" data-testid="how">
      <p className="kicker">How it works</p>
      <h2 className="display mt-4 max-w-[20ch] text-[clamp(30px,4.4vw,50px)]">
        No model on a page view. Everything you see is arithmetic.
      </h2>
      <p className="lead mt-5 max-w-[66ch] text-[16.5px] leading-[1.6]">
        A point of sale tells you what you sold. It does not know what you paid, because that arrives separately, as
        PDFs from distributors and paper in a folder. So the one question an owner actually has in the morning, whether
        yesterday made any money, is the one question no POS dashboard answers.
      </p>

      <h3 className="mt-12 text-[13px] font-semibold uppercase tracking-[0.1em] text-muted">The sheet: looking back</h3>
      <Pipeline steps={LOOK_BACK} label="The sheet, step by step" />

      <h3 className="mt-10 text-[13px] font-semibold uppercase tracking-[0.1em] text-muted">Tomorrow: looking ahead</h3>
      <Pipeline steps={LOOK_AHEAD} label="Tomorrow, step by step" />

      <div className="mt-8 grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <Card className="p-7">
          <p className="kicker">The one rule</p>
          <p className="display mt-4 text-[clamp(26px,3.2vw,38px)]">
            The model transcribes. <span className="text-accent-text">It never calculates.</span>
          </p>
          <p className="mt-4 text-[14.5px] leading-[1.6] text-muted">
            A model reads each invoice once, when it arrives, and its only job is what the page says, as printed. Every
            unit price, percentage and dollar figure here is ordinary arithmetic over those lines, so they can be added
            up and checked against the invoice's own subtotal before anything is believed. It also means this page calls
            no model when you open it, so a link like this one costs nothing to look at, however many people do.
          </p>
        </Card>
        <Card className="p-7">
          <p className="kicker">The rules it will not break</p>
          <p className="mt-3 text-[14px] text-muted">
            British Columbia's Employment Standards Act, the part a planner built for the United States does not know.
          </p>
          <ul className="mt-4 space-y-2.5">
            {RULES.map(([title, text]) => (
              <li key={title} className="flex gap-3 text-[14px] leading-[1.55]">
                <span className="mt-[7px]">
                  <Dot tone="accent" />
                </span>
                <span className="text-muted">
                  <b className="font-semibold text-fg">{title}</b> {text}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-14 grid gap-x-12 gap-y-10 md:grid-cols-2">
        <Prose title="What the top half does">
          <p>
            It pulls yesterday from the point of sale and puts every location on one line. The only judgement it makes
            is which sites are worth your attention, and it makes that against{" "}
            <b>each site's own normal for that weekday</b>. A ninety seat room and a food hall counter have nothing to
            say about each other. A Sunday has nothing to say about a Tuesday.
          </p>
          <p>
            Labour is flagged on its share of sales. Voids are flagged as a rate, so three voids in a four hundred order
            day stay quiet and three in a forty order day do not.
          </p>
        </Prose>
        <Prose title="What the invoices half does">
          <p>
            Supplier invoices are forwarded to one address and read once into line items. Pack sizes are normalised, so
            one distributor's "5 x 2.5 KG" and another's "CASE 25 LB" become the same price per kilogram and can finally
            be compared.
          </p>
          <p>
            It watches for three things: a price that has moved against what the same item cost six to sixteen weeks
            ago, the same item bought from two suppliers at two prices in the same month, and an ingredient whose cost
            has risen while the dish it goes into has not changed price.
          </p>
        </Prose>
        <Prose title="What it refuses to do">
          <p>
            A product no catalog entry covers, a pack size that cannot be read, and an invoice whose lines do not add up
            to its own subtotal are <b>held back for a person</b> rather than guessed at. A price history that quietly
            swallowed them would be wrong in a way nobody could see.
          </p>
          <p>
            Nothing is reported unless it is worth about <b>$150 a month</b> or more. A 35% rise on an item you spend
            $15 a month on is arithmetically true and operationally useless.
          </p>
        </Prose>
        <Prose title="Where the forecast comes from">
          <p>
            For every half hour, the median of the last four ordinary same weekdays. Statutory holidays are left out, so
            Labour Day does not teach it what a normal Monday looks like. On top come the BC calendar and the weather.
          </p>
          <p>
            <b>The weather is real</b>: Open-Meteo, for Vancouver, for the day you are looking at.{" "}
            <b>What it does to each room is an assumption</b>, because Harbour &amp; Co is fictional, and every
            assumption is labelled where it is used. On your own POS history those effects are measured instead. This
            page never quotes an accuracy figure, because on invented history there is nothing honest to measure one
            against.
          </p>
        </Prose>
        <Prose title="Why it starts from your rota">
          <p>
            A planner that built a rota from nothing would be easier to write and harder to trust, because every line
            would need checking. This one starts from the rota a manager would copy forward anyway, so only the
            differences need reading, each with a named person and a reason. It never says "you need 3.4 servers". It
            says your own Friday puts six servers on at 14:00, and the rush starts at 17:30.
          </p>
        </Prose>
        <Prose title="Approve, or keep the usual shift">
          <p>
            Each change can be approved or kept back, with a reason. The reason matters more than the click: in a live
            build it is stored with the change, so a pattern of overrides becomes a correction to the forecast rather
            than a running argument with it. <b>Approving here sends nothing.</b> In a live build the approved rota goes
            to the scheduling tool already in use, 7shifts or Square Team, and the people whose shifts moved get a
            message.
          </p>
        </Prose>
        <Prose title="On your own numbers">
          <p>
            The fastest way to see whether any of this is real is to test the hard part on something only you have.{" "}
            <b>Forward one supplier invoice</b>, PDF or a photo of the page, to{" "}
            <a
              className="font-medium text-accent-text hover:underline"
              href="mailto:yuriy@tasti.io?subject=One%20invoice"
            >
              yuriy@tasti.io
            </a>
            , and you will get back your own line items with a price per kilogram beside each, plus whatever did not
            reconcile. No account, no connection to your POS, no call first.
          </p>
        </Prose>
        <Prose title="Who built it">
          <p>
            Yuriy Romanyuk, in Vancouver, who ran restaurant operations before building software for them, which is
            mostly why this is one page instead of a dashboard with eleven tabs. It is the shape of{" "}
            <a className="font-medium text-accent-text hover:underline" href="https://desk.tasti.io">
              Tasti Desk
            </a>
            , on invented data.
          </p>
        </Prose>
      </div>
    </div>
  );
}
