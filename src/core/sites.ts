/**
 * The four rooms, as the point of sale sees them: how many orders a usual day brings,
 * the average ticket, and how much of sales the room usually spends on labour.
 *
 * Shared by the sheet (yesterday) and the Tomorrow tab (tomorrow), so the two halves of
 * the page describe one business. Names and formats come from the shared Harbour & Co
 * dataset, so every demo calls a room by the same name.
 */
import { SITES as HARBOUR_SITES, type SiteId } from "../harbour/index.js";

export interface SiteProfile {
  /** The POS location id. */
  id: string;
  /** The room in the shared dataset, where its staff and rota live. */
  harbourId: SiteId;
  name: string;
  format: string;
  /** Orders on a usual day. */
  baseOrders: number;
  /** Average ticket, in cents. */
  ticket: number;
  /** Labour as a share of sales on a usual day. */
  labourRate: number;
}

const PROFILE: readonly Omit<SiteProfile, "name" | "format">[] = [
  { id: "L-HARBOUR", harbourId: "harbour", baseOrders: 412, ticket: 2180, labourRate: 0.281 },
  { id: "L-LONSDALE", harbourId: "lonsdale", baseOrders: 268, ticket: 1640, labourRate: 0.302 },
  { id: "L-OAKRIDGE", harbourId: "oakridge", baseOrders: 331, ticket: 1190, labourRate: 0.258 },
  { id: "L-LANGLEY", harbourId: "langley", baseOrders: 197, ticket: 2040, labourRate: 0.349 },
];

export const SITES: readonly SiteProfile[] = PROFILE.map((p) => {
  const room = HARBOUR_SITES.find((s) => s.id === p.harbourId);
  if (!room) throw new Error(`no Harbour & Co room ${p.harbourId}`);
  return { ...p, name: room.name, format: room.format };
});

export function siteProfile(id: SiteId): SiteProfile {
  const s = SITES.find((x) => x.harbourId === id);
  if (!s) throw new Error(`no site ${id}`);
  return s;
}

/**
 * A deterministic generator: the demo must look the same to the prospect as it did
 * to us, and must not change between a page load and a screenshot in an email.
 */
export function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** The same generator, seeded from text. */
export function seededText(text: string): () => number {
  let s = 0;
  for (const c of text) s = (s * 31 + c.charCodeAt(0)) % 4294967296;
  return seeded(s);
}
