// LR Pick Flagger UI benchmark (Chrome via playwright-core + axe-core).
// Usage: node bench/bench.mjs <html-file> <label> [--native-fill] [--scheme=dark|light]
//   Baseline: git show 18883b5:"LR Pick Flagger (standalone).html" > /tmp/baseline.html
//             node bench/bench.mjs /tmp/baseline.html baseline --native-fill
//   --native-fill  inject the pywebview bridge's full-window CSS (baseline only;
//                  mimics how the old UI is displayed inside the real app window)
// Writes results/<label>.json and prints a summary.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [, , htmlArg, label, ...flags] = process.argv;
if (!htmlArg || !label) throw new Error('usage: node bench.mjs <html> <label> [--native-fill]');
const NATIVE_FILL = flags.includes('--native-fill');
const SCHEME = (flags.find((f) => f.startsWith('--scheme=')) || '--scheme=dark').split('=')[1];
const URL = pathToFileURL(path.resolve(htmlArg)).href;
const AXE = fs.readFileSync(path.join(HERE, '..', 'node_modules/axe-core/axe.min.js'), 'utf8');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const VIEWPORT = { width: 640, height: 880 }; // pywebview window size
const RUNS = 10;
fs.mkdirSync(path.join(HERE, 'results'), { recursive: true });

const FILL_CSS =
  '#root > div:first-child { padding: 0 !important; display: block !important; }' +
  '#root > div:first-child > div:first-of-type {' +
  '  width: 100% !important; height: 100vh !important;' +
  '  border-radius: 0 !important; box-shadow: none !important; }';

const LIST = Array.from({ length: 28 }, (_, i) => `DSC_${4823 + i * 7}_LR_Edit.jpg`).join('\n');

const browser = await chromium.launch({ executablePath: CHROME, headless: true });

async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, colorScheme: SCHEME, ...opts });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('[pageerror]', e.message));
  return { ctx, page };
}

async function loadReady(page) {
  await page.goto(URL, { waitUntil: 'commit' });
  // App is "ready" when the paste textarea is rendered and visible.
  const t = await page.waitForFunction(() => {
    const ta = document.querySelector('#root textarea');
    return ta && ta.getBoundingClientRect().height > 0 ? performance.now() : null;
  }, null, { polling: 'raf', timeout: 30000 });
  const readyMs = await t.jsonValue();
  if (NATIVE_FILL) await page.addStyleTag({ content: FILL_CSS });
  await page.waitForTimeout(50);
  return readyMs;
}

// ── 1. Startup timing ────────────────────────────────────────────────────────
async function startup(cpuRate) {
  const times = [], heaps = [], scripts = [];
  for (let i = 0; i < RUNS; i++) {
    const { ctx, page } = await newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Performance.enable');
    if (cpuRate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
    times.push(await loadReady(page));
    const { metrics } = await cdp.send('Performance.getMetrics');
    const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    heaps.push(m.JSHeapUsedSize / 1048576);
    scripts.push(m.ScriptDuration * 1000);
    await ctx.close();
  }
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return +s[Math.floor(s.length / 2)].toFixed(1); };
  return { readyMsMedian: med(times), readyMsMin: +Math.min(...times).toFixed(1), readyMsMax: +Math.max(...times).toFixed(1),
           scriptMsMedian: med(scripts), heapMBMedian: med(heaps), runs: RUNS, cpuThrottle: cpuRate };
}

// ── State drivers (selectors work for old and new UI) ────────────────────────
const folderInput = (p) => p.locator('#root input:not([type=checkbox]):not([type=radio]):not([type=range])').first();
async function fillList(p) { await p.locator('#root textarea').first().fill(LIST); }
async function searchMulti(p) {
  await folderInput(p).fill('Tea Garden');
  await folderInput(p).press('Enter');
  await p.getByText('2025-08-04 Tea Garden Engagement', { exact: true }).first().waitFor();
}
async function pickFolder(p) { await p.getByText('2025-06-15 Tea Garden Wedding', { exact: true }).first().click(); }
const historyButton = (p) => p.locator('#root button[title="History"]').or(p.getByRole('button', { name: /history/i })).first();
const runButton = (p) => p.getByRole('button', { name: /flag/i }).first();
async function overrideFlag(p, mode) {
  await p.evaluate((mode) => {
    window.mockFlagPicks = async (files, id, _s, onProgress) => {
      const w = (ms) => new Promise((r) => setTimeout(r, ms));
      if (mode === 'error') { await w(100); throw new Error('database is locked\nMake sure Lightroom is closed before running.'); }
      if (mode === 'hang') { onProgress?.({ phase: 'flag', pct: 0.4, done: 11, total: files.length }); return new Promise(() => {}); }
      onProgress?.({ phase: 'flag', pct: 1, done: files.length, total: files.length });
      await w(50);
      return { matched: files.slice(0, files.length - 3), notFound: files.slice(-3) };
    };
  }, mode);
}
async function toResult(p, mode = 'ok') {
  await fillList(p); await searchMulti(p); await pickFolder(p);
  await overrideFlag(p, mode);
  await runButton(p).click();
}

