/** Small pieces the three tabs share. */
import type { ReactNode } from "react";
import { Dot, type Tone } from "../ui/Chip";

/** A quiet bar for a notice: why a source fell back, why the weather is missing. */
export function Notice({ tone = "warn", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <div
      role="status"
      className="fade-up mb-4 flex gap-3 rounded-xl bg-surface-2 px-4 py-3 text-[14px] leading-[1.55] text-muted"
    >
      <span className="mt-[7px]">
        <Dot tone={tone} />
      </span>
      <p>{children}</p>
    </div>
  );
}

/** Section title with a small mono stamp on the right. */
export function Head({ title, stamp, level = 2 }: { title: ReactNode; stamp?: ReactNode; level?: 2 | 3 }) {
  const H = level === 2 ? "h2" : "h3";
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <H
        className={`font-display font-bold tracking-[-0.02em] ${level === 2 ? "text-[clamp(20px,2.4vw,26px)]" : "text-[19px]"}`}
      >
        {title}
      </H>
      {stamp ? <span className="num text-[12px] text-muted">{stamp}</span> : null}
    </div>
  );
}

/** The one-sentence verdict under a heading. */
export function Headline({ tone, lead, children }: { tone: Tone; lead: ReactNode; children?: ReactNode }) {
  return (
    <p className="mt-3 flex items-start gap-2.5 text-[15.5px] leading-[1.55]" data-testid="headline">
      <span className="mt-[8px]">
        <Dot tone={tone} pulse={tone === "crit"} />
      </span>
      <span>
        <b
          className={`font-semibold ${tone === "ok" ? "text-ok" : tone === "crit" || tone === "warn" ? "text-crit" : ""}`}
        >
          {lead}
        </b>{" "}
        {children}
      </span>
    </p>
  );
}

export function Failed({ what, error }: { what: string; error: string }) {
  return (
    <Notice tone="crit">
      {what} could not load just now ({error}).{" "}
      <a className="font-semibold text-fg underline underline-offset-2" href="mailto:yuriy@tasti.io">
        Tell me
      </a>{" "}
      and I will fix it.
    </Notice>
  );
}

/** A button styled as a link, for "How this works". */
export function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="font-semibold text-accent-text underline decoration-accent/40 underline-offset-[3px] hover:decoration-accent"
    >
      {children}
    </button>
  );
}
