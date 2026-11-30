import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://localhost:3000/booklist";
const [older, newer] = JSON.parse(readFileSync("public/data/books-essential.json", "utf8"));
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
try {
  const page = await browser.newPage();
  const heldRoutes = [];
  await page.route("**/api/embed", route => route.fulfill({ json: { embedding: [1] } }));
  await page.route("**/api/search", route => {
    if (route.request().postDataJSON().query === "history") {
      heldRoutes.push(route);
      return;
    }
    return route.fulfill({ json: [{ id: newer.id }] });
  });

  await page.goto(base);
  await page.getByText(/^\d+ books$/).waitFor();
  const input = page.getByRole("textbox");
  const firstSearch = page.waitForRequest(request =>
    request.url().endsWith("/api/search") && request.postDataJSON().query === "history");
  await input.fill("history");
  await firstSearch;
  await input.fill("architecture");
  const singleRow = page.locator('[data-row-count="1"] [data-row-id]');
  await page.locator(`[data-row-count="1"] [data-row-id="${newer.id}"]`).waitFor();
  for (const route of heldRoutes) {
    await route.fulfill({ json: [{ id: older.id }] });
  }
  await page.waitForLoadState("networkidle");
  assert.equal(await input.inputValue(), "architecture");
  assert.equal(new URL(page.url()).searchParams.get("books_search"), "architecture");
  assert.equal(await singleRow.getAttribute("data-row-id"), newer.id,
    "the book on screen should still match the second query");
  console.log("pass: the input, url and visible book agree after the older response arrives last");
} finally {
  await browser.close();
}
