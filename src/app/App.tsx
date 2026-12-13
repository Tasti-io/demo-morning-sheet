import { useCallback, useEffect, useState } from "react";
import { Footer, Hero, TopBar } from "../ui/Frame";
import { delay } from "../ui/motion";
import { Tabs } from "../ui/Tabs";
import { HowItWorks } from "./HowItWorks";
import { SheetTab } from "./SheetTab";
import { TomorrowTab } from "./TomorrowTab";

const SOURCE = "https://github.com/Tasti-io/demo-morning-sheet";

type TabKey = "sheet" | "tomorrow" | "how";
const TABS = [
  { key: "sheet", label: "The sheet", note: "yesterday" },
  { key: "tomorrow", label: "Tomorrow", note: "the rota" },
  { key: "how", label: "How it works" },
] as const;

/**
 * Where the page is, from the hash. Emails link straight to a tab or a day:
 * #tomorrow opens tomorrow, #tomorrow/2026-12-15 opens that day if it is still ahead,
 * #how opens the explanation. Anything else is the sheet.
 */
export function parseHash(hash: string): { tab: TabKey; day: string | null } {
  const h = hash.replace(/^#/, "");
  if (h.startsWith("tomorrow")) return { tab: "tomorrow", day: /^tomorrow\/(\d{4}-\d{2}-\d{2})$/.exec(h)?.[1] ?? null };
  if (h === "how") return { tab: "how", day: null };
  return { tab: "sheet", day: null };
}

export function App() {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  const [seen, setSeen] = useState<Set<TabKey>>(() => new Set([route.tab]));

  useEffect(() => {
    const onHash = () => {
      const next = parseHash(window.location.hash);
      setRoute(next);
      setSeen((s) => new Set(s).add(next.tab));
      // The top bar's "How it works" is a link to #how: bring the tool into view.
      if (next.tab === "how") document.getElementById("tool")?.scrollIntoView({ block: "start" });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const select = useCallback((tab: TabKey) => {
    setRoute((r) => ({ tab, day: tab === "tomorrow" ? r.day : null }));
    setSeen((s) => new Set(s).add(tab));
    history.replaceState(null, "", tab === "sheet" ? window.location.pathname : `#${tab}`);
  }, []);

  /** The Tomorrow tab keeps the day it shows in the address, so the link can be shared. */
  const onDay = useCallback((day: string) => {
    setRoute({ tab: "tomorrow", day });
    history.replaceState(null, "", `#tomorrow/${day}`);
  }, []);

  return (
    <>
      <a
        href="#tool"
        className="sr-only z-50 rounded-lg bg-surface px-3 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to the sheet
      </a>
      <TopBar name="Morning sheet" source={SOURCE} />
      <main id="top">
        <Hero
          kicker="Morning sheet · a working demo"
          title={
            <>
              Did yesterday <span className="text-accent-text">make money?</span>
            </>
          }
          lead="One page a four-site group reads before opening. Yesterday from the point of sale, every site against its own normal. Sixteen weeks of supplier invoices, priced per kilogram and compared with what the same thing cost before. And tomorrow's rota, moved toward tomorrow's demand under British Columbia's rules, waiting for a manager to approve it."
        >
          <ul className="fade-up mt-8 flex flex-wrap justify-center gap-2 text-[13px]" style={delay(160)}>
            {[
              "4 sites, 1 page",
              "16 weeks of invoices",
              "Half-hour forecast",
              "BC Employment Standards",
              "No model per visit",
            ].map((t) => (
              <li
                key={t}
                className="rounded-full bg-surface px-3 py-1 font-medium text-muted shadow-[0_0_0_1px_var(--line)]"
              >
                {t}
              </li>
            ))}
          </ul>
        </Hero>

        <section
          id="tool"
          aria-label="The morning sheet"
          className="relative z-[1] mx-auto max-w-[1180px] scroll-mt-20 px-3 sm:px-5"
        >
          <div className="card-float fade-up p-3 sm:p-6" style={delay(200)}>
            <Tabs items={TABS} value={route.tab} onChange={select} label="Sections" />
            <div
              role="tabpanel"
              id="panel-sheet"
              aria-labelledby="tab-sheet"
              hidden={route.tab !== "sheet"}
              className="pt-5"
            >
              {seen.has("sheet") ? <SheetTab onHow={() => select("how")} /> : null}
            </div>
            <div
              role="tabpanel"
              id="panel-tomorrow"
              aria-labelledby="tab-tomorrow"
              hidden={route.tab !== "tomorrow"}
              className="pt-5"
            >
              {seen.has("tomorrow") ? <TomorrowTab day={route.day} onDay={onDay} onHow={() => select("how")} /> : null}
            </div>
            <div role="tabpanel" id="panel-how" aria-labelledby="tab-how" hidden={route.tab !== "how"} className="pt-5">
              {seen.has("how") ? <HowItWorks /> : null}
            </div>
          </div>
        </section>
      </main>
      <Footer source={SOURCE} />
    </>
  );
}
