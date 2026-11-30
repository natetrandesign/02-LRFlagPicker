import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CATALOG_NAME, HOST_READY_EVENT, backupNameFromTs, flagPicks, folderKeyword, folderName, hostIsReady,
  loadHistory, parentPath, parseFilenames, saveHistory, searchFolders,
  type FlagResult, type Folder, type Run,
} from './host';
import { FileTabs, Icon, OutcomeDisc, Spinner, outcomeOf } from './ui';
import { HistoryDrawer } from './history';

type Search =
  | { status: 'idle' } | { status: 'searching' }
  | { status: 'results'; matches: Folder[] } | { status: 'none'; term: string }
  | { status: 'error'; message: string };
type RunState = { phase: 'backup' | 'flag'; progress: number; done: number; total: number };
type Result = FlagResult & { folder: Folder; backupName: string };

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const isLocked = (msg: string) => /locked/i.test(msg);

export function App() {
  const [ready, setReady] = useState(hostIsReady);
  const [pasted, setPasted] = useState('');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<Search>({ status: 'idle' });
  const [folder, setFolder] = useState<Folder | null>(null);
  const [run, setRun] = useState<RunState | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<Run[]>(loadHistory);
  const [showHistory, setShowHistory] = useState(false);
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);
  const [announce, setAnnounce] = useState('');
  const [dragging, setDragging] = useState(false);

  const historyBtn = useRef<HTMLButtonElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLElement>(null);

  const { names, total } = useMemo(() => parseFilenames(pasted), [pasted]);
  const mode: 'edit' | 'running' | 'result' = run ? 'running' : result ? 'result' : 'edit';
  const canRun = ready && names.length > 0 && !!folder && mode === 'edit';

  useEffect(() => {
    if (ready) return;
    const on = () => setReady(true);
    window.addEventListener(HOST_READY_EVENT, on);
    if (hostIsReady()) setReady(true);
    return () => window.removeEventListener(HOST_READY_EVENT, on);
  }, [ready]);
  useEffect(() => { saveHistory(history); }, [history]);
  useEffect(() => {
    contentRef.current?.toggleAttribute('inert', showHistory);
    footerRef.current?.toggleAttribute('inert', showHistory);
  }, [showHistory]);

  const showToast = useCallback((text: string) => {
    const id = Date.now();
    setToast({ text, id });
    setTimeout(() => setToast((t) => (t && t.id === id ? null : t)), 4000);
  }, []);

  const reset = useCallback(() => {
    setPasted(''); setQuery(''); setSearch({ status: 'idle' }); setFolder(null);
    setRun(null); setResult(null); setError(null);
  }, []);

  const handleSearch = useCallback(async () => {
    const term = query.trim();
    if (!term || !ready) return;
    setSearch({ status: 'searching' }); setFolder(null);
    try {
      const found = await searchFolders(term);
      if (found.length === 0) {
        setSearch({ status: 'none', term });
        setAnnounce(`No folders match ${term}.`);
      } else {
        setSearch({ status: 'results', matches: found });
        if (found.length === 1) setFolder(found[0]);
        setAnnounce(found.length === 1 ? `Found ${folderName(found[0].path)}.` : `${found.length} folders match. Choose one.`);
      }
    } catch (e) {
      setSearch({ status: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }, [query, ready]);

  const handleRun = useCallback(async () => {
    if (!folder || names.length === 0 || run) return;
    setError(null);
    const ts = Date.now();
    setRun({ phase: 'backup', progress: 0, done: 0, total: names.length });
    setAnnounce('Backing up catalog.');
    try {
      const out = await flagPicks(names, folder.id, (p) => {
        setRun((prev) => {
          if (prev && prev.phase !== p.phase && p.phase === 'flag') setAnnounce('Flagging picks.');
          return { phase: p.phase, progress: p.pct, done: p.done ?? 0, total: p.total ?? names.length };
        });
      });
      const backupName = out.backupName ?? backupNameFromTs(ts);
      setRun(null);
      setResult({ ...out, folder, backupName });
      const n = out.matched.length + out.notFound.length;
      setAnnounce(out.matched.length === 0 ? 'No picks flagged.' : `${out.matched.length} of ${n} flagged.`);
      setHistory((prev) => [{
        id: 'run-' + ts, timestamp: ts, folder: { id: folder.id, path: folder.path },
        matched: out.matched, notFound: out.notFound, backupName,
      }, ...prev].slice(0, 50));
    } catch (e) {
      setRun(null);
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [folder, names, run]);

  const chooseAnotherFolder = useCallback(() => {
    setResult(null); setFolder(null);
    requestAnimationFrame(() => folderInput.current?.focus());
  }, []);

  const readFile = (file: File | undefined) => {
    if (!file) return;
    file.text().then(setPasted);
  };

  // Primary action for the bottom bar, per state.
  const primary = (() => {
    if (mode === 'running') return { label: 'Flagging…', onClick: undefined, busy: true };
    if (mode === 'result' && result) {
      return result.matched.length === 0
        ? { label: 'Choose Another Folder', onClick: chooseAnotherFolder }
        : { label: 'Run Another', onClick: reset };
    }
    if (error) return { label: 'Try Again', onClick: canRun ? handleRun : undefined };
    return { label: canRun ? `Flag ${plural(names.length, 'Pick')}` : 'Flag Picks', onClick: canRun ? handleRun : undefined };
  })();
  const hint = (() => {
    if (mode === 'running') return 'Keep Lightroom Classic closed until this finishes.';
    if (mode === 'result') return 'Catalog backup written before any change:';
    if (error && isLocked(error)) return 'Quit Lightroom Classic, then try again.';
    if (!ready) return 'Connecting to the Lightroom catalog…';
    if (names.length === 0) return 'Paste or drop a Pixieset filename list to start.';
    if (!folder) return 'Search for the shoot folder, then choose it.';
    return 'A catalog backup is written first. Lightroom must be closed.';
  })();

  // ⌘↩ runs the primary action; Esc closes History.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !showHistory && primary.onClick) {
        e.preventDefault(); primary.onClick();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const closeHistory = useCallback(() => {
    setShowHistory(false);
    requestAnimationFrame(() => historyBtn.current?.focus());
  }, []);

  const editable = mode === 'edit';

  return (
    <div className="app">
      <header className="titlebar">
        <div className="lights" aria-label="Window">
          {([['close', 'Close window', 'M4 4l6 6M10 4l-6 6'],
             ['minimize', 'Minimize window', 'M3.5 7h7'],
             ['fullscreen', 'Toggle full screen', 'M4.5 9.5V4.5h5M9.5 4.5v5h-5']] as const).map(([k, label, d]) => (
            <button key={k} type="button" className="light" data-lrpf-win={k} aria-label={label}>
              <i><svg width="8" height="8" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2"
                      strokeLinecap="round" aria-hidden="true"><path d={d} /></svg></i>
            </button>
          ))}
        </div>
        <h1>LR Pick Flagger</h1>
        <div className="end">
          <button ref={historyBtn} type="button" className="btn btn-ghost btn-icon" aria-label="History"
                  title="History" aria-expanded={showHistory} onClick={() => setShowHistory((v) => !v)}>
            <Icon name="clock" size={16} />
          </button>
        </div>
      </header>

      <main className="main"
            onDragOver={(e) => { if (editable) { e.preventDefault(); setDragging(true); } }}
            onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
            onDrop={(e) => { e.preventDefault(); setDragging(false); if (editable) readFile(e.dataTransfer.files?.[0]); }}>
        <div className="scroll" ref={contentRef} data-lrpf="content">
          {mode === 'edit' ? (
            <>
              <section className="step" data-lrpf="step-paste">
                <div className="step-head">
                  <span className={`badge${names.length ? ' done' : ''}`} aria-hidden="true">
                    {names.length ? <Icon name="check" size={12} /> : '1'}
                  </span>
                  <label htmlFor="paste">Pixieset list</label>
                  <span className="spacer" />
                  {pasted && <button type="button" className="btn btn-ghost" onClick={() => setPasted('')}>Clear</button>}
                  <button type="button" className="btn btn-secondary" onClick={() => fileInput.current?.click()}>
                    <Icon name="file" size={13} /> Choose File…
                  </button>
                </div>
                <div className="field paste">
                  <textarea id="paste" value={pasted} spellCheck={false} aria-describedby="paste-note"
                            onChange={(e) => setPasted(e.target.value)}
                            placeholder={'DSC_4823_LR_Edit.jpg\nDSC_4825_LR_Edit.jpg\n…'} />
                  {dragging && (
                    <div className="dropzone" aria-hidden="true">
                      <div><Icon name="drop" size={20} /><br />Drop .txt or .csv
                        {names.length > 0 && <small>Replaces {plural(names.length, 'filename')}</small>}
                      </div>
                    </div>
                  )}
                </div>
                <div className="note num" id="paste-note">
                  {names.length === 0
                    ? 'Paste the Lightroom copy list from Pixieset, or drop a .txt / .csv file.'
                    : `${plural(names.length, 'filename')}${total > names.length ? ` · ${plural(total - names.length, 'duplicate')} removed` : ''}`}
                </div>
              </section>

              <section className="step" data-lrpf="step-folder">
                <div className="step-head">
                  <span className={`badge${folder ? ' done' : ''}`} aria-hidden="true">
                    {folder ? <Icon name="check" size={12} /> : '2'}
                  </span>
                  <label htmlFor="folder">Shoot folder</label>
                </div>
                <div className="search">
                  <div className="field">
                    <Icon name="search" size={14} />
                    <input id="folder" ref={folderInput} type="text" value={query} autoComplete="off"
                           spellCheck={false} placeholder="Client, venue, or date — e.g. Tea Garden"
                           onChange={(e) => { setQuery(e.target.value); setSearch({ status: 'idle' }); setFolder(null); }}
                           onKeyDown={(e) => {
                             if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); handleSearch(); }
                           }} />
                  </div>
                  <button type="button" className="btn btn-secondary"
                          disabled={!query.trim() || !ready || search.status === 'searching'} onClick={handleSearch}>
                    {search.status === 'searching' && <Spinner size={12} />} Search
                  </button>
                </div>
                <FolderResults search={search} selected={folder} onPick={setFolder} onRetry={handleSearch} />
              </section>

              {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
            </>
          ) : (
            <>
              <div className="summary" aria-label="This run">
                <div><span className="k">Filenames</span><span className="v num">{plural(names.length, 'filename')}</span></div>
                <div>
                  <span className="k">Shoot folder</span>
                  <span className="v ellipsis" title={(result?.folder ?? folder)?.path}>
                    {folderName((result?.folder ?? folder)!.path)}
                  </span>
                </div>
              </div>
              {run && <RunCard run={run} />}
              {result && <ResultCard result={result} />}
            </>
          )}
        </div>

        {showHistory && (
          <HistoryDrawer history={history} onClose={closeHistory}
            onReuse={(r) => {
              setPasted([...r.matched, ...r.notFound].map((f) => f + '.jpg').join('\n'));
              setQuery(folderKeyword(r.folder.path));
              setFolder(r.folder); setSearch({ status: 'results', matches: [r.folder] });
              setResult(null); setError(null);
              closeHistory();
              showToast(`Loaded ${plural(r.matched.length + r.notFound.length, 'filename')} from ${folderName(r.folder.path)}`);
            }}
            onClear={() => {
              if (window.confirm('Clear all run history? This can’t be undone. Catalog backups on disk are not deleted.')) {
                setHistory([]);
              }
            }} />
        )}
        {toast && <div className="toast" key={toast.id}>{toast.text}</div>}
      </main>

      <footer ref={footerRef} className="actionbar" data-lrpf="actionbar">
        <div className="status">
          <span className="hint">{hint}</span>
          <span className="catalog">
            <Icon name="db" size={12} />
            <span>{mode === 'result' && result ? result.backupName : CATALOG_NAME}</span>
          </span>
        </div>
        <div className="buttons">
          {mode === 'result' && result?.matched.length === 0 && (
            <button type="button" className="btn btn-secondary btn-lg" onClick={reset}>Run Another</button>
          )}
          <button type="button" className="btn btn-primary btn-lg" data-lrpf="primary"
                  disabled={!primary.onClick} onClick={primary.onClick}
                  title={primary.onClick ? `${primary.label} (⌘↩)` : undefined}>
            {primary.busy ? <Spinner size={14} /> : mode === 'edit' && <Icon name="flag" size={14} />}
            {primary.label}
            {primary.onClick && <kbd aria-hidden="true">⌘↩</kbd>}
          </button>
        </div>
      </footer>

      <div className="sr-only" role="status" aria-live="polite">{announce}</div>
      <input ref={fileInput} type="file" accept=".txt,.csv,text/plain,text/csv" hidden
             onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

function FolderResults({ search, selected, onPick, onRetry }: {
  search: Search; selected: Folder | null; onPick: (f: Folder) => void; onRetry: () => void;
}) {
  switch (search.status) {
    case 'idle': return null;
    case 'searching':
      return <div className="feedback"><Spinner size={12} /> Searching catalog…</div>;
    case 'none':
      return (
        <div className="feedback"><Icon name="info" size={14} />
          No folders match “{search.term}”. Try part of the client or venue name.</div>
      );
    case 'error':
      return (
        <div className="feedback danger block" role="alert">
          <Icon name="x" size={14} />
          <span style={{ flex: 1 }}>Couldn’t search the catalog. <span className="mono">{search.message}</span></span>
          <button type="button" className="btn btn-secondary" onClick={onRetry}>Retry</button>
        </div>
      );
    case 'results': {
      const { matches } = search;
      return (
        <>
          {matches.length > 1 && (
            <div className="feedback num" id="folder-count">{matches.length} folders match. Choose one.</div>
          )}
          <div className="options" role="radiogroup" aria-labelledby={matches.length > 1 ? 'folder-count' : undefined}
               aria-label={matches.length > 1 ? undefined : 'Matching folder'}>
            {matches.map((m) => {
              const isSel = selected?.id === m.id;
              return (
                <label key={m.id} className={`opt${isSel ? ' selected' : ''}`} title={m.path}>
                  <input type="radio" name="folder" checked={isSel} onChange={() => onPick(m)} />
                  <span className="radio" aria-hidden="true" />
                  <span className="text">
                    <span className="name ellipsis">{folderName(m.path)}</span>
                    <span className="path ellipsis">{parentPath(m.path)}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </>
      );
    }
  }
}

function RunCard({ run }: { run: RunState }) {
  const pct = Math.round(run.progress * 100);
  const flagging = run.phase === 'flag';
  return (
    <div className="card" data-lrpf="run">
      <ol className="phases">
        <li className={flagging ? 'done' : 'active'}>
          <span className="icon">{flagging ? <Icon name="check" size={14} /> : <Spinner size={14} />}</span>
          Back up catalog
        </li>
        <li className={flagging ? 'active' : ''}>
          <span className="icon">{flagging ? <Spinner size={14} /> : <Icon name="flag" size={14} />}</span>
          Flag picks
          {flagging && <span className="num">{run.done} of {run.total}</span>}
        </li>
      </ol>
      <div className="bar" role="progressbar" aria-label={flagging ? 'Flagging picks' : 'Backing up catalog'}
           aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <i style={{ transform: `scaleX(${run.progress})` }} />
      </div>
    </div>
  );
}

function ResultCard({ result }: { result: Result }) {
  const { matched, notFound } = result;
  const n = matched.length + notFound.length;
  const outcome = outcomeOf(matched.length, notFound.length);
  const [tab, setTab] = useState<'matched' | 'notfound'>(notFound.length > 0 ? 'notfound' : 'matched');
  const where = folderName(result.folder.path);
  const head = outcome === 'ok' ? `${plural(matched.length, 'pick')} flagged`
    : outcome === 'warn' ? `${matched.length} of ${n} flagged` : 'No picks flagged';
  const sub = outcome === 'ok' ? 'Open Lightroom Classic and filter by Pick to check them.'
    : outcome === 'warn' ? `${plural(notFound.length, 'filename')} ${notFound.length === 1 ? 'wasn’t' : 'weren’t'} found in ${where}. The rest are flagged.`
    : `None of the ${plural(n, 'filename')} are in ${where}. Try another folder.`;
  return (
    <div className="card" data-lrpf="result">
      <div className="result-head">
        <OutcomeDisc outcome={outcome} />
        <div><h2 className="num">{head}</h2><p>{sub}</p></div>
      </div>
      <FileTabs idBase="result" matched={matched} notFound={notFound} tab={tab} onTab={setTab} />
    </div>
  );
}

function ErrorBanner({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  const locked = isLocked(message);
  return (
    <div className="alert" role="alert" data-lrpf="error">
      <span className="icon"><Icon name="warn" size={16} /></span>
      <div className="body">
        <strong>{locked ? 'Lightroom Classic is open' : 'Couldn’t flag picks'}</strong>
        <p>{locked ? 'The catalog is locked while Lightroom runs. Quit it, then try again. No picks were flagged.'
                   : 'Something went wrong while writing to the catalog. Details:'}</p>
        <pre>{message}</pre>
      </div>
      <button type="button" className="btn btn-ghost btn-icon" aria-label="Dismiss error" onClick={onDismiss}>
        <Icon name="x" size={14} />
      </button>
    </div>
  );
}
