// Optional local-browser regression for keyboard use of the web preview (not Android).
// Run with Playwright installed or set PLAYWRIGHT_MODULE to a local module path.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = process.env.ROBO_TEST_BASE || fileURLToPath(new URL("../", import.meta.url));
const colors = ["red", "blue", "green"];
const tiny = {
  levelId: 1, name: "키보드 합성 작업", difficulty: 0, theme: 0, autoFinish: false,
  board: { width: 3, height: 3 }, slotCount: 3, revealDepth: 5, reward: 50,
  powerRobotChance: 0, megaRobot: { requiredGauge: 100, blockCount: 2 },
  blocks: colors.map((color, x) => ({ color, x, y: 0 })),
  containers: colors.map((color, i) => ({ color, id: i + 1, robotCount: 1, depth: 0, lane: i })),
};

const types = {
  html: "text/html", js: "text/javascript", css: "text/css",
  json: "application/json", svg: "image/svg+xml", png: "image/png",
};
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://127.0.0.1").pathname.slice(1) || "index.html";
  if (!/^(?:[\w.-]+\/)*[\w.-]+$/.test(path) || path.split("/").includes("..")) {
    return res.writeHead(400).end();
  }
  if (path === "public/construction-levels/level-01.json") {
    return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(tiny));
  }
  try {
    const data = await readFile(join(root, path));
    res.writeHead(200, { "Content-Type": types[path.split(".").pop()] || "application/octet-stream" }).end(data);
  } catch {
    res.writeHead(404).end();
  }
});

const browser = await chromium.launch(process.env.CHROMIUM_BIN
  ? { executablePath: process.env.CHROMIUM_BIN, args: ["--no-sandbox", "--disable-dev-shm-usage"] }
  : {});

try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + server.address().port;
  for (const width of [320, 390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: "reduce" });
    try {
      const page = await context.newPage();
      const outside = [];
      await page.route("**/*", route => {
        if (new URL(route.request().url()).origin === url) return route.continue();
        outside.push(route.request().url());
        return route.abort();
      });
      await page.goto(url);
      const focused = locator => locator.evaluate(node => document.activeElement === node);
      const settings = page.getByRole("button", { name: "설정", exact: true });
      await settings.focus();
      await page.keyboard.press("Enter");
      const settingsDialog = page.getByRole("dialog", { name: "설정" });
      await settingsDialog.waitFor();
      assert(await focused(settingsDialog.getByRole("button", { name: "닫기" })));
      await page.keyboard.press("Shift+Tab");
      assert(await focused(settingsDialog.getByRole("slider").last()));
      await page.keyboard.press("Escape");
      await settingsDialog.waitFor({ state: "hidden" });
      assert(await focused(settings), "Escape returns to the Settings button");

      await page.getByRole("button", { name: "플레이", exact: true }).focus();
      await page.keyboard.press("Space");
      const pause = page.getByRole("button", { name: "일시정지", exact: true });
      await pause.focus();
      await page.keyboard.press("Enter");
      const pauseDialog = page.getByRole("dialog", { name: "일시정지" });
      await pauseDialog.waitFor();
      await page.keyboard.press("Escape");
      await pauseDialog.waitFor({ state: "hidden" });
      assert(await focused(pause), "Escape returns to the Pause button");

      const first = page.locator("#queue button.front").first();
      await first.focus();
      for (let i = 0; i < 2; i += 1) {
        const selected = await page.locator("#queue button:focus-visible").getAttribute("data-id");
        await page.keyboard.press("Enter");
        assert.equal(await page.locator(`#queue [data-id="${selected}"]`).count(), 0);
      }
      assert.equal(await page.locator("#queue button:focus-visible").count(), 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.deepEqual(outside, []);
      console.log(width, "Settings/Pause focus restored; two keyboard queue moves with visible focus");
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
