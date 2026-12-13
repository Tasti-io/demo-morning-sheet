/**
 * Money is integer cents from the moment it leaves a printed page or a POS. It stays
 * integer until it is drawn; these are the only places it becomes text.
 */

/** Printed money to integer cents. Handles '1,284.55', '$12.40', '(3.50)' and '3.50-' credits. */
export function toCents(printed: string | number | null | undefined): number | null {
  if (printed == null) return null;
  const s = String(printed).trim();
  const negative = /^\(.*\)$/.test(s) || s.startsWith("-") || /-$/.test(s);
  const digits = s
    .replace(/[()-]/g, "")
    .replace(/[^0-9.,]/g, "")
    .replace(/,/g, "");
  if (!digits) return null;
  const value = Number(digits);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100) * (negative ? -1 : 1);
}

/** Cents to "$1,284.55" (or "-$3.50"). Display only; fractional cents round here. */
export function formatCents(cents: number | null | undefined, locale = "en-CA"): string {
  if (cents == null || !Number.isFinite(cents)) return "";
  const dollars = Math.abs(cents) / 100;
  const body = dollars.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${cents < 0 ? "-" : ""}$${body}`;
}

/** Cents to whole dollars, "$12,840". For sales and monthly impacts, where cents are noise. */
export function formatDollars(cents: number | null | undefined, locale = "en-CA"): string {
  if (cents == null || !Number.isFinite(cents)) return "";
  const body = Math.round(Math.abs(cents) / 100).toLocaleString(locale, { maximumFractionDigits: 0 });
  return `${cents < 0 && Math.round(Math.abs(cents) / 100) > 0 ? "-" : ""}$${body}`;
}

/** A share as "28.1%". */
export const formatPct = (n: number, digits = 1): string => `${n.toFixed(digits)}%`;
