/** Small helpers every function shares. */

export type Env = Readonly<Record<string, string | undefined>>;

/** A JSON response. Never cached unless the caller passes its own cache headers. */
export function json(
  body: unknown,
  { status = 200, headers = {} }: { status?: number; headers?: Record<string, string> } = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

export const methodNotAllowed = () => json({ error: "GET only" }, { status: 405, headers: { allow: "GET, HEAD" } });

/**
 * Cached at the edge for five minutes and served stale for an hour while it refreshes.
 * The numbers are arithmetic over stored data and change once a day, so a busy link
 * costs one function run per five minutes, not one per visitor.
 */
export const EDGE_CACHE = { "cache-control": "public, s-maxage=300, stale-while-revalidate=3600" } as const;
