/**
 * The smoke test: the page loads, all three endpoints answer through the real API
 * functions, the tabs follow the address, the rota can be kept back and approved, and
 * the page holds at phone width in both themes. Sample data, live weather off, no keys:
 * nothing leaves localhost. The sample is seeded by the date, so assertions are about
 * shape and the findings the sample always plants, not about a particular day's figures.
 */
import { expect, test } from "@playwright/test";

test.skip(Boolean(process.env.MEDIA), "media capture run");

/** Today and the next days in Vancouver, the way the server counts them. */
function vancouverDay(offset: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver" }).format(new Date());
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

test("the sheet: four sites and what the invoices say", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("make money");
  await expect(page.getByRole("tab", { name: /The sheet/ })).toHaveAttribute("aria-selected", "true");

  const sheet = page.getByTestId("sheet");
  await expect(sheet).toContainText("Harbour & Co");
  await expect(sheet).toContainText("Sample data");
  await expect(page.getByTestId("site-card")).toHaveCount(4);
  for (const name of ["Harbour Street", "Lonsdale", "Oakridge food hall", "Langley"]) {
    await expect(page.getByTestId("site-card").filter({ hasText: name })).toHaveCount(1);
  }
  await expect(page.getByTestId("kpis")).toContainText("Food cost drift");

  const costs = page.getByTestId("costs");
  await expect(costs.getByTestId("finding")).toHaveCount(3);
  await expect(costs.getByTestId("finding").filter({ hasText: "Mozzarella" })).toContainText("/kg");
  await expect(costs.getByTestId("menu-lag")).toContainText("Margherita");
  await expect(costs.getByTestId("finding").filter({ hasText: "apart" })).toContainText("Fraser Valley Meats");
  await expect(costs.getByTestId("finding").filter({ hasText: "Oat milk" })).toContainText("back");
  await expect(costs.getByTestId("review").getByRole("listitem")).toHaveCount(3);
});

test("#tomorrow opens tomorrow's plan and keeps the day in the address", async ({ page }) => {
  const tomorrow = vancouverDay(1);
  await page.goto("/#tomorrow");
  await expect(page.getByRole("tab", { name: /Tomorrow/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("tomorrow-site")).toHaveCount(4);
  await expect(page).toHaveURL(new RegExp(`#tomorrow/${tomorrow}$`));
  await expect(page.getByTestId("day")).toHaveCount(7);
  await expect(page.getByTestId("day").first()).toHaveAttribute("aria-pressed", "true");
  // Live weather is off in this run, and the page says so instead of pretending.
  await expect(page.getByRole("status").filter({ hasText: "Live weather is switched off" })).toBeVisible();
  await expect(page.getByTestId("forecast-chart")).toHaveCount(4);
  await expect(page.getByTestId("rota")).toHaveCount(4);
  await expect(page.getByTestId("rules").first()).toContainText("s.40");
});

test("#tomorrow/DATE opens that day, and the day picker moves it", async ({ page }) => {
  const third = vancouverDay(3);
  await page.goto(`/#tomorrow/${third}`);
  await expect(page.getByTestId("day").nth(2)).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(new RegExp(`#tomorrow/${third}$`));

  await page.getByTestId("day").nth(4).click();
  await expect(page).toHaveURL(new RegExp(`#tomorrow/${vancouverDay(5)}$`));
  await expect(page.getByTestId("day").nth(4)).toHaveAttribute("aria-pressed", "true");
});

test("a day outside the next seven falls back to tomorrow", async ({ page }) => {
  await page.goto("/#tomorrow/1999-01-01");
  await expect(page.getByTestId("day").first()).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(new RegExp(`#tomorrow/${vancouverDay(1)}$`));
});

test("keep the usual shift, give a reason, then approve all four rooms", async ({ page }) => {
  // Look across the week for a day with at least one change to keep back.
  let found = false;
  for (let k = 1; k <= 7 && !found; k += 1) {
    await page.goto(`/#tomorrow/${vancouverDay(k)}`);
    await expect(page.getByTestId("tomorrow-site")).toHaveCount(4);
    found = (await page.getByTestId("change").count()) > 0;
  }
  test.skip(!found, "no changes proposed all week");

  const site = page
    .getByTestId("tomorrow-site")
    .filter({ has: page.getByTestId("change") })
    .first();
  const change = site.getByTestId("change").first();
  const foot = await site.getByTestId("site-foot").textContent();
  await change.getByRole("button", { name: /Keep the usual shift/ }).click();
  await expect(change).toHaveClass(/is-off/);
  await expect(page.getByTestId("overrides")).toHaveText("1");
  await expect(site.getByTestId("site-foot")).not.toHaveText(foot ?? "");
  await change.getByLabel("Kept the usual shift because").selectOption("the person asked");
  await expect(change.getByLabel("Kept the usual shift because")).toHaveValue("the person asked");

  await page.getByRole("button", { name: /Approve all 4 rooms/ }).click();
  await expect(page.getByTestId("approve-bar")).toContainText("Here nothing is sent.");
  await expect(page.getByTestId("approved")).toHaveCount(4);

  // Changing a room after approval takes its approval back.
  await change.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("overrides")).toHaveText("0");
  await expect(page.getByTestId("approved")).toHaveCount(3);
});

test("tabs are keyboard operable and How it works is reachable from the top bar", async ({ page, isMobile }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: /The sheet/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: /Tomorrow/ })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: /How it works/ })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/#how$/);
  await expect(page.getByRole("heading", { name: /No model on a page view/ })).toBeVisible();
  await expect(page.getByTestId("how")).toContainText("Employment Standards Act");

  if (!isMobile) {
    await page.goto("/");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "How it works" }).click();
    await expect(page.getByRole("tab", { name: /How it works/ })).toHaveAttribute("aria-selected", "true");
  }
});

test("the theme toggle switches and remembers", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
});

test("the frame links out and the page is indexable", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "All demos" }).first()).toHaveAttribute("href", "https://demo.tasti.io");
  await expect(page.getByRole("link", { name: "Source on GitHub" }).first()).toHaveAttribute(
    "href",
    "https://github.com/Tasti-io/demo-morning-sheet",
  );
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://morning-sheet.tasti.io/");
});

test("nothing overflows sideways, on any tab", async ({ page }) => {
  for (const hash of ["", "#tomorrow", "#how"]) {
    await page.goto(`/${hash}`);
    await expect(page.locator('[role="tabpanel"]:not([hidden])')).not.toBeEmpty();
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `overflow on "${hash || "/"}"`).toBeLessThanOrEqual(0);
  }
});

test("the API answers JSON and refuses writes", async ({ request }) => {
  for (const path of ["/api/sheet", "/api/costs", "/api/tomorrow"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect(res.headers()["content-type"]).toContain("application/json");
    expect((await request.post(path)).status(), path).toBe(405);
  }
});
