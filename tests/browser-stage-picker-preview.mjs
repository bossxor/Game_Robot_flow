// Optional replay range picker regression; no external services.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.ROBO_TEST_BASE || fileURLToPath(new URL("../", import.meta.url));
const types = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", png: "image/png" };
const server = createServer(async (req, res) => {
  const key = new URL(req.url, "http://127.0.0.1").pathname.slice(1) || "index.html";
  if (!/^(?:[\w.-]+\/)*[\w.-]+$/.test(key) || key.split("/").includes("..")) return res.writeHead(400).end();
  try {
    const data = await readFile(join(base, key));
    res.writeHead(200, { "Content-Type": types[key.split(".").pop()] || "application/octet-stream" }).end(data);
  } catch {
    res.writeHead(404).end();
  }
});

try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch(process.env.CHROMIUM_BIN
    ? { executablePath: process.env.CHROMIUM_BIN, args: ["--no-sandbox", "--disable-dev-shm-usage"] }
    : {});
  try {
    for (const width of (process.env.ROBO_TEST_WIDTHS || "320,390,1440").split(",").map(Number)) {
      const page = await browser.newPage({ viewport: { width, height: 780 }, reducedMotion: "reduce" });
      const errors = [], outside = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.route("**/*", route => {
        if (new URL(route.request().url()).origin === origin) return route.continue();
        outside.push(route.request().url());
        return route.abort();
      });

      await page.addInitScript(() => {
        const key = "robot-flow.save.v2";
        if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify({
          version: 2, lastLevel: 391, currentLevel: 390, highestUnlockedLevel: 395, coins: 300,
        }));
      });
      await page.goto(origin);
      const invoker = page.getByRole("button", { name: "스테이지", exact: true });
      const dialog = page.getByRole("dialog", { name: "스테이지" });
      const ranges = dialog.getByRole("combobox", { name: "스테이지 구간", exact: true });
      const stage1 = dialog.getByRole("button", { name: "스테이지 1", exact: true });
      await invoker.focus();
      await page.keyboard.press("Enter");
      assert.equal(await ranges.count(), 1, "a later replay must offer direct access to earlier unlocked stages");
      assert.match(await ranges.locator("option:checked").innerText(), /381.*400/, "open on the last-played range");
      assert.equal(await dialog.getByRole("button", { name: "스테이지 391", exact: true }).getAttribute("aria-current"), "true");
      assert(await dialog.getByRole("button", { name: "스테이지 396 · 미해금", exact: true }).isDisabled());
      await dialog.locator("h2, .stage-range label, .stage-range select, .stages").evaluateAll(nodes => {
        const sizes = nodes.map(node => parseFloat(getComputedStyle(node).fontSize));
        nodes.forEach((node, i) => node.style.fontSize = 2 * sizes[i] + "px");
      });
      assert(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1), "200% text fits horizontally");
      await ranges.focus();
      await ranges.press("Home");
      assert(await stage1.isVisible(), "Home in the range selector reveals stage 1 without entering another game");
      assert(await ranges.evaluate(node => node === document.activeElement), "switching ranges does not replace focused select");
      assert.match(await ranges.locator("option:checked").innerText(), /1.*20/);
      await page.keyboard.press("Escape");
      assert(await invoker.evaluate(node => node === document.activeElement));
      await page.keyboard.press("Enter");
      await ranges.focus();
      await ranges.press("Home");
      await page.keyboard.press("Tab");
      assert(await stage1.evaluate(node => node === document.activeElement), "keyboard can continue directly into the selected range");
      await page.keyboard.press("Enter");
      await page.getByRole("heading", { name: "Level 1", exact: true }).waitFor();
      await page.reload();
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("robot-flow.save.v2")));
      assert.equal(saved.lastLevel, 1);
      assert.equal(saved.highestUnlockedLevel, 395, "replaying stage 1 does not reset unlocked progress");
      assert.equal(saved.coins, 300, "browsing or starting a replay does not spend or award coins");
      await invoker.focus();
      await page.keyboard.press("Enter");
      assert.match(await ranges.locator("option:checked").innerText(), /1.*20/);
      assert.deepEqual(errors, []);
      assert.deepEqual(outside, []);
      console.log(`${width}: replay range 381–400 to stage 1 by keyboard, 200% text, locks and restored save`);
      await page.close();
    }
  } finally { await browser.close(); }
} finally { server.close(); }
