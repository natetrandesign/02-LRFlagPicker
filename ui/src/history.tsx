import { useEffect, useRef, useState } from 'react';
import { folderName, formatAbsolute, formatRelative, type Run } from './host';
import { FileTabs, Icon, OutcomeDisc, outcomeOf } from './ui';

// Note: the old UI had "Restore" buttons here that only showed a "Restored" toast.
// No restore exists in the Python backend, so the control is not shown until one does.

export function HistoryDrawer({ history, onClose, onReuse, onClear }: {
  history: Run[]; onClose: () => void; onReuse: (r: Run) => void; onClear: () => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(history[0]?.id ?? null);
  const backRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    backRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <section className="drawer" role="dialog" aria-modal="true" aria-labelledby="history-title" data-lrpf="history">
      <div className="drawer-head">
        <button ref={backRef} type="button" className="btn btn-ghost btn-icon" aria-label="Close history" onClick={onClose}>
          <Icon name="back" size={16} />
        </button>
        <h2 id="history-title">History</h2>
        <span className="count num">{history.length} {history.length === 1 ? 'run' : 'runs'}</span>
      </div>

      {history.length === 0 ? (
        <div className="drawer-list">
          <div className="empty">
            <div className="tile"><Icon name="clock" size={22} /></div>
            <h3>No runs yet</h3>
            <p>Each time you flag picks, the folder, filenames and catalog backup are logged here.</p>
            <button type="button" className="btn btn-secondary" onClick={onClose}>Back to Flagger</button>
          </div>
        </div>
      ) : (
        <>
          <div className="drawer-list">
            {history.map((r) => (
              <HistoryRow key={r.id} run={r} expanded={expanded === r.id}
                          onToggle={() => setExpanded(expanded === r.id ? null : r.id)}
                          onReuse={() => onReuse(r)} />
            ))}
          </div>
          <div className="drawer-foot">
            <button type="button" className="btn btn-ghost danger" onClick={onClear}>Clear History…</button>
          </div>
        </>
      )}
    </section>
  );
}

function HistoryRow({ run, expanded, onToggle, onReuse }: {
  run: Run; expanded: boolean; onToggle: () => void; onReuse: () => void;
}) {
  const [tab, setTab] = useState<'matched' | 'notfound'>('matched');
  const total = run.matched.length + run.notFound.length;
  const outcome = outcomeOf(run.matched.length, run.notFound.length);
  const ratio = total ? run.matched.length / total : 0;
  const bodyId = `run-${run.id}`;
  return (
    <article className="run">
      <button type="button" className="run-toggle" aria-expanded={expanded} aria-controls={bodyId} onClick={onToggle}>
        <OutcomeDisc outcome={outcome} size={14} />
        <span className="text">
          <span className="name ellipsis" style={{ display: 'block' }}>{folderName(run.folder.path)}</span>
          <span className="meta num" style={{ display: 'block' }}>
            <time dateTime={new Date(run.timestamp).toISOString()} title={formatAbsolute(run.timestamp)}>
              {formatRelative(run.timestamp)}
            </time>
            {' · '}{run.matched.length} of {total} flagged
          </span>
          <span className="minibar" aria-hidden="true" style={{ display: 'block' }}>
            <i style={{ transform: `scaleX(${ratio})`, background: `var(--${outcome})` }} />
          </span>
        </span>
        <span className="chev"><Icon name="chev" size={14} /></span>
      </button>
      {expanded && (
        <div className="run-body" id={bodyId}>
          <div className="path ellipsis" title={run.folder.path}>{run.folder.path}</div>
          <FileTabs idBase={bodyId} matched={run.matched} notFound={run.notFound} tab={tab} onTab={setTab} />
          <div className="run-foot">
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="k">Catalog backup</div>
              <div className="v ellipsis" title={run.backupName}>{run.backupName}</div>
            </div>
            <button type="button" className="btn btn-primary" onClick={onReuse}>Reuse List</button>
          </div>
        </div>
      )}
    </article>
  );
}
