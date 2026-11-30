// Host layer: talks to the Python backend inside the desktop app, or to mocks in a
// plain browser (design preview).
//
// Bridge contract (see _BRIDGE in LR_Pick_Flagger_webview.py):
//   - The bridge <script id="__pywebview_bridge"> is injected before this bundle.
//   - On `pywebviewready` it replaces window.mockSearchFolders / window.mockFlagPicks
//     with real implementations. We always call them through `window` at call time.
//   - History is mirrored to disk by the bridge's localStorage.setItem hook on HISTORY_KEY.
//   - Window buttons carry data-lrpf-win="close|minimize|fullscreen"; the bridge handles clicks.

export type Folder = { id: number; path: string };
export type Progress = { phase: 'backup' | 'flag'; pct: number; done?: number; total?: number };
export type FlagResult = { matched: string[]; notFound: string[]; backupName?: string };
export type Run = {
  id: string; timestamp: number; folder: Folder;
  matched: string[]; notFound: string[]; backupName: string;
};

declare global {
  interface Window {
    __lrpfHostReady?: boolean;
    mockSearchFolders: (term: string) => Promise<Folder[]>;
    mockFlagPicks: (files: string[], folderId: number, scenario: string,
                    onProgress?: (p: Progress) => void) => Promise<FlagResult>;
  }
}

export const IS_DESKTOP = !!document.getElementById('__pywebview_bridge');
document.documentElement.dataset.host = IS_DESKTOP ? 'desktop' : 'browser';

/** In the app, true only after the bridge has swapped in the real backend functions.
 *  The bridge sets window.__lrpfHostReady and fires `lrpf:host-ready` at that point. */
export const HOST_READY_EVENT = 'lrpf:host-ready';
export function hostIsReady(): boolean {
  return !IS_DESKTOP || window.__lrpfHostReady === true;
}

export const CATALOG_NAME = 'Lightroom Catalog-v13-v13-3.lrcat';

// ── Mocks (browser preview only; the bridge replaces them in the app) ─────────
const MOCK_CATALOG: Folder[] = [
  { id: 28471, path: '/Users/natha/Pictures/2025/2025-06-15 Tea Garden Wedding/' },
  { id: 28552, path: '/Users/natha/Pictures/2025/2025-05-22 Sarah Grad Session/' },
  { id: 28611, path: '/Users/natha/Pictures/2025/2025-08-04 Tea Garden Engagement/' },
  { id: 27332, path: '/Users/natha/Pictures/2025/2025-04-03 Patel Wedding/' },
  { id: 26120, path: '/Users/natha/Pictures/2024/2024-09-20 Chen Wedding/' },
  { id: 25018, path: '/Users/natha/Pictures/2024/2024-07-12 Park Wedding/' },
  { id: 24190, path: '/Users/natha/Pictures/2024/2024-04-10 Sarah Engagement/' },
  { id: 23055, path: '/Users/natha/Pictures/2024/2024-03-02 Lakeshore Family/' },
  { id: 22041, path: '/Users/natha/Pictures/2023/2023-11-18 Brooks Maternity/' },
];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

window.mockSearchFolders = async (term) => {
  await wait(550 + Math.random() * 350);
  const q = term.trim().toLowerCase();
  if (!q) return [];
  return MOCK_CATALOG.filter((f) => f.path.toLowerCase().includes(q));
};

window.mockFlagPicks = async (files, _folderId, _scenario, onProgress) => {
  onProgress?.({ phase: 'backup', pct: 0 });
  for (let i = 1; i <= 10; i++) { await wait(60); onProgress?.({ phase: 'backup', pct: i / 10 }); }
  const matched: string[] = []; const notFound: string[] = [];
  for (let i = 0; i < files.length; i++) {
    await wait(35 + Math.random() * 25);
    const f = files[i];
    const h = [...f].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    (h % 100 < 88 ? matched : notFound).push(f);
    onProgress?.({ phase: 'flag', pct: (i + 1) / files.length, done: i + 1, total: files.length });
  }
  return { matched, notFound };
};