// ── 2. axe-core per state ────────────────────────────────────────────────────
async function axe(p) {
  await p.addScriptTag({ content: AXE });
  return p.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, targets: v.nodes.slice(0, 5).map((n) => [n.target.join(' '), (n.any[0] || n.all[0] || n.none[0] || {}).message]) }));
  });
}

async function axeStates() {
  const out = {};
  const states = {
    idle: async () => {},
    folderPick: async (p) => { await fillList(p); await searchMulti(p); },
    running: async (p) => { await fillList(p); await searchMulti(p); await pickFolder(p); await overrideFlag(p, 'hang'); await runButton(p).click(); await p.waitForTimeout(300); },
    result: async (p) => { await toResult(p); await p.getByText(/flagged/i).first().waitFor(); await p.waitForTimeout(300); },
    error: async (p) => { await toResult(p, 'error'); await p.getByText(/database is locked/i).first().waitFor(); await p.waitForTimeout(300); },
    history: async (p) => { await historyButton(p).click(); await p.waitForTimeout(400); },
  };
  for (const [name, drive] of Object.entries(states)) {
    const { ctx, page } = await newPage();
    await loadReady(page);
    await drive(page);
    const v = await axe(page);
    out[name] = { violations: v.length, nodes: v.reduce((a, x) => a + x.nodes, 0),
                  seriousOrCritical: v.filter((x) => x.impact === 'serious' || x.impact === 'critical').reduce((a, x) => a + x.nodes, 0),
                  rules: v };
    await ctx.close();
  }
  return out;
}

// ── 3. DOM / design-system / a11y metrics ────────────────────────────────────
async function domMetrics(p) {
  return p.evaluate(() => {
    const root = document.getElementById('root');
    const all = [...root.querySelectorAll('*')];
    const visible = all.filter((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; });
    const nativeInteractive = (el) => el.matches('a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"]),[contenteditable="true"]');
    const pointerTop = visible.filter((el) => getComputedStyle(el).cursor === 'pointer' && !(el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer'));
    const pointerNotFocusable = pointerTop.filter((el) => !nativeInteractive(el) && !el.closest('button,a[href],[tabindex]:not([tabindex="-1"])'));
    const interactive = visible.filter((el) => nativeInteractive(el) && !el.disabled);
    const smallTargets = interactive.filter((el) => { const r = el.getBoundingClientRect(); return r.width < 24 || r.height < 24; });
    const unnamedButtons = interactive.filter((el) => el.tagName === 'BUTTON' && !(el.getAttribute('aria-label') || el.textContent.trim() || el.getAttribute('title') || el.getAttribute('aria-labelledby')));
    const textEls = visible.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
    const fs = textEls.map((el) => parseFloat(getComputedStyle(el).fontSize));
    const set = (arr) => new Set(arr).size;
    const colors = []; const radii = []; const sizes = [];
    visible.forEach((el) => {
      const cs = getComputedStyle(el);
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) { colors.push(cs.color); sizes.push(cs.fontSize); }
      if (cs.backgroundColor !== 'rgba(0, 0, 0, 0)') colors.push(cs.backgroundColor);
      if (cs.borderTopLeftRadius !== '0px') radii.push(cs.borderTopLeftRadius);
    });
    return {
      domNodes: document.querySelectorAll('*').length,
      inlineStyledEls: root.querySelectorAll('[style]').length,
      interactiveFocusable: interactive.length,
      pointerNotKeyboardFocusable: pointerNotFocusable.length,
      targetsUnder24px: smallTargets.length,
      unnamedButtons: unnamedButtons.length,
      textUnder11px: fs.filter((x) => x < 11).length,
      textUnder12px: fs.filter((x) => x < 12).length,
      minFontPx: Math.min(...fs),
      distinctFontSizes: set(sizes),
      distinctColors: set(colors),
      distinctRadii: set(radii),
      liveRegions: document.querySelectorAll('[aria-live],[role=status],[role=alert],[role=progressbar],[role=log]').length,
    };
  });
}

// Visible focus: Tab to each stop, screenshot its box focused vs. unfocused.
async function focusAudit(p) {
  await p.mouse.move(0, 0);
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  const stops = []; const seen = new Set();
  for (let i = 0; i < 40; i++) {
    await p.keyboard.press('Tab');
    await p.waitForTimeout(220);
    const info = await p.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || !document.getElementById('root').contains(el)) return null;
      if (!el.dataset.benchId) el.dataset.benchId = String(Math.random()).slice(2);
      const r = el.getBoundingClientRect();
      return { id: el.dataset.benchId, tag: el.tagName, name: (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || '').trim().slice(0, 40),
               box: { x: Math.max(0, r.x - 6), y: Math.max(0, r.y - 6), width: r.width + 12, height: r.height + 12 } };
    });
    if (!info) break;
    if (seen.has(info.id)) break;
    seen.add(info.id);
    const clip = { ...info.box, width: Math.min(info.box.width, 640 - info.box.x), height: Math.min(info.box.height, 880 - info.box.y) };
    if (clip.width <= 0 || clip.height <= 0) { stops.push({ ...info, visible: null }); continue; }
    const focused = await p.screenshot({ clip });
    await p.evaluate((id) => document.querySelector(`[data-bench-id="${id}"]`).blur(), info.id);
    await p.waitForTimeout(220);
    const unfocused = await p.screenshot({ clip });
    stops.push({ tag: info.tag, name: info.name, visible: !focused.equals(unfocused) });
    await p.evaluate((id) => document.querySelector(`[data-bench-id="${id}"]`).focus(), info.id);
    await p.waitForTimeout(50);
  }
  return { tabStops: stops.length, withoutVisibleFocus: stops.filter((s) => s.visible === false).length, stops };
}

