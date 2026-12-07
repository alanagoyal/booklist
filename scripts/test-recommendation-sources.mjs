import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://localhost:3000/booklist";
const books = JSON.parse(readFileSync("public/data/books-essential.json"));
const people = JSON.parse(readFileSync("public/data/recommenders.json"));
const book = books.find(book => book.recommendations[0]?.source_link);
const person = people.find(person => person.recommendations[0]?.source_link);
const cases = [
  { id: book.id, title: book.title, rec: book.recommendations[0],
    target: book.recommendations[0].recommender.full_name },
  { id: person.id, title: person.full_name, rec: person.recommendations[0],
    target: person.recommendations[0].title },
];
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
const failures = [];
try {
  for (const item of cases) {
    for (const input of ["pointer", "keyboard"]) {
      const page = await browser.newPage();
      try {
        const url = new URL(base);
        url.searchParams.set("key", item.id);
        await page.goto(url.href);
        await page.getByRole("heading", { name: item.title, exact: true }).waitFor();
        const source = page.getByRole("link", { name: item.rec.source, exact: true }).first();
        const href = await source.getAttribute("href");
        assert.equal(href, item.rec.source_link);
        await page.context().route(href, route => route.fulfill({ body: "source" }));
        const popupReady = page.waitForEvent("popup");
        if (input === "pointer") await source.click();
        else await source.press("Enter");
        const popup = await popupReady;
        await popup.waitForURL(href);
        await popup.close();
        assert.equal(page.url(), url.href, "source changed the original detail URL");
        await page.getByRole("heading", { name: item.title, exact: true }).waitFor();
        await source.locator("xpath=ancestor::div[contains(@class,'cursor-pointer')][1]").locator("svg").first().click();
        await page.getByRole("heading", { name: item.target, exact: true }).waitFor();
        await page.goBack();
        await page.getByRole("heading", { name: item.title, exact: true }).waitFor();
        console.log("pass", item.title, input);
      } catch (error) {
        failures.push(item.title + " (" + input + "): " + error.message);
      } finally {
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, []);
