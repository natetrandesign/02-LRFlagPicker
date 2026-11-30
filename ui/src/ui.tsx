import type { ReactNode } from 'react';

type IconName = 'check' | 'x' | 'warn' | 'info' | 'flag' | 'search' | 'clock' | 'back'
  | 'chev' | 'file' | 'db' | 'drop';

const PATHS: Record<IconName, ReactNode> = {
  check: <path d="M3 7.5 6 10.5 11 4" />,
  x: <path d="M3.5 3.5 10.5 10.5M10.5 3.5 3.5 10.5" />,
  warn: <><path d="M7 1.8 12.6 11.6H1.4Z" /><path d="M7 5.4V8.2M7 10.1V10.1" /></>,
  info: <><circle cx="7" cy="7" r="5.5" /><path d="M7 6.4V10M7 4.3V4.3" /></>,
  flag: <path d="M3 12.5V1.8M3 1.8H10.5L9.3 4.6 10.5 7.4H3" />,
  search: <><circle cx="6" cy="6" r="4.2" /><path d="M9.2 9.2 12.5 12.5" /></>,
  clock: <><circle cx="7" cy="7" r="5.5" /><path d="M7 4.2V7L9 8.4" /></>,
  back: <path d="M8.8 2.5 4.3 7 8.8 11.5" />,
  chev: <path d="M5 2.5 9.5 7 5 11.5" />,
  file: <><path d="M3.5 1.5H8.5L11 4V12.5H3.5Z" /><path d="M8.5 1.5V4H11" /></>,
  db: <><ellipse cx="7" cy="3.5" rx="4.5" ry="1.8" /><path d="M2.5 3.5V10.5C2.5 11.5 4.5 12.3 7 12.3S11.5 11.5 11.5 10.5V3.5M2.5 7C2.5 8 4.5 8.8 7 8.8S11.5 8 11.5 7" /></>,
  drop: <path d="M7 9.5V2M7 2 4 5M7 2 10 5M2 12H12" />,
};

export function Icon({ name, size = 14 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor"
         strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}

export function Spinner({ size = 14 }: { size?: number }) {
  return (
    <svg className="spin" width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity=".25" strokeWidth="2" />
      <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export type Outcome = 'ok' | 'warn' | 'danger';
export function outcomeOf(matched: number, notFound: number): Outcome {
  if (matched === 0) return 'danger';
  return notFound === 0 ? 'ok' : 'warn';
}
export function OutcomeDisc({ outcome, size = 16 }: { outcome: Outcome; size?: number }) {
  const icon: IconName = outcome === 'ok' ? 'check' : outcome === 'warn' ? 'warn' : 'x';
  return <span className={`disc ${outcome}`} aria-hidden="true"><Icon name={icon} size={size} /></span>;
}

/** Matched / Not found tabs + filename chips. Used by the result card and history rows. */
export function FileTabs({ idBase, matched, notFound, tab, onTab }: {
  idBase: string; matched: string[]; notFound: string[];
  tab: 'matched' | 'notfound'; onTab: (t: 'matched' | 'notfound') => void;
}) {
  const list = tab === 'matched' ? matched : notFound;
  const tabs = [
    { key: 'matched' as const, label: 'Matched', count: matched.length, icon: 'check' as const, tone: 'ok' },
    { key: 'notfound' as const, label: 'Not found', count: notFound.length, icon: 'x' as const, tone: 'danger' },
  ];
  return (
    <>
      <div className="tabs" role="tablist" aria-label="Filenames">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" id={`${idBase}-tab-${t.key}`}
                  aria-selected={tab === t.key} aria-controls={`${idBase}-panel`}
                  tabIndex={tab === t.key ? 0 : -1} className="tab"
                  onClick={() => onTab(t.key)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                      const next = t.key === 'matched' ? 'notfound' : 'matched';
                      onTab(next);
                      document.getElementById(`${idBase}-tab-${next}`)?.focus();
                    }
                  }}>
            <span className={t.tone}><Icon name={t.icon} size={12} /></span>
            {t.label} <span className="num">{t.count}</span>
          </button>
        ))}
      </div>
      <div className="chips" role="tabpanel" id={`${idBase}-panel`} tabIndex={0}
           aria-labelledby={`${idBase}-tab-${tab}`}>
        {list.length === 0 ? (
          <div className="empty-line">
            {tab === 'matched' ? 'No filenames matched.' : 'Every filename was found.'}
          </div>
        ) : list.map((f) => (
          <span key={f} className={`chip ${tab === 'matched' ? 'ok' : 'danger'}`}>{f}</span>
        ))}
      </div>
    </>
  );
}
