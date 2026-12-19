// Optional Chromium regression for the browser-only Color Clear control.
// Install Playwright separately or set PLAYWRIGHT_MODULE to a local path.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.ROBO_TEST_BASE || fileURLToPath(new URL("../", import.meta.url));
const widthList = (process.env.ROBO_TEST_WIDTHS || "320,390,1440").split(",").map(Number);
const colors = ["red", "blue", "green"];
const fixture = {
  levelId: 1, name: "합성 색상 블록", difficulty: 0, theme: 0, autoFinish: false,
  board: { width: 3, height: 3 }, slotCount: 3, revealDepth: 5, reward: 50,
  powerRobotChance: 0, megaRobot: { requiredGauge: 100, blockCount: 2 },
  blocks: colors.map((color, x) => ({ x, y: 1, color })),
  containers: colors.map((color, lane) => ({ color, id: lane + 1, depth: 0, lane, robotCount: 1 })),
};

const types = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", png: "image/png" };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://127.0.0.1").pathname.slice(1) || "index.html";
  if (!/^(?:[\w.-]+\/)*[\w.-]+$/.test(path) || path.split("/").includes("..")) {
    return res.writeHead(400).end();
  }
  if (path === "public/construction-levels/level-01.json") {
    return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(fixture));
  }
  try {
    const data = await readFile(join(base, path));
    res.writeHead(200, { "Content-Type": types[path.split(".").pop()] || "application/octet-stream" }).end(data);
  } catch {
    res.writeHead(404).end();
  }
});

try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + server.address().port;
  for (const width of widthList) {
    const browser = await chromium.launch(process.env.CHROMIUM_BIN
      ? { executablePath: process.env.CHROMIUM_BIN, args: ["--no-sandbox", "--disable-dev-shm-usage"] }
      : {});
    try {
      const page = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: "reduce" });
      const errors = [], outside = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/*", route => {
        if (new URL(route.request().url()).origin === url) return route.continue();
        outside.push(route.request().url());
        return route.abort();
      });
      await page.clock.install();
      await page.goto(url);
      const inventory = async () => {
        const save = await page.evaluate(() => JSON.parse(localStorage.getItem("robot-flow.save.v2")));
        return [save.coins, save.boosters.colorClear];
      };
      await page.getByRole("button", { name: "아이템", exact: true }).click();
      const shop = page.getByRole("dialog", { name: "아이템" });
      await shop.locator(".store-item").filter({ hasText: "컬러 제거" }).getByRole("button", { name: "구매" }).click();
      assert.deepEqual(await inventory(), [100, 3], "one ordinary purchase costs 200 game coins");
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "플레이", exact: true }).click();
      const item = page.getByRole("button", { name: "컬러 제거", exact: true });
      const dialog = page.getByRole("dialog", { name: "제거할 색 선택" });
      assert.equal(await dialog.count(), 0);
      await item.focus();
      await page.keyboard.press("Enter");
      await dialog.waitFor();
      const instructions = dialog.getByText("아이템 1개", { exact: false });
      await page.clock.runFor(2800);
      assert(await instructions.isVisible(), "keyboard instructions remain visible");
      assert.equal(await dialog.locator('[data-action="color"]').count(), 3);
      await page.keyboard.press("Escape");
      assert(await item.evaluate(node => node === document.activeElement));
      assert.deepEqual(await inventory(), [100, 3], "Escape before selecting does not spend coins or items");

      await page.keyboard.press("Enter");
      await dialog.getByRole("button", { name: "판에서 직접 고르기" }).click();
      assert.equal(await page.locator("#board.clear-target").count(), 1);
      await page.clock.runFor(2800);
      assert.match(await page.locator("#toast.show").innerText(), /Esc로 취소/);
      await page.keyboard.press("Escape");
      assert.equal(await page.locator("#board.clear-target").count(), 0);
      assert.equal(await page.locator("#toast.show").count(), 0);
      assert.deepEqual(await inventory(), [100, 3], "cancel on the board is also free");

      await item.focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      assert.equal(await dialog.locator('[data-action="color"]:focus-visible').count(), 1);
      await page.keyboard.press("Enter");
      await dialog.waitFor({ state: "hidden" });
      assert.deepEqual(await inventory(), [100, 2], "choosing one named color uses one item only");
      assert(await item.evaluate(node => node === document.activeElement));
      await page.keyboard.press("Enter");
      assert.equal(await dialog.count(), 0);
      assert.match(await page.locator("#toast.show").innerText(), /이미 컬러 제거/);
      assert.deepEqual(await inventory(), [100, 2], "the once-per-stage limit does not charge again");

      await page.getByRole("button", { name: "일시정지", exact: true }).click();
      await page.getByRole("button", { name: "다시 시작", exact: true }).click();
      await item.click();
      await dialog.getByRole("button", { name: "판에서 직접 고르기" }).click();
      await page.clock.runFor(1000);
      const board = page.locator("#board.clear-target");
      // The synthetic blue block is at the center of a 3×3 board, so zoom
      // around the board center leaves the click target fixed.
      const bounds = await board.boundingBox();
      const boardWidth = Math.min(bounds.width * .762, Math.max(60, (bounds.height - 8 - 25 * bounds.width / 384) / 1.125));
      await board.click({ position: { x: bounds.width / 2, y: 8 + boardWidth * (.09 + .875 / 2) } });
      assert.equal(await board.count(), 0);
      assert.deepEqual(await inventory(), [100, 1], "direct board click still spends exactly one item and no coins");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.deepEqual(outside, []);
      assert.deepEqual(errors, []);
      console.log(width, "armed-only palette, free cancel, persistent board hint, one keyboard or board use per attempt, no extra charges");
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
