// Close-up capture of an enemy type: node scripts/closeup.mjs <state> <out.png> [dist]
import { chromium } from '@playwright/test';
const [state = 'combat', out = 'artifacts/captures/closeup.png', dist = '4'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const logs = [];
page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
await page.goto('http://127.0.0.1:5188');
await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 20);
await page.evaluate((s) => window.__THREE_GAME_TEST_HOOKS__.setState(s), state);
await page.evaluate(() => window.__WAND_DEBUG__.godMode(true));
for (let i = 0; i < 10; i++) { await page.keyboard.press('KeyE'); await page.waitForTimeout(100); }
const es = await page.evaluate(() => window.__WAND_DEBUG__.enemies());
const t = es.find((e) => e.type !== 'obelisk') ?? es[0];
if (t) {
  await page.evaluate(([x, z, d]) => window.__WAND_DEBUG__.teleport(x, z + d), [t.x, t.z, Number(dist)]);
  await page.waitForTimeout(150);
  await page.evaluate(() => window.__WAND_DEBUG__.aimNearest());
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__WAND_DEBUG__.aimNearest());
}
await page.screenshot({ path: out });
console.log(JSON.stringify({ target: t, logs: logs.filter((l) => !l.includes('GPU stall')).slice(0, 8) }));
await browser.close();
