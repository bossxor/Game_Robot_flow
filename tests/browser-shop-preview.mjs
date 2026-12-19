// Optional ordinary virtual-coin shop regression; no external services.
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
      await page.goto(origin);
      const invoker = page.getByRole("button", { name: "아이템", exact: true });
      const shop = page.getByRole("dialog", { name: "아이템" });
      const balance = amount => shop.getByText(`보유 코인 ${amount}`, { exact: true });
      const shuffle = shop.getByRole("button", { name: "셔플 구매 · 80 코인", exact: true });
      const colors = shop.getByRole("button", { name: "컬러 제거 구매 · 200 코인", exact: true });
      const inventory = () => page.evaluate(() => {
        const save = JSON.parse(localStorage.getItem("robot-flow.save.v2"));
        return [save.coins, save.boosters.shuffle, save.boosters.colorClear];
      });
      await invoker.focus();
      await page.keyboard.press("Enter");
      const names = await shop.locator('[data-action="buy"]').evaluateAll(nodes => nodes.map(node => node.getAttribute("aria-label")));
      assert.equal(new Set(names).size, 4, 'four different items cannot have the same accessible “구매” name');
      assert(await balance(300).isVisible(), "balance is available in the shop");
      // Explicitly double the actual computed user text; real browser reflows the modal.
      await shop.locator("h2, .shop-coins, .store-item span, .store-item button").evaluateAll(nodes => {
        const sizes = nodes.map(node => parseFloat(getComputedStyle(node).fontSize));
        nodes.forEach((node, i) => node.style.fontSize = (2 * sizes[i]) + "px");
      });
      assert(await shop.evaluate(node => node.scrollWidth <= node.clientWidth + 1), "200% text fits horizontally");
      await shuffle.focus();
      await page.keyboard.down("Enter");
      await page.keyboard.down("Enter"); // Chromium marks repeat
      await page.keyboard.up("Enter");
      assert.deepEqual(await inventory(), [220, 4, 2]);
      assert(await balance(220).isVisible());
      assert(await shuffle.evaluate(node => node === document.activeElement), "successful purchase retains the same item focus");
      await page.keyboard.press("Enter");
      assert.deepEqual(await inventory(), [140, 5, 2], "a separate deliberate activation still buys once");
      await colors.focus();
      await page.keyboard.press("Enter");
      assert.deepEqual(await inventory(), [140, 5, 2], "insufficient virtual balance cannot change inventory");
      assert.match(await page.getByRole("status").innerText(), /부족/);
      await page.keyboard.press("Escape");
      assert(await invoker.evaluate(node => node === document.activeElement));
      assert.equal(await page.locator('.home .coins').innerText(), '◈ 140', 'home balance updates before a reload');
      await page.reload();
      await invoker.focus();
      await page.keyboard.press("Enter");
      assert(await balance(140).isVisible(), "persisted balance survives reload");
      assert.match(await shop.locator(".store-item").filter({ hasText: "셔플" }).innerText(), /5/);
      assert.deepEqual(errors, []);
      assert.deepEqual(outside, []);
      console.log(`${width}: unique shop names, 200% text, one held purchase, focus, insufficient funds, and reload`);
      await page.close();
    }
    // Simulate privacy mode becoming readable after startup. An unseen existing save must not be replaced.
    const denied = await browser.newPage({viewport:{width:320,height:568}});
    await denied.addInitScript(() => {
      const storage = localStorage; storage.setItem('robot-flow.save.v2','existing-progress');
      let first=true;
      Object.defineProperty(window, 'localStorage',{configurable:true,get(){
        if(first){first=false;throw new DOMException('blocked','SecurityError');}
        return storage;
      }});
    });
    await denied.goto(origin);
    await denied.getByRole('button',{name:'아이템',exact:true}).click();
    await denied.getByRole('button',{name:'셔플 구매 · 80 코인'}).click();
    assert(await denied.locator('#storage-warning').isVisible());
    assert.equal(await denied.evaluate(()=>localStorage.getItem('robot-flow.save.v2')), 'existing-progress');
    await denied.close();
  } finally { await browser.close(); }
} finally { server.close(); }
