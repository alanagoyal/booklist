import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";
const base = process.env.BASE_URL || "http://localhost:3000/booklist";
const books = JSON.parse(fs.readFileSync("public/data/books-essential.json"));
const people = JSON.parse(fs.readFileSync("public/data/recommenders.json"));
(async () => {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || undefined,
    headless: true,
  });
  try {
    const nojs = await browser.newPage({ javaScriptEnabled: false });
    await nojs.goto(base);
    assert.equal(
      await nojs.locator("[data-row-count]").getAttribute("data-row-count"),
      String(books.length),
    );
    assert.ok(
      (await nojs.locator("[data-row-id]").count()) > 10,
      "Real rows in server HTML without JavaScript",
    );
    console.log(
      "PASS SSR:",
      await nojs.locator("[data-row-id]").count(),
      "visible rows; full catalog height",
    );
    await nojs.close();
    // Scroll the server-rendered list while its JavaScript is still in flight.
    const early = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const earlyErrors = [];
    early.on("pageerror", error => earlyErrors.push(error.message));
    let releaseScripts;
    const scriptsReady = new Promise(resolve => { releaseScripts = resolve; });
    await early.route("**/*.js*", async route => {
      await scriptsReady;
      await route.continue();
    });
    try {
      await early.goto(base, { waitUntil: "commit" });
      await early.locator("[data-row-id]").first().waitFor();
      const earlyScroller = early.locator("div.overflow-auto").filter({
        has: early.locator('[data-dropdown="title"]'),
      });
      await earlyScroller.evaluate(element => { element.scrollTop = 600; });
      releaseScripts();
      await early.getByText(`${books.length} books`, { exact: true }).waitFor();
      await early.waitForTimeout(250);
      assert.equal(await earlyScroller.evaluate(element => element.scrollTop), 600,
        "Hydration preserves scrolling through server-rendered rows");
      await earlyScroller.evaluate(element => { element.scrollTop = 5000; });
      await early.waitForTimeout(100);
      const covered = await earlyScroller.evaluate(element => {
        const viewport = element.getBoundingClientRect();
        const rows = [...element.querySelectorAll("[data-row-id]")];
        return rows[0].getBoundingClientRect().top <= viewport.top + 37 &&
          rows.at(-1).getBoundingClientRect().bottom >= viewport.bottom;
      });
      assert.ok(covered, "Virtualization continues after an early scroll");
      assert.deepEqual(earlyErrors, []);
      console.log("PASS early scrolling survives hydration");
    } finally {
      releaseScripts();
      await early.close();
    }
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const errors = [],
      requests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => requests.push(r.url()));
    await page.goto(base);
    await page.getByText(`${books.length} books`, { exact: true }).waitFor();
    const scroller = page
      .locator("div.overflow-auto")
      .filter({ has: page.locator('[data-dropdown="title"]') });
    assert.equal(
      requests.filter(
        (u) => u.includes("/api/catalog/") || u.includes("/data/"),
      ).length,
      0,
      "No duplicate catalog fetch or full snapshot fetch",
    );
    // Dismiss with both a plain cell and an embedded recommendation button.
    for (const target of [
      scroller.locator("[data-row-id]").nth(8).locator(":scope > div").first(),
      scroller.locator("[data-row-id]").nth(8).getByRole("button").first(),
    ]) {
      await page.locator('[data-dropdown="title"]').click();
      await page.getByPlaceholder("Filter by title").waitFor();
      await target.click();
      await page.getByPlaceholder("Filter by title").waitFor({ state: "hidden" });
      assert.equal(new URL(page.url()).searchParams.get("key"), null,
        "Dismissing a menu must not open the underlying row or recommendation");
      await target.click();
      await page.locator("h1").waitFor();
      assert.ok(new URL(page.url()).searchParams.get("key"),
        "The next click still opens details");
      await page.locator("button.absolute.top-4.right-4").click();
      await page.locator("h1").waitFor({ state: "hidden" });
    }
    // Only count requests from the existing browsing checks below.
    requests.length = 0;
    console.log("PASS filter-menu dismissal does not open details");
    const initialHeight = await scroller.evaluate((e) => e.scrollHeight);
    for (const top of [5000, 100000, 500000, 600000, 50000, 0]) {
      await scroller.evaluate((e, top) => (e.scrollTop = top), top);
      await page.waitForTimeout(60);
      const coverage = await scroller.evaluate((e) => {
        const r = e.getBoundingClientRect();
        const rows = [...e.querySelectorAll("[data-row-id]")];
        return {
          top: rows[0].getBoundingClientRect().top,
          bottom: rows.at(-1).getBoundingClientRect().bottom,
          viewportTop: r.top,
          viewportBottom: r.bottom,
        };
      });
      assert.ok(
        coverage.top <= coverage.viewportTop + 37 &&
          coverage.bottom >= coverage.viewportBottom,
        JSON.stringify({ requested: top, ...coverage }),
      );
      assert.equal(
        await scroller.evaluate((e) => e.scrollHeight),
        initialHeight,
      );
    }
    await scroller.evaluate((e) => (e.scrollTop = e.scrollHeight));
    await page.waitForTimeout(100);
    const lastBook = [...books]
      .sort((a, b) => b.recommendations.length - a.recommendations.length)
      .at(-1);
    assert.ok(
      (await scroller.innerText()).includes(lastBook.title),
      "Last book reachable",
    );
    const originalTop = await scroller.evaluate((e) => e.scrollTop);
    await scroller
      .locator("[data-row-id]")
      .last()
      .locator(":scope > div")
      .first()
      .click();
    await page
      .getByRole("heading", { name: lastBook.title, exact: true })
      .waitFor();
    assert.equal(
      await scroller.evaluate((e) => e.scrollTop),
      originalTop,
      "Open preserves scroll",
    );
    assert.equal(
      requests.filter((u) => u.includes("/api/entities/")).length,
      1,
    );
    await page.locator("button.absolute.top-4.right-4").click();
    assert.equal(
      await scroller.evaluate((e) => e.scrollTop),
      originalTop,
      "Close preserves scroll",
    );
    await page.goBack();
    await page
      .getByRole("heading", { name: lastBook.title, exact: true })
      .waitFor();
    await page.goForward();
    await page
      .getByRole("heading", { name: lastBook.title, exact: true })
      .waitFor({ state: "hidden" });
    await page.locator('[data-dropdown="title"]').click();
    await page.getByPlaceholder("Filter by title").fill("zzzznothing");
    await page.getByText("No matching results found").waitFor();
    await page.getByPlaceholder("Filter by title").fill("pride");
    await page.waitForTimeout(250);
    assert.ok(
      (await scroller.locator("[data-row-id]").allInnerTexts()).every((t) =>
        t.toLowerCase().includes("pride"),
      ),
    );
    await page.getByPlaceholder("Filter by title").fill("");
    await page.getByText("Sort ascending", { exact: true }).click();
    await page.waitForTimeout(250);
    assert.equal(await scroller.evaluate((e) => e.scrollTop), 0);
    const sorted = [...books].sort((a, b) =>
      a.title.toLowerCase().localeCompare(b.title.toLowerCase()),
    );
    assert.ok(
      (await scroller.locator("[data-row-id]").first().innerText()).startsWith(
        sorted[0].title,
      ),
    );
    await page.locator('[data-dropdown="recommenders"]').click();
    await page
      .getByPlaceholder("Filter by recommenders")
      .fill("charlie munger");
    await page.waitForTimeout(250);
    const expected = books.filter((b) =>
      b.recommendations.some((r) =>
        r.recommender?.full_name.toLowerCase().includes("charlie munger"),
      ),
    );
    assert.equal(
      await page.locator("[data-row-count]").getAttribute("data-row-count"),
      String(expected.length),
      "Filter includes names beyond first recommender",
    );
    await page.getByPlaceholder("Filter by recommenders").fill("");
    await page.locator('[data-dropdown="recommenders"]').click();
    await page.getByRole("link", { name: "People", exact: true }).click();
    await page.locator('[data-dropdown="full_name"]').waitFor();
    assert.equal(
      await page.locator("[data-row-count]").getAttribute("data-row-count"),
      String(people.length),
    );
    assert.equal(
      requests.filter((u) => u.includes("/api/catalog/people")).length,
      1,
      "People fetched on first switch only",
    );
    const personId = await page
      .locator("[data-row-id]")
      .first()
      .getAttribute("data-row-id");
    await page
      .locator("[data-row-id]")
      .first()
      .locator(":scope > div")
      .first()
      .click();
    const person = people.find((p) => p.id === personId);
    await page
      .getByRole("heading", { name: person.full_name, exact: true })
      .waitFor();
    await page.locator("button.absolute.top-4.right-4").click();
    await page.getByRole("link", { name: "Books", exact: true }).click();
    await page.locator('[data-dropdown="title"]').waitFor();
    await page.getByRole("link", { name: "People", exact: true }).click();
    await page.locator('[data-dropdown="full_name"]').waitFor();
    assert.equal(
      requests.filter((u) => u.includes("/api/catalog/people")).length,
      1,
      "Revisit uses cached catalog",
    );
    assert.equal(
      requests.filter(
        (u) => u.includes("_rsc=") && new URL(u).pathname === "/booklist",
      ).length,
      0,
      "Query interactions never request home RSC",
    );
    await page.getByRole("link", { name: "Books", exact: true }).click();
    await page.locator('[data-dropdown="title"]').waitFor();

    await page.setViewportSize({ width: 390, height: 844 });
    await scroller.evaluate((e) => {
      e.scrollTop = 30000;
      e.scrollLeft = 500;
    });
    await page.waitForTimeout(100);
    assert.ok(
      await scroller
        .locator("[data-row-id]")
        .evaluateAll((rows) =>
          rows.every((r) => r.clientHeight === 56 && r.scrollHeight === 56),
        ),
    );

    assert.deepEqual(errors, []);
    console.log(
      "PASS interactions: scrolling, final row, details, history, filters, sorting, lazy people, mobile, no runtime errors.",
    );
    console.log(
      "API requests",
      requests.filter((u) => u.includes("/api/")),
    );
    await page.close();
    // A cold panel must be useful even if the detail endpoint hasn't responded.
    for (const view of ["books", "people"]) {
      const instant = await browser.newPage();
      const isBook = view === "books";
      const rows = isBook ? books : people;
      let release;
      const blocked = new Promise(resolve => { release = resolve; });
      await instant.route("**/api/entities/*", async route => {
        await blocked;
        await route.continue();
      });
      try {
        await instant.goto(base + "?view=" + view);
        await instant.getByText(`${rows.length} ${view}`, { exact: true }).waitFor();
        const row = instant.locator("[data-row-id]").first();
        const id = await row.getAttribute("data-row-id");
        const item = rows.find(entry => entry.id === id);
        const name = isBook ? item.title : item.full_name;
        const first = item.recommendations[0];
        const linked = isBook ? first.recommender.full_name : first.title;
        await instant.evaluate(() => {
          document.addEventListener("click", () => {
            performance.mark("open");
            const observer = new MutationObserver(() => {
              if (!document.querySelector("h1")) return;
              performance.mark("heading");
              observer.disconnect();
            });
            observer.observe(document.body, { childList: true, subtree: true });
          }, { once: true, capture: true });
        });
        await row.locator(":scope > div").first().click();
        await instant.getByRole("heading", { name, exact: true }).waitFor({ timeout: 1500 });
        const elapsed = await instant.evaluate(() =>
          performance.measure("panel", "open", "heading").duration);
        assert.equal(await instant.getByText(/Loading…/).count(), 0);
        const panel = instant.locator("div.overflow-auto").filter({ has: instant.locator("h1") });
        if (item.description) assert.ok((await panel.textContent()).includes(item.description));
        await panel.getByText(linked, { exact: true }).first().click();
        await instant.getByRole("heading", { name: linked, exact: true }).waitFor({ timeout: 1500 });
        assert.equal(await instant.getByText(/Loading…/).count(), 0);
        console.log(`PASS ${view} heading in ${elapsed.toFixed(1)} ms and nested navigation with details blocked`);
      } finally {
        release();
        await instant.close();
      }
    }
    const mobile = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    let peopleRequests = 0;
    mobile.on("request", request => {
      if (request.url().includes("/api/catalog/people")) peopleRequests++;
    });
    await mobile.goto(base);
    await mobile.getByText(`${books.length} books`, { exact: true }).waitFor();
    await mobile.getByRole("button", { name: "Menu" }).tap();
    const peopleLink = mobile.getByRole("link", { name: "People", exact: true });
    await peopleLink.waitFor();
    await mobile.waitForLoadState("networkidle");
    assert.equal(peopleRequests, 0, "Opening the menu must not fetch People");
    await peopleLink.tap();
    await mobile.locator('[data-dropdown="full_name"]').waitFor();
    assert.equal(peopleRequests, 1);
    await mobile.close();
    console.log("PASS mobile catalog loads only after selection");

    const search = await browser.newPage();
    let embeddings = 0;
    await search.route("**/api/embed", route => {
      embeddings++;
      return route.fulfill({ json: { embedding: [1] } });
    });
    await search.route("**/api/search", route =>
      route.fulfill({ json: [{ id: books[0].id }] }));
    await search.goto(base);
    await search.getByText(`${books.length} books`, { exact: true }).waitFor();
    const input = search.getByRole("textbox");
    await input.fill("example");
    await search.waitForTimeout(375);
    assert.equal(embeddings, 0, "Typing waits for the 500 ms debounce");
    await input.fill("example query");
    const submitted = search.waitForRequest("**/api/embed", { timeout: 400 });
    await input.press("Enter");
    await submitted;
    await search.locator('[data-row-count="1"]').waitFor();
    await input.fill("");
    await search.locator(`[data-row-count="${books.length}"]`).waitFor();
    await input.fill("example query");
    await search.locator('[data-row-count="1"]').waitFor();
    assert.equal(embeddings, 1);
    await search.close();
    console.log("PASS semantic search submission, clearing and cache reuse");
    const quiz = await browser.newPage();
    const quizRequests = [];
    quiz.on("request", request => quizRequests.push(request.url()));
    await quiz.goto(base + "/recommendations?step=3");
    const picker = quiz.getByPlaceholder("Search for more people...");
    await picker.fill("Munger");
    await quiz.locator(".max-h-60").getByText(/Charlie Munger/).first().click();
    await quiz.getByRole("button", { name: "Next", exact: true }).click();
    await quiz.getByPlaceholder("Search for more books...").fill("pride and prejudice");
    await quiz.locator(".max-h-60").getByText(/Pride and Prejudice/i).first().waitFor();
    assert.equal(quizRequests.filter(url => url.includes("/api/quiz/books")).length, 1);
    assert.equal(new URL(quiz.url()).searchParams.get("step"), "4");
    await quiz.close();
    console.log("PASS quiz picker search and step navigation");
    const direct = await browser.newPage();
    await direct.goto(base + "?view=people&full_name=paul");
    await direct.getByText(new RegExp(`of ${people.length} people`)).waitFor();
    assert.ok(
      (await direct.locator("[data-row-id]").allInnerTexts()).every((t) =>
        t.toLowerCase().includes("paul"),
      ),
    );
    console.log("PASS direct filtered people URL");
    await direct.close();
    const retries = await browser.newPage();
    await retries.goto(base);
    await retries.getByText(`${books.length} books`, { exact: true }).waitFor();
    await retries.route("**/api/catalog/people", (r) =>
      r.fulfill({ status: 503, body: "Unavailable" }),
    );
    await retries.getByRole("link", { name: "People", exact: true }).click();
    await retries
      .getByRole("alert")
      .filter({ hasText: "Couldn’t load the people." })
      .waitFor();
    await retries.unroute("**/api/catalog/people");
    await retries
      .getByRole("button", { name: "Try again", exact: true })
      .click();
    await retries.locator('[data-dropdown="full_name"]').waitFor();
    await retries.route("**/api/entities/*", (r) =>
      r.fulfill({ status: 503, body: "Unavailable" }),
    );
    await retries
      .locator("[data-row-id]")
      .first()
      .locator(":scope > div")
      .first()
      .click();
    await retries
      .getByRole("alert")
      .filter({ hasText: "Couldn’t load this item." })
      .waitFor();
    await retries.unroute("**/api/entities/*");
    await retries
      .getByRole("button", { name: "Try again", exact: true })
      .click();
    await retries.getByText("Couldn’t load this item.").waitFor({ state: "hidden" });
    await retries.getByRole("heading", { level: 1 }).waitFor();
    assert.equal(
      (await retries.request.get(base + "/api/entities/missing")).status(),
      404,
    );
    assert.equal(
      (await retries.request.get(base + "/api/catalog/missing")).status(),
      404,
    );
    console.log("PASS catalog/detail retry and unknown-item handling");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
