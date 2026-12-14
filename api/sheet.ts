/**
 * GET /api/sheet: the morning sheet, yesterday across four sites.
 *
 * Defaults to the sample. A public demo that depends on a third party is a demo that
 * breaks in front of the one prospect who mattered, so the live Square path is opt-in
 * (`?source=square` or DEMO_SOURCE=square) and still falls back rather than erroring:
 * a prospect should see the sheet, not a stack trace. The notice says what happened.
 *
 * No model is involved anywhere in this endpoint. An open demo link costs nothing per
 * visitor and cannot be run up by a stranger.
 */
import { z } from "zod";
import { EDGE_CACHE, type Env, json, methodNotAllowed } from "../server/http.js";
import { loadSquare, SquareError } from "../server/square.js";
import { vancouverToday } from "../src/core/bc.js";
import { loadPos } from "../src/core/fixtures/pos.js";
import { buildSheet } from "../src/core/sheet.js";

export interface Deps {
  env: () => Env;
  now: () => Date;
  square: typeof loadSquare;
}

const sourceSchema = z.enum(["fixtures", "square"]).catch("fixtures");

export function createHandler(deps: Deps) {
  return async function handle(request: Request): Promise<Response> {
    if (request.method !== "GET" && request.method !== "HEAD") return methodNotAllowed();
    const url = new URL(request.url);
    const env = deps.env();
    const wanted = sourceSchema.parse((url.searchParams.get("source") ?? env.DEMO_SOURCE ?? "fixtures").toLowerCase());
    const today = vancouverToday(deps.now());

    if (wanted === "square") {
      try {
        const live = await deps.square({ token: env.SQUARE_SANDBOX_TOKEN, today });
        return json(buildSheet(live.sites, live.meta), { headers: EDGE_CACHE });
      } catch (err) {
        // Say what happened rather than silently pretending the sandbox answered. Only
        // our own messages are shown; anything else stays inside.
        const why = err instanceof SquareError ? err.message : "it did not answer";
        const sample = loadPos(today);
        return json(
          buildSheet(sample.sites, sample.meta, `Square sandbox unavailable (${why}), showing sample data.`),
          {
            headers: EDGE_CACHE,
          },
        );
      }
    }

    const sample = loadPos(today);
    return json(buildSheet(sample.sites, sample.meta), { headers: EDGE_CACHE });
  };
}

const handle = createHandler({ env: () => process.env, now: () => new Date(), square: loadSquare });

export function GET(request: Request): Promise<Response> {
  return handle(request);
}
