import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://localhost:3000/booklist";
const firstId = (file) =>
  JSON.parse(readFileSync(`public/data/${file}.json`, "utf8"))[0].id;
const matches = {
  books: firstId("books-essential"),
  people: firstId("recommenders"),
};
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });

try {
  for (const [first, second] of [["books", "people"], ["people", "books"]]) {
    const page = await browser.newPage();
    const query = "writing about nature";
    const searches = [];
    await page.route("**/api/embed", route => route.fulfill({ json: { embedding: [1] } }));
    await page.route("**/api/search", route => {
      const { viewMode } = route.request().postDataJSON();
      searches.push(viewMode);
      return route.fulfill({ json: [{ id: matches[viewMode] }] });
    });

    await page.goto(`${base}?view=${first}`);
    await page.getByText(new RegExp(`^\\d+ ${first}$`)).waitFor();
    const tab = view => page.getByRole("link", { name: view === "books" ? "Books" : "People", exact: true });
    const row = view => page.locator(`[data-row-id="${matches[view]}"]`);
    const singleRow = page.locator('[data-row-count="1"]');
    for (const view of [first, second]) {
      if (view === second) {
        await tab(second).click();
      }
      await page.locator(`[data-dropdown="${view === "books" ? "title" : "full_name"}"]`).waitFor();
      await page.getByRole("textbox").fill(query);
      await page.waitForURL(url => url.searchParams.get(`${view}_search`) === query);
      await singleRow.or(page.getByText("No matching results found", { exact: true })).first().waitFor();
      assert.equal(await row(view).count(), 1,
        `expected a matching ${view} row after searching ${first} first (requests: ${searches})`);
    }

    await page.reload();
    await singleRow.waitFor();
    await row(second).waitFor();
    await tab(first).click();
    await singleRow.waitFor();
    await row(first).waitFor();
    assert.deepEqual(searches, [first, second], "repeat visits use the correct cached ids");
    console.log(`pass: ${first} → ${second}, reload, return; requests: ${searches}`);
    await page.close();
  }
} finally {
  await browser.close();
}