async function reducedMotion() {
  const { ctx, page } = await newPage({ reducedMotion: 'reduce' });
  await loadReady(page);
  await fillList(page); await searchMulti(page); await pickFolder(page); await overrideFlag(page, 'hang'); await runButton(page).click();
  await page.waitForTimeout(300);
  const n = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
  await ctx.close();
  return { runningAnimationsWithReducedMotion: n };
}

const res = { label, scheme: SCHEME, file: htmlArg, htmlBytes: fs.statSync(htmlArg).size, date: new Date().toISOString() };
res.startup = await startup(1);
res.startupCpu4x = await startup(4);
res.axe = await axeStates();
{
  const { ctx, page } = await newPage();
  await loadReady(page);
  res.domIdle = await domMetrics(page);
  res.focusIdle = await focusAudit(page);
  await page.screenshot({ path: path.join(HERE, 'results', `${label}-idle.png`) });
  await ctx.close();
}
{
  const { ctx, page } = await newPage();
  await loadReady(page);
  await toResult(page); await page.getByText(/flagged/i).first().waitFor(); await page.waitForTimeout(400);
  res.domResult = await domMetrics(page);
  await page.screenshot({ path: path.join(HERE, 'results', `${label}-result.png`) });
  await ctx.close();
}
for (const [name, drive] of Object.entries({
  pick: async (p) => { await fillList(p); await searchMulti(p); },
  error: async (p) => { await toResult(p, 'error'); await p.getByText(/database is locked/i).first().waitFor(); },
  history: async (p) => { await historyButton(p).click(); },
})) {
  const { ctx, page } = await newPage();
  await loadReady(page); await drive(page); await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(HERE, 'results', `${label}-${name}.png`) });
  await ctx.close();
}
res.motion = await reducedMotion();
await browser.close();

fs.mkdirSync(path.join(HERE, 'results'), { recursive: true });
fs.writeFileSync(path.join(HERE, 'results', `${label}.json`), JSON.stringify(res, null, 2));
const ax = Object.entries(res.axe).map(([k, v]) => `${k}:${v.violations}/${v.nodes}`).join(' ');
console.log(JSON.stringify({
  htmlKB: (res.htmlBytes / 1024).toFixed(0), readyMs: res.startup.readyMsMedian, readyMs4x: res.startupCpu4x.readyMsMedian,
  scriptMs: res.startup.scriptMsMedian, heapMB: res.startup.heapMBMedian, axe: ax,
  ...res.domIdle, tabStops: res.focusIdle.tabStops, noVisibleFocus: res.focusIdle.withoutVisibleFocus, ...res.motion,
}, null, 1));
