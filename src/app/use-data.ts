import { useEffect, useState } from "react";

export type Load<T> = { state: "loading" } | { state: "ready"; data: T } | { state: "failed"; error: string };

/**
 * Fetch once per key, cancel on change. The previous answer stays on screen while the
 * next one loads (`stale`), so switching days does not flash a skeleton.
 */
export function useData<T>(key: string, load: (signal: AbortSignal) => Promise<T>): { now: Load<T>; stale: boolean } {
  const [now, setNow] = useState<Load<T>>({ state: "loading" });
  const [stale, setStale] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the key names the request; load is recreated each render.
  useEffect(() => {
    const ctrl = new AbortController();
    setStale(true);
    load(ctrl.signal).then(
      (data) => {
        setNow({ state: "ready", data });
        setStale(false);
      },
      (err: unknown) => {
        if (ctrl.signal.aborted) return;
        setNow({ state: "failed", error: err instanceof Error ? err.message : "it did not load" });
        setStale(false);
      },
    );
    return () => ctrl.abort();
  }, [key]);

  return { now, stale };
}
