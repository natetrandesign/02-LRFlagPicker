import { chromium } from 'playwright-core'; import { pathToFileURL } from 'node:url';
const FILE = process.argv[2];
if (!FILE) throw new Error('usage: node bridge-test.mjs <html-file>');
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const ctx = await b.newContext({ viewport: { width: 1000, height: 880 }, colorScheme: 'dark' });
await ctx.addInitScript(() => {
  window.__calls = [];
  let n = 0;
  const rec = (name, ...a) => window.__calls.push([name, ...a]);
  window.pywebview = { api: {
    search_folders: async (t) => { rec('search_folders', t); return JSON.stringify([{ id: 77, path: '/Users/x/Pictures/2025/2025-02-03 Real Wedding/' }]); },
    start_flag_picks: async (f, id) => { rec('start_flag_picks', JSON.parse(f).length, id); n = 0; return 'ok'; },
    get_progress: async () => { n++; return JSON.stringify(n < 3 ? { phase: 'flag', pct: n / 3, done: n, total: 3, done_final: false }
      : { phase: 'flag', done_final: true, matched: ['A_1', 'A_2'], notFound: ['A_3'], backupName: 'Cat_backup_20261127_101010.lrcat' }); },
    save_history: async (v) => { rec('save_history', JSON.parse(v).length, JSON.parse(v)[0]?.backupName); return 'ok'; },
    window_close: () => rec('window_close'), window_minimize: () => rec('window_minimize'), window_toggle_fullscreen: () => rec('window_toggle_fullscreen'),
  } };
});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(pathToFileURL(FILE).href); await p.waitForSelector('textarea');
const check = (label, ok, extra = '') => console.log(`${ok ? 'PASS' : 'FAIL'}  ${label} ${extra}`);
check('html[data-host=desktop]', await p.evaluate(() => document.documentElement.dataset.host === 'desktop'));
await p.locator('textarea').fill('A_1_LR_Edit.jpg A_2_LR_Edit.jpg A_3_LR_Edit.jpg'); await p.locator('#folder').fill('Real');
check('Search disabled before host ready', await p.getByRole('button', { name: 'Search' }).isDisabled());
check('Hint says connecting', (await p.locator('.hint').textContent()).includes('Connecting'));
check('History loaded from bridge (not seeded)', await p.evaluate(() => JSON.parse(localStorage.getItem('lr-pick-flagger:history')).map((r) => r.id).join()) === 'run-1');
await p.evaluate(() => window.dispatchEvent(new Event('pywebviewready')));
await p.waitForTimeout(100);
check('Search enabled after ready', await p.getByRole('button', { name: 'Search' }).isEnabled());
await p.locator('#folder').press('Enter');
await p.getByText('2025-02-03 Real Wedding', { exact: true }).waitFor();
check('Single match auto-selected', await p.locator('input[type=radio]').isChecked());
await p.getByRole('button', { name: /flag 3 picks/i }).click();
await p.getByRole('heading', { name: '2 of 3 flagged' }).waitFor({ timeout: 5000 });
check('Real backupName shown', (await p.locator('.catalog').textContent()).includes('Cat_backup_20261127_101010.lrcat'));
for (const k of ['close', 'minimize', 'fullscreen']) await p.locator(`[data-lrpf-win="${k}"]`).click();
await p.waitForTimeout(200);
const calls = await p.evaluate(() => window.__calls);
check('search_folders called', calls.some((c) => c[0] === 'search_folders' && c[1] === 'Real'));
check('start_flag_picks(3, "77")', calls.some((c) => c[0] === 'start_flag_picks' && c[1] === 3 && c[2] === '77'));
check('save_history with real backupName', calls.some((c) => c[0] === 'save_history' && c[1] === 2 && c[2] === 'Cat_backup_20261127_101010.lrcat'));
check('window buttons wired', ['window_close', 'window_minimize', 'window_toggle_fullscreen'].every((n) => calls.some((c) => c[0] === n)));
const box = await p.locator('.app').boundingBox();
check('fills window at 1000px (no framed preview)', box.width === 1000 && box.height === 880, JSON.stringify(box));
check('no page errors', errs.length === 0, errs.join('; '));
await b.close();
