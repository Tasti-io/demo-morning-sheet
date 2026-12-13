/**
 * Captures the README images and the social card from the running app. Real captures
 * only: `npm run media` builds, serves and photographs the sample.
 * Skipped in the normal e2e run.
 */
import { expect, type Page, test } from "@playwright/test";

test.skip(!process.env.MEDIA, "set MEDIA=1 (npm run media) to capture");
test.describe.configure({ mode: "serial" });

const OUT = "docs/media";

async function open(page: Page, hash: string, theme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await page.goto(`/${hash}`);
  await expect(page.locator('[role="tabpanel"]:not([hidden]) [aria-busy="true"]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  // Element captures scroll the page; keep the sticky bar from landing on top of them.
  await page.addStyleTag({ content: ".topbar{position:static !important}" });
  await page.waitForTimeout(400);
}

/** The first day this week with changes to show, so the rota capture has something in it. */
async function busyDay(page: Page): Promise<string> {
  const res = await page.request.get("/api/tomorrow");
  const body = (await res.json()) as { days: string[] };
  for (const day of body.days) {
    const plan = (await (await page.request.get(`/api/tomorrow?date=${day}`)).json()) as {
      totals: { changes: number };
    };
    if (plan.totals.changes >= 4) return day;
  }
  return body.days[0] ?? "";
}

test("desktop captures", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop");
  const day = await busyDay(page);
  for (const theme of ["light", "dark"] as const) {
    await open(page, "", theme);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${OUT}/hero-${theme}.png` });
    await page.locator("#tool").screenshot({ path: `${OUT}/sheet-${theme}.png` });

    await open(page, `#tomorrow/${day}`, theme);
    await page
      .getByTestId("tomorrow-site")
      .first()
      .screenshot({ path: `${OUT}/tomorrow-${theme}.png` });
  }

  await open(page, "#how", "light");
  await page.locator("#tool").screenshot({ path: `${OUT}/how-it-works-light.png` });

  // Social card, 1200 x 630.
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "public/og.png" });
});

test("mobile capture", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile");
  const day = await busyDay(page);
  for (const theme of ["light", "dark"] as const) {
    await open(page, "", theme);
    await page.getByTestId("sheet").screenshot({ path: `${OUT}/mobile-sheet-${theme}.png` });
    await open(page, `#tomorrow/${day}`, theme);
    await page
      .getByTestId("tomorrow-site")
      .first()
      .screenshot({ path: `${OUT}/mobile-tomorrow-${theme}.png` });
  }
});
