# LR Pick Flagger — redesign report

Branch `redesign/graphite-ui`, compared against `18883b5` on `fix/catalog-path`.
Scope: a visual and UX refresh. Features and data flow stay the same, except for the honesty fixes listed under "Behaviour changes".

## Benchmarks

**Method.** `ui/bench/bench.mjs` runs both builds in the installed Google Chrome through playwright-core.
- The viewport is 640×880, the same as the app window.
- Startup numbers are the median of 10 cold loads. The second startup column throttles the CPU 4×.
- WCAG 2.2 AA checks use axe-core 4.14 (`wcag2a/aa`, `wcag21aa`, `wcag22aa` and `best-practice`) in 6 states: idle, folder pick, running, result, error and history.
- Keyboard focus is checked by tabbing to each stop and comparing screenshots with and without focus.
- The old build is shown with the bridge's full-window CSS applied, which is how the app displays it.
- Dark theme throughout. Light-theme results for the new build are identical except where noted.

### Startup and runtime

| Metric | Before | After | Change |
|---|---:|---:|---:|
| Shipped HTML | 1,320 KB | 175 KB | −87% |
| JS parsed at launch | ≈4.4 MB (React dev, ReactDOM dev, Babel standalone, plus JSX compiled at runtime) | ≈165 KB (React prod, precompiled) | −96% |
| Time to usable UI, median | 257 ms | 26 ms | **9.9× faster** |
| Time to usable UI, 4× CPU throttle | 1,009 ms | 105 ms | 9.6× faster |
| Script execution | 68.8 ms | 6.9 ms | −90% |
| Script execution, 4× CPU throttle | 284 ms | 30 ms | −89% |
| JS heap after load | 10.6 MB | 2.7 MB | −75% |

### Accessibility (axe-core, summed over 6 states)

| Metric | Before | After |
|---|---:|---:|
| Violating nodes | 103 | **0** (dark and light) |
| Serious or critical nodes | 24 (22 contrast, 1 unnamed button, 1 scroll region not focusable) | **0** |
| Tab stops at idle | 4 | 7 (window buttons and Choose File… are now reachable) |
| Tab stops with no visible focus | 1 | 0 |
| Controls smaller than 24×24 px | 3 | 0 |
| Text smaller than 11 px | 3 (smallest 9 px) | 0 (smallest 11 px) |
| Live regions | 0 | Status region always present, plus `role=alert` on errors and `role=progressbar` while running |
| Animations still running with reduced motion on | 1 | 0 |

### Design-system consistency (rendered, idle / result state)

| Metric | Before | After |
|---|---:|---:|
| Distinct font sizes | 7 / 9 | 3 / 4 |
| Distinct colours | 16 / 20 | 12 / 15 |
| Distinct corner radii | 6 | 3 |
| Elements with inline `style` | 44 | 0 (styling comes from tokens in `ui/src/styles.css`) |
| DOM nodes | 77 | 70 |

The old source also had, as written in code:
- 12 font sizes
- 55 colour strings
- 6 hover effects implemented in JavaScript
- a count chip that stayed blue whatever accent colour was chosen

The new build uses:
- a 5-step type scale: 11, 12, 13, 15 and 20 px
- 4 radii: 4, 6 and 8 px, plus circles
- one set of colour tokens for each theme

Every text and background pairing the UI actually renders meets 4.5:1 or better: axe found 0 contrast failures in either theme. One token pairing fails: `--t3` on `--s3` is 4.35:1. A comment in `styles.css` marks it as not allowed, and the UI never renders it.

### Before and after

| State | Before | After |
|---|---|---|
| Picking a folder | ![](baseline-pick.png) | ![](redesign-pick.png) |
| Partial result | ![](baseline-result.png) | ![](redesign-result.png) |
| Catalog locked | ![](baseline-error.png) | ![](redesign-error.png) |
| History | ![](baseline-history.png) | ![](redesign-history.png) |

A light-theme screenshot is in `redesign-light-result.png`. The raw numbers are in `baseline.json`, `redesign.json` and `redesign-light.json`.

## What changed

### Visual
- **"Graphite Utility" direction**, from the ui-ux-pro-max consult:
  - neutral, untinted grays that sit next to Lightroom Classic without changing how you see colour
  - one blue accent
  - depth shown with lighter surfaces rather than shadows
- **Light and dark themes** follow the macOS appearance setting. Before, the app was dark only.
- **The hero block is gone.** It repeated the window title and cost about 90 px.

### Layout
- **A fixed bottom bar holds the single primary action**, on the right as on macOS.
  - The button label includes the count, e.g. "Flag 28 Picks".
  - ⌘↩ runs it.
  - A hint next to it says why the button is disabled, or reminds you to quit Lightroom.