export const searchFolders = (term: string) => window.mockSearchFolders(term);
export const flagPicks = (files: string[], id: number, onProgress: (p: Progress) => void) =>
  window.mockFlagPicks(files, id, 'normal', onProgress);

// ── Filename parsing (mirrors strip_suffix() + parse_filenames()) ─────────────
export function parseFilenames(raw: string): { names: string[]; total: number } {
  if (!raw.trim()) return { names: [], total: 0 };
  const out = new Set<string>(); let total = 0;
  for (let t of raw.trim().split(/[\s,\n\r]+/)) {
    t = t.trim().replace(/^["']|["']$/g, '');
    if (!t) continue;
    const root = t.replace(/\.[^.]+$/, '') || t;
    const cleaned = root.replace(/(_[A-Za-z]+){2}$/, '');
    if (cleaned) { out.add(cleaned); total++; }
  }
  return { names: [...out], total };
}

export function folderName(path: string): string {
  const parts = path.replace(/\/$/, '').split('/');
  return parts[parts.length - 1] || path;
}
export function parentPath(path: string): string {
  const parts = path.replace(/\/$/, '').split('/');
  return parts.slice(0, -1).join('/').replace(/^\/Users\/[^/]+/, '~') + '/';
}
/** "2025-06-15 Tea Garden Wedding" → "Tea Garden Wedding" (used to refill the search box). */
export function folderKeyword(path: string): string {
  return folderName(path).replace(/^\d{4}-\d{2}-\d{2}\s+/, '');
}

// ── History ──────────────────────────────────────────────────────────────────
export const HISTORY_KEY = 'lr-pick-flagger:history';

const fakeBatch = (prefix: string, start: number, n: number) =>
  Array.from({ length: n }, (_, i) => `${prefix}_${start + i}_LR_Edit`);

function seedHistory(): Run[] {
  const now = Date.now();
  return [
    { id: 'seed-1', timestamp: now - 36e5 * 2.4, folder: MOCK_CATALOG[1],
      matched: fakeBatch('DSC', 6201, 36), notFound: ['DSC_6214_LR_Edit', 'DSC_6238_LR_Edit'],
      backupName: 'Lightroom Catalog-v13-v13-3_backup_20260526_1411.lrcat' },
    { id: 'seed-2', timestamp: now - 36e5 * 26, folder: MOCK_CATALOG[0],
      matched: fakeBatch('DSC', 4823, 91), notFound: fakeBatch('DSC', 4914, 4),
      backupName: 'Lightroom Catalog-v13-v13-3_backup_20260525_0922.lrcat' },
    { id: 'seed-3', timestamp: now - 36e5 * 24 * 4.2, folder: MOCK_CATALOG[3],
      matched: fakeBatch('IMG', 7012, 58), notFound: [],
      backupName: 'Lightroom Catalog-v13-v13-3_backup_20260522_1837.lrcat' },
  ];
}

export function loadHistory(): Run[] {
  const raw = localStorage.getItem(HISTORY_KEY);
  if (raw !== null) {
    const v: unknown = JSON.parse(raw);
    if (Array.isArray(v)) return v as Run[];
  }
  // The desktop bridge always writes real history (possibly []) before we load.
  return IS_DESKTOP ? [] : seedHistory();
}
export function saveHistory(runs: Run[]) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(runs));
}

export function backupNameFromTs(ts: number): string {
  const d = new Date(ts); const p = (n: number) => String(n).padStart(2, '0');
  return `Lightroom Catalog-v13-v13-3_backup_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.lrcat`;
}

export function formatRelative(ts: number): string {
  const d = (Date.now() - ts) / 1000;
  if (d < 60) return 'Just now';
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`;
  if (d < 86400 * 6) return `${Math.floor(d / 86400)}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
export const formatAbsolute = (ts: number) =>
  new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
