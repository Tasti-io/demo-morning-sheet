/**
 * What each endpoint answers, as types. The functions in api/ build these; the page
 * checks every answer against a zod schema of the same shape (src/app/api.ts) before it
 * draws a single number.
 */
import type { IsoDate } from "./bc.js";
import type { InvoiceSet } from "./fixtures/invoices.js";
import type { Plan } from "./forecast/plan.js";
import type { Weather } from "./forecast/weather.js";
import type { Moves } from "./invoices/drift.js";
import type { Sheet } from "./sheet.js";

export type SheetResponse = Sheet;

export type CostsResponse = InvoiceSet["meta"] & Moves;

export type TomorrowResponse = Plan & {
  today: IsoDate;
  /** The seven days a visitor can plan: tomorrow and the six after it. */
  days: IsoDate[];
  /** A short tag for the day picker: "Christmas Day", "long weekend". */
  dayTags: Record<IsoDate, string>;
  weather: (Weather & { sky: string }) | null;
  notice: string | null;
};
