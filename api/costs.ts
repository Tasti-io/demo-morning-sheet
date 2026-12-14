/**
 * GET /api/costs: what the supplier invoices say happened to your costs.
 *
 * Like /api/sheet, there is no model in this request path. The invoices were read once,
 * by server/anthropic.ts, when they arrived; everything served here is arithmetic over
 * the stored line items. An open demo link therefore costs nothing per visitor, and a
 * curious stranger cannot run up a bill by refreshing.
 */
import { EDGE_CACHE, json, methodNotAllowed } from "../server/http.js";
import { vancouverToday } from "../src/core/bc.js";
import { loadInvoices } from "../src/core/fixtures/invoices.js";
import { findMoves } from "../src/core/invoices/drift.js";
import type { CostsResponse } from "../src/core/responses.js";

export interface Deps {
  now: () => Date;
}

export function createHandler(deps: Deps) {
  return async function handle(request: Request): Promise<Response> {
    if (request.method !== "GET" && request.method !== "HEAD") return methodNotAllowed();
    const asOf = vancouverToday(deps.now());
    const { invoices, meta } = loadInvoices(asOf);
    const body: CostsResponse = { ...meta, ...findMoves(invoices, asOf) };
    return json(body, { headers: EDGE_CACHE });
  };
}

const handle = createHandler({ now: () => new Date() });

export function GET(request: Request): Promise<Response> {
  return handle(request);
}
