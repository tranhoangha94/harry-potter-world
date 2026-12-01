import { chromium } from '@playwright/test';
const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://127.0.0.1:5188');
await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 20);
const diag = () => page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
const dbg = (f, ...a) => page.evaluate(([f, a]) => window.__WAND_DEBUG__[f](...a), [f, a]);
await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__.setState('boss'));
await dbg('godMode', true);
const t0 = Date.now(); let shots = 0, phases = [];
while (Date.now() - t0 < 150000) {
  const d = await diag();
  if (d.complete || d.game.state === 'victory') break;
  if (d.game.state === 'dialogue') { await page.keyboard.press('KeyE'); await page.waitForTimeout(120); continue; }
  const a = await dbg('aimNearest');
  if (!a) { await page.keyboard.down('KeyW'); await page.waitForTimeout(300); await page.keyboard.up('KeyW'); continue; }
  if (a.type === 'boss' && !phases.includes(a.hp < 730 ? (a.hp < 370 ? 2 : 1) : 0)) phases.push(a.hp < 730 ? (a.hp < 370 ? 2 : 1) : 0);
  await page.keyboard.press(['Digit4', 'Digit1', 'Digit2', 'Digit1'][shots++ % 4]);
  await page.mouse.down(); await page.waitForTimeout(400); await page.mouse.up();
  if (shots === 40) await page.screenshot({ path: 'artifacts/captures/boss-mid.png' });
}
const d = await diag();
await page.screenshot({ path: 'artifacts/captures/victory.png' });
console.log(JSON.stringify({ secs: (Date.now() - t0) / 1000, shots, phases, state: d.game.state, complete: d.complete, errors }));
await browser.close();
