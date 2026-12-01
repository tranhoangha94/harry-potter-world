// Bot playthrough of the whole quest line using real keyboard/mouse input.
import { chromium } from '@playwright/test';
const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto('http://127.0.0.1:5188');
await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 20);
const diag = () => page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
const dbg = (fn, ...a) => page.evaluate(([f, a]) => window.__WAND_DEBUG__[f](...a), [fn, a]);
const log = [];
async function skipDialogue() {
  for (let i = 0; i < 12; i++) {
    const d = await diag();
    if (d.game.state !== 'dialogue') return;
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(150);
  }
}
async function fight(untilFn, maxMs, spellCycle = ['Digit1']) {
  const t0 = Date.now();
  let i = 0;
  while (Date.now() - t0 < maxMs) {
    await skipDialogue();
    if (await untilFn()) return true;
    const a = await dbg('aimNearest');
    if (!a) { await page.waitForTimeout(200); continue; }
    if (a.dist > 22) { await page.keyboard.down('KeyW'); await page.waitForTimeout(250); await page.keyboard.up('KeyW'); }
    await page.keyboard.press(spellCycle[i++ % spellCycle.length]);
    await page.mouse.down(); await page.waitForTimeout(350); await page.mouse.up();
  }
  return false;
}
var ok = false;
const START = process.argv[2] ?? 'start';
if (START === 'start') { await page.click('#start-button'); } else { await page.evaluate((s) => window.__THREE_GAME_TEST_HOOKS__.setState(s), START); }
await page.waitForTimeout(500);
await dbg('godMode', true);
if (START === 'start') {
// stage 0
await dbg('teleport', 0, 2);
await page.waitForTimeout(300);
await page.keyboard.press('KeyE');
await page.waitForTimeout(300);
await skipDialogue();
log.push(['after talk', (await diag()).game.quest]);
await page.screenshot({ path: 'artifacts/captures/pt-1.png' });
// stage 1
ok = await fight(async () => (await diag()).game.quest === 'Rừng Cấm', 60000, ['Digit2', 'Digit1', 'Digit1']);
log.push(['stage1 done', ok, (await diag()).game]);
}
// stage 2
await dbg('teleport', 0, 80);
ok = await fight(async () => (await diag()).game.quest === 'Ba Cột Đá Hắc Ám', 60000, ['Digit3', 'Digit1', 'Digit2']);
if (!ok) {
  // pick up letter: walk over the item
  log.push(['stage2 fight state', (await diag()).game]);
}
for (let k = 0; k < 3 && (await diag()).game.quest === 'Rừng Cấm'; k++) {
  const items = await dbg('items');
  log.push(['items', items, await dbg('enemies')]);
  if (items[0]) await dbg('teleport', items[0].x + 1, items[0].z);
  await page.waitForTimeout(200);
  await page.keyboard.press('KeyE'); await page.waitForTimeout(200); await skipDialogue();
}
log.push(['stage2 done', ok, (await diag()).game]);
await page.screenshot({ path: 'artifacts/captures/pt-2.png' });
// stage 3
const sites = [[58, 88], [-62, -58], [-48, 82]];
for (const [x, z] of sites) {
  await dbg('teleport', x - 12, z);
  await fight(async () => false, 9000, ['Digit4', 'Digit1', 'Digit2', 'Digit1']);
}
await fight(async () => (await diag()).game.quest.startsWith('Nghi'), 30000, ['Digit4', 'Digit1']);
log.push(['stage3 done', (await diag()).game]);
// stage 4
await dbg('teleport', -80, 18);
await page.waitForTimeout(500);
await skipDialogue();
await dbg('setUlt', 100);
await page.keyboard.press('KeyR');
ok = await fight(async () => (await diag()).complete, 120000, ['Digit4', 'Digit1', 'Digit2', 'Digit3', 'Digit1']);
await page.screenshot({ path: 'artifacts/captures/pt-4.png' });
log.push(['boss done', ok, (await diag()).game, (await diag()).complete]);
// death/respawn test
await page.click('#continue-button').catch(() => {});
await dbg('godMode', false);
await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__.setState('combat'));
await dbg('teleport', 0, 36);
await page.waitForTimeout(12000);
const dd = await diag();
log.push(['death test', dd.game.state, dd.game.hp]);
await page.screenshot({ path: 'artifacts/captures/pt-death.png' });
if (dd.game.state === 'dead') {
  await page.click('#retry-button');
  await page.waitForTimeout(400);
  log.push(['after retry', (await diag()).game]);
}
console.log(JSON.stringify(log, null, 1));
console.log('ERRORS', JSON.stringify(errors.slice(0, 10)));
await browser.close();