- **While running and after a run, the inputs collapse into a two-row summary.** Before, the disabled 152 px text box pushed the results below the fold.
- **The run has two visible phases:** "Back up catalog" then "Flag picks n of N".

### States
- **A partial result shows a warning triangle**, not the green check, and **opens on the Not found tab** because that is the list you have to act on.
- **Zero matches** offers "Choose Another Folder", which keeps your list.
- **The catalog-locked error** is in plain language ("Lightroom Classic is open. Quit it, then try again. No picks were flagged."). The raw error is shown underneath.
- **Search errors are caught** and shown with a Retry button. Before, the spinner hung forever.
- **The folder list is a real radio group:** arrow keys work, the height is capped and it scrolls, and each row shows the parent path instead of the database id.
- **The paste note shows the parsed count and duplicates removed.** There is also a Choose File… button, and drop works anywhere in the window.

### Accessibility and keyboard
- History has `role=dialog`. Focus moves into it when it opens, Esc closes it, focus returns to the History button, and the page behind it is made inert.
- Tabs have `role=tab`, `aria-selected` and arrow-key movement.
- History rows use `aria-expanded`.
- Every icon button has a label.
- `:focus-visible` shows a 2 px ring.
- Reduced motion is respected.

### Build
- **The source is now in `ui/src`** (TypeScript and React 18).
- **`pnpm build` writes the same `LR Pick Flagger (standalone).html`**, so `build_webview.sh` and the py2app setup are unchanged.
- **Babel, the development builds of React and the base64 bundler are gone.**
- **The Tweaks dev panel is removed.** It was only reachable from the design tool.

### Behaviour changes
- **The Restore buttons are hidden.**
  - The old History "Restore" showed "Restored from …" but copied nothing.
  - The result panel's "Restore backup" called `alert('Would restore…')`.
  - The backend has no restore function, so both controls are hidden until one exists.
- **The hard-coded green "Ready" light is gone.** It never checked anything. That space now holds the catalog name and the "Lightroom must be closed" reminder.
- **The title-bar Reset button is gone.** It wiped everything in one click, even mid-run. "Clear" in step 1 and "Run Another" do the same job safely.
- **The history count badge is gone.**

## Python bridge (`LR_Pick_Flagger_webview.py`)

These are the minimal edits the new markup needs:
- **Window buttons** now use a single delegated click handler on `[data-lrpf-win]`. Before, the bridge polled every `[style]` element for 15 s and matched traffic-light colours.
- **Full-window CSS removed.** The structural rule `#root > div:first-child …` is gone; the UI fills the window by itself when `html[data-host="desktop"]` is set.
- **The real `backupName` from Python is passed through to history.** Before, the UI built a name from the JavaScript click time, which could point to a file that doesn't exist.
- **The bridge sets `window.__lrpfHostReady` and fires `lrpf:host-ready`** after it swaps in the real functions. Search and Flag stay disabled until then. That closes the window where clicking early would have run mock data inside the real app.
- **The window background is now `#1a1a1a`**, matching the UI, so there is no colour flash at launch.

## Verification run
- `pnpm typecheck` (tsc, strict): clean.
- `pnpm bench`: the numbers above, reproduced from the repo.
- `pnpm test:bridge`: 13/13 pass. It builds the HTML exactly as `_build_html()` does and simulates `window.pywebview.api`. It checks:
  - search and flag are gated until the host is ready
  - real search and flag calls are made
  - the real backupName reaches history and disk
  - the window buttons work
  - history comes from disk, not the seed data
  - the app fills a 1000 px window
- `pnpm test:keyboard`: 3/3 pass (⌘↩ runs; History moves focus in, Esc closes it, focus returns).

## Not verified, and follow-ups
- **Not yet run inside the real pywebview window (WKWebView).** Every measurement above is from Chrome. The CSS features used (`color-mix`, `:has`, `inert`) need Safari/WebKit 16.2 or later, which recent macOS has.
- **Restore backup:** needs a real `restore_backup()` in Python that checks Lightroom is closed, backs up the current catalog and copies the backup back. Then the UI needs a confirmation sheet.
- **Catalog status:** detect `<catalog>.lrcat.lock` (Lightroom is open) and a missing catalog, and show that in the bottom bar.
- **Native window chrome:** a transparent-title-bar NSWindow would give real traffic lights, double-click to zoom, and ⌘W/⌘M.
- **`easy_drag=True` makes the whole window a drag surface.** Check whether this interferes with selecting text in the paste box. I left it unchanged.
