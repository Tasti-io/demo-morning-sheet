/** Display helpers for the page. Formatting only: every figure arrives computed. */
import { ROLES } from "../harbour/index.js";

export { hhmm } from "../core/bc.js";
export { formatCents, formatDollars, formatPct } from "../core/money.js";

/** Paid minutes as hours, "7.5" or "8". */
export const hours = (min: number) => (Math.round(min / 6) / 10).toFixed(1).replace(/\.0$/, "");

/** "+3", "-12" with a real minus sign. */
export const signed = (x: number, digits = 0) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(digits)}`;

export const roleLabel = (role: string) => (ROLES[role as keyof typeof ROLES]?.label ?? role).toLowerCase();
export const roleLabels = (role: string, n: number) => `${roleLabel(role)}${n === 1 ? "" : "s"}`;

const at = (iso: string) => new Date(`${iso}T12:00:00`);
export const dayShort = (iso: string) =>
  at(iso).toLocaleDateString("en-CA", { weekday: "short", day: "numeric", month: "short" });
export const dayLong = (iso: string) =>
  at(iso).toLocaleDateString("en-CA", { weekday: "long", day: "numeric", month: "long" });
export const dayDate = (iso: string) =>
  at(iso).toLocaleDateString("en-CA", { day: "numeric", month: "short", year: "numeric" });

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "A, B and C". */
export function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}
