// Headless playtest: walks states, fires spells, captures screenshots + fps.
import { chromium } from '@playwright/test';
const url = process.argv[2] ?? 'http://127.0.0.1:5188';
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=default', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(url);
await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 20, null, { timeout: 30000 });
const fps = async () => page.evaluate(async () => {
  const f0 = window.__THREE_GAME_DIAGNOSTICS__.frame; const t0 = performance.now();
  await new Promise((r) => setTimeout(r, 1500));
  return ((window.__THREE_GAME_DIAGNOSTICS__.frame - f0) * 1000) / (performance.now() - t0);
});
const diag = () => page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
const out = {};
await page.screenshot({ path: 'artifacts/captures/01-title.png' });
out.title = { fps: await fps() };
for (const [state, shots] of [['active-play', 1], ['combat', 3], ['forest', 2], ['obelisks', 2], ['boss', 3]]) {
  await page.evaluate((s) => window.__THREE_GAME_TEST_HOOKS__.setState(s), state);
  await page.waitForTimeout(600);
  // skip dialogues
  for (let i = 0; i < 8; i++) { if ((await diag()).game.state !== 'dialogue') break; await page.keyboard.press('KeyE'); await page.waitForTimeout(120); }
  if (state === 'forest' || state === 'obelisks' || state === 'boss') {
    await page.keyboard.down('KeyW'); await page.waitForTimeout(state === 'boss' ? 2500 : 4000); await page.keyboard.up('KeyW');
    for (let i = 0; i < 8; i++) { if ((await diag()).game.state !== 'dialogue') break; await page.keyboard.press('KeyE'); await page.waitForTimeout(120); }
  }
  for (let s = 0; s < shots; s++) {
    // cast a few spells
    await page.keyboard.press(`Digit${(s % 4) + 1}`);
    await page.mouse.move(640, 360);
    await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `artifacts/captures/${state}-${s}.png` });
  }
  const d = await diag();
  out[state] = { fps: await fps(), calls: d.renderer.calls, tris: d.renderer.triangles, game: d.game, pos: d.player.position };
}
console.log(JSON.stringify(out, null, 1));
console.log('ERRORS', JSON.stringify(errors.slice(0, 10)));
await browser.close();
