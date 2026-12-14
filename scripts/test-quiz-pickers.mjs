import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://localhost:3000/booklist";
const snapshot = name => JSON.parse(readFileSync(`public/data/${name}.json`, "utf8"));
const person = snapshot("recommenders")[45];
const book = snapshot("books-essential")[45];
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const measure = async () => {
    await page.waitForLoadState("networkidle");
    return page.evaluate(() => performance.getEntriesByType("resource")
      .filter(entry => /\/booklist\/(data|api\/quiz)\//.test(new URL(entry.name).pathname))
      .map(({ name, decodedBodySize }) => ({ path: new URL(name).pathname, decodedBodySize })));
  };
  const next = page.getByRole("button", { name: "Next", exact: true });
  await page.goto(base + "/recommendations");
  await page.getByText("Architect", { exact: true }).click();
  const entry = await measure();
  await next.click();
  await page.locator(".grid .cursor-pointer").first().click();
  await next.click();
  const personLabel = person.full_name + (person.type ? ` (${person.type})` : "");
  await page.getByPlaceholder("Search for more people...").fill(person.full_name);
  await page.getByText(personLabel, { exact: true }).click();
  const people = await measure();
  await next.click();
  await page.getByPlaceholder("Search for more books...").fill(book.title);
  await page.getByText(`${book.title} by ${book.author}`, { exact: true }).first().click();
  const books = await measure();
  console.log(JSON.stringify({ entry, people, books }, null, 2));
  const selected = await page.evaluate(() =>
    ["selectedPeopleIds", "selectedBookIds"].map(key => JSON.parse(localStorage.getItem(key))));
  assert.deepEqual(selected, [[person.id], [book.id]]);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByText(personLabel, { exact: true }).waitFor();
  await next.click();
  await page.waitForURL(url => url.searchParams.get("step") === "4");
  await page.reload();
  await page.getByText(book.title, { exact: true }).first().waitFor();
  assert.ok(await next.isEnabled());
  assert.equal(entry.length, 0, "profession question should load no picker data");
  assert.deepEqual(people.map(entry => entry.path), ["/booklist/api/quiz/people"]);
  assert.deepEqual(books.map(entry => entry.path), ["/booklist/api/quiz/people", "/booklist/api/quiz/books"]);
  const fullBytes = ["books-essential", "recommenders"].reduce((total, name) =>
    total + readFileSync(`public/data/${name}.json`).length, 0);
  const pickerBytes = books.reduce((total, entry) => total + entry.decodedBodySize, 0);
  assert.ok(pickerBytes > 0 && pickerBytes < fullBytes / 10);
} finally {
  await browser.close();
}
