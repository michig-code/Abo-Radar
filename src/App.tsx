import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { KnownService, Status, Sub } from './types';
import { CATEGORIES, KNOWN_SERVICES, categoryOf } from './data/services';
import {
  addDays, allCharges, buckets, cycleInfo, eur, fmtDate, fmtShort, isActive, monthly,
  nextCharge, parse, runRate, today, uid, ymd, type Period,
} from './lib/calc';
import { store } from './lib/store';
import { Bars } from './components/Bars';
import { SubForm } from './components/SubForm';
import { Devices } from './components/Devices';
import { AiSettingsCard } from './components/AiSettings';

type View = 'uebersicht' | 'abos' | 'statistik' | 'einstellungen';
const VIEWS: { id: View; label: string; short: string; icon: string }[] = [
  { id: 'uebersicht', label: 'Übersicht', short: 'Übersicht', icon: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 12l6-6M12 12a0 0 0 0 0 0 0' },
  { id: 'abos', label: 'Abos', short: 'Abos', icon: 'M4 6h16M4 12h16M4 18h10' },
  { id: 'statistik', label: 'Statistik', short: 'Statistik', icon: 'M5 20V11M12 20V4M19 20v-7' },
  { id: 'einstellungen', label: 'Einstellungen', short: 'Mehr', icon: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1' },
];

const readHash = (): { view: View; pair: string } => {
  const h = location.hash.slice(1);
  if (h === 'geraete') return { view: 'einstellungen', pair: '' };
  if (h.startsWith('pair=')) return { view: 'einstellungen', pair: h.slice(5) };
  return { view: (VIEWS.find((v) => v.id === h)?.id ?? 'uebersicht') as View, pair: '' };
};

const useStore = () => {
  useSyncExternalStore((cb) => store.on(cb), () => store.subs);
  useSyncExternalStore((cb) => store.on(cb), () => store.sync);
  return store;
};

const blank = (): Sub => ({
  id: uid(), name: '', amount: 0, cycle: 'month', start: ymd(today()),
  category: 'sonstiges', status: 'active', updatedAt: 0,
});

const STATUS: Record<Status, string> = { active: 'Aktiv', paused: 'Pausiert', cancelled: 'Gekündigt' };

export default function App() {
  const st = useStore();
  const subs = st.list();
  const [{ view, pair }, setRoute] = useState(readHash);
  const [edit, setEdit] = useState<Sub | null>(null);
  const [toast, setToast] = useState<{ m: string; undo?: () => void } | null>(null);

  useEffect(() => {
    const f = () => setRoute(readHash());
    window.addEventListener('hashchange', f);
    void store.syncNow();
    return () => window.removeEventListener('hashchange', f);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const go = (v: View) => {
    location.hash = v;
  };

  const save = (s: Sub) => {
    store.save(s);
    setEdit(null);
    setToast({ m: `„${s.name}“ gespeichert.` });
  };
  const del = (s: Sub) => {
    store.remove(s.id);
    setToast({ m: `„${s.name}“ gelöscht.`, undo: () => store.restore(s) });
  };
  const setStatus = (s: Sub, status: Status) => {
    const t = ymd(today());
    const prev = { ...s };
    let next: Sub = { ...s, status };
    const pauses = [...(s.pauses || [])];
    if (s.status === 'paused' && pauses.length && !pauses[pauses.length - 1].to)
      pauses[pauses.length - 1] = { ...pauses[pauses.length - 1], to: ymd(addDays(today(), -1)) };
    if (status === 'paused') pauses.push({ from: t });
    next = { ...next, pauses, end: status === 'cancelled' ? t : undefined };
    store.save(next);
    setToast({
      m: status === 'cancelled' ? `„${s.name}“ als gekündigt markiert.` : status === 'paused' ? `„${s.name}“ pausiert.` : `„${s.name}“ läuft wieder.`,
      undo: () => store.save(prev),
    });
  };
  const fromService = (k: KnownService) =>
    setEdit({ ...blank(), name: k.name, amount: k.amount, cycle: k.cycle, category: k.category });

  return (
    <div className="app">
      <header className="top">
        <a className="brand" href="#uebersicht" aria-label="Abo-Radar, zur Übersicht">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="32" height="32" />
          <span>Abo-Radar</span>
        </a>
        <SyncChip onClick={() => go('einstellungen')} />
        <button className="primary add" onClick={() => setEdit(blank())}>+ Abo</button>
      </header>
      <nav className="tabs" aria-label="Bereiche">
        {VIEWS.map((v) => (
          <a key={v.id} href={`#${v.id}`} aria-current={view === v.id ? 'page' : undefined} aria-label={v.label}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={v.icon} /></svg>
            <span className="long">{v.label}</span>
            <span className="short">{v.short}</span>
          </a>
        ))}
      </nav>

      <main key={view} className="view">
        {view === 'uebersicht' && <Overview subs={subs} onAdd={() => go('abos')} onEdit={setEdit} />}
        {view === 'abos' && (
          <Abos subs={subs} onEdit={setEdit} onDelete={del} onStatus={setStatus} onService={fromService} onNew={() => setEdit(blank())} />
        )}
        {view === 'statistik' && <Stats subs={subs} />}
        {view === 'einstellungen' && (
          <>
            <Devices initialCode={pair} paired={!!st.token} />
            <div className="grid2"><AiSettingsCard synced={!!st.token} /></div>
            <p className="muted small build">Version {__BUILD__} UTC</p>
          </>
        )}
      </main>

      {edit && <SubForm key={edit.id} initial={edit} onSave={save} onClose={() => setEdit(null)} />}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.m}</span>
          {toast.undo && (
            <button onClick={() => { toast.undo!(); setToast(null); }}>Rückgängig</button>
          )}
        </div>
      )}
    </div>
  );
}

function SyncChip({ onClick }: { onClick: () => void }) {
  const st = useStore();
  const txt: Record<typeof st.sync, string> = {
    local: 'Nur dieses Gerät',
    unpaired: 'Nicht verbunden',
    syncing: 'Gleicht ab …',
    ok: 'Synchron',
    offline: 'Offline',
    error: 'Sync-Fehler',
  };
  return (
    <button className={`chip s-${st.sync}`} onClick={onClick} title="Geräte verbinden">
      <span className="dot" />
      <span className="ctext">{txt[st.sync]}</span>
    </button>
  );
}

// ---------------- Übersicht ----------------
function Overview({ subs, onAdd, onEdit }: { subs: Sub[]; onAdd: () => void; onEdit: (s: Sub) => void }) {
  const rate = runRate(subs);
  const months = useMemo(() => buckets(subs, 'month', 12), [subs]);
  const t = today();
  const upcoming = useMemo(() => allCharges(subs.filter(isActive), t, addDays(t, 30)), [subs]);
  const active = subs.filter(isActive);
  const thisMonth = months[months.length - 1];

  if (!subs.length) {
    return (
      <section className="empty">
        <Radar />
        <h1>Finde heraus, was dich deine Abos wirklich kosten.</h1>
        <p>Trage deine Abos ein oder wähle sie aus der Liste bekannter Dienste. Abo-Radar zeigt dir, was pro Tag, Woche und Monat abgebucht wird und was als Nächstes fällig ist.</p>
        <button className="primary big" onClick={onAdd}>Abos hinzufügen</button>
      </section>
    );
  }

  return (
    <>
      <section className="hero">
        <div className="figs">
          <p className="kicker">Deine Abos kosten dich</p>
          <div className="huge">{eur(rate.month)}<small> im Monat</small></div>
          <dl className="trio">
            <div><dt>pro Tag</dt><dd>{eur(rate.day)}</dd></div>
            <div><dt>pro Woche</dt><dd>{eur(rate.week)}</dd></div>
            <div><dt>pro Jahr</dt><dd>{eur(rate.year)}</dd></div>
          </dl>
          <p className="muted">{active.length} aktive {active.length === 1 ? 'Abo' : 'Abos'} · im {thisMonth.long} bisher {eur(thisMonth.paid)} abgebucht{thisMonth.planned ? `, ${eur(thisMonth.planned)} folgen noch` : ''}</p>
        </div>
        <div className="chart">
          <h2>Abbuchungen der letzten 12 Monate</h2>
          <Bars data={months} />
          <p className="legend"><span className="sw paid" /> abgebucht <span className="sw plan" /> noch geplant</p>
        </div>
      </section>

      <div className="grid2">
        <section className="card">
          <h2>Nächste Abbuchungen <span className="muted">· 30 Tage</span></h2>
          {upcoming.length === 0 ? (
            <p className="muted">In den nächsten 30 Tagen wird nichts abgebucht.</p>
          ) : (
            <>
              <ul className="upcoming">
                {upcoming.map((c, i) => {
                  const days = Math.round((+c.date - +t) / 864e5);
                  return (
                    <li key={c.sub.id + i}>
                      <button className="linkrow" onClick={() => onEdit(c.sub)}>
                        <span className="when">{days === 0 ? 'heute' : days === 1 ? 'morgen' : fmtShort(c.date)}</span>
                        <span className="name"><i style={{ background: categoryOf(c.sub.category).color }} />{c.sub.name}</span>
                        <span className="amt">{eur(c.amount)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="total">Summe <b>{eur(upcoming.reduce((a, c) => a + c.amount, 0))}</b></p>
            </>
          )}
        </section>
        <section className="card">
          <h2>Nach Kategorie <span className="muted">· pro Monat</span></h2>
          <CategoryBars items={active.map((s) => ({ cat: s.category, v: monthly(s) }))} />
        </section>
      </div>
    </>
  );
}

function CategoryBars({ items }: { items: { cat: Sub['category']; v: number }[] }) {
  const sums = CATEGORIES.map((c) => ({ c, v: items.filter((i) => i.cat === c.id).reduce((a, i) => a + i.v, 0) }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v);
  const total = sums.reduce((a, x) => a + x.v, 0);
  if (!sums.length) return <p className="muted">Keine Ausgaben in diesem Zeitraum.</p>;
  const max = sums[0].v;
  return (
    <ul className="hbars">
      {sums.map(({ c, v }) => (
        <li key={c.id}>
          <span className="lbl">{c.label}</span>
          <span className="track"><span style={{ width: `${(v / max) * 100}%`, background: c.color }} /></span>
          <span className="num">{eur(v)} <small>{Math.round((v / total) * 100)} %</small></span>
        </li>
      ))}
    </ul>
  );
}

// ---------------- Abos ----------------
function Abos({
  subs, onEdit, onDelete, onStatus, onService, onNew,
}: {
  subs: Sub[];
  onEdit: (s: Sub) => void;
  onDelete: (s: Sub) => void;
  onStatus: (s: Sub, st: Status) => void;
  onService: (k: KnownService) => void;
  onNew: () => void;
}) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | Status>('all');
  const [sort, setSort] = useState<'cost' | 'next' | 'name'>('cost');
  const [svcQ, setSvcQ] = useState('');

  const list = subs
    .filter((s) => filter === 'all' || s.status === filter)
    .filter((s) => !q || (s.name + ' ' + (s.note || '')).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name, 'de')
        : sort === 'next' ? (+(nextCharge(a) ?? 9e15)) - (+(nextCharge(b) ?? 9e15))
          : (isActive(b) ? monthly(b) : -1) - (isActive(a) ? monthly(a) : -1),
    );
  const have = new Set(subs.map((s) => s.name.toLowerCase()));
  const services = KNOWN_SERVICES.filter((k) => !svcQ || k.name.toLowerCase().includes(svcQ.toLowerCase()));
  const counts = { all: subs.length, active: 0, paused: 0, cancelled: 0 } as Record<'all' | Status, number>;
  subs.forEach((s) => counts[s.status]++);

  return (
    <>
      <section className="card">
        <div className="toolbar">
          <input id="abo-search" type="search" placeholder="Abos durchsuchen" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Abos durchsuchen" />
          <div className="seg" role="group" aria-label="Status">
            {(['all', 'active', 'paused', 'cancelled'] as const).map((f) => (
              <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'all' ? 'Alle' : STATUS[f]} <small>{counts[f]}</small>
              </button>
            ))}
          </div>
          <select id="abo-sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sortierung">
            <option value="cost">Teuerste zuerst</option>
            <option value="next">Nächste Abbuchung</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
        {list.length === 0 ? (
          <div className="none">
            <p>{subs.length ? 'Keine Abos passen zu deiner Suche.' : 'Noch keine Abos erfasst. Wähle unten einen bekannten Dienst oder lege ein eigenes Abo an.'}</p>
            <button className="primary" onClick={onNew}>Eigenes Abo anlegen</button>
          </div>
        ) : (
          <ul className="subs">
            {list.map((s) => {
              const n = nextCharge(s);
              const cat = categoryOf(s.category);
              return (
                <li key={s.id} className={s.status !== 'active' ? 'off' : ''}>
                  <button className="main" onClick={() => onEdit(s)} aria-label={`${s.name} bearbeiten`}>
                    <i className="badge" style={{ background: cat.color }}>{s.name.slice(0, 1).toUpperCase()}</i>
                    <span className="info">
                      <b>{s.name}</b>
                      <span className="muted">
                        {cat.label} · {s.status === 'active' ? (n ? `nächste Abbuchung ${fmtDate(n)}` : '–') : `${STATUS[s.status]}${s.end ? ' seit ' + fmtDate(parse(s.end)) : ''}`}
                      </span>
                    </span>
                    <span className="cost">
                      <b>{eur(s.amount)}</b>
                      <span className="muted">/ {cycleInfo(s.cycle).per}</span>
                      {s.cycle !== 'month' && <span className="muted permo">{eur(monthly(s))}/Monat</span>}
                    </span>
                  </button>
                  <div className="ops">
                    {s.status === 'active' && <button className="ghost sm" onClick={() => onStatus(s, 'paused')}>Pausieren</button>}
                    {s.status !== 'active' && <button className="ghost sm" onClick={() => onStatus(s, 'active')}>Fortsetzen</button>}
                    {s.status !== 'cancelled' && <button className="ghost sm" onClick={() => onStatus(s, 'cancelled')}>Gekündigt</button>}
                    <button className="ghost sm danger" onClick={() => onDelete(s)}>Löschen</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card">
        <div className="head">
          <h2>Bekannte Dienste</h2>
          <input id="svc-search" type="search" placeholder="Dienst suchen" value={svcQ} onChange={(e) => setSvcQ(e.target.value)} aria-label="Dienst suchen" />
        </div>
        <p className="muted">Tippe auf einen Dienst, um ihn mit üblichem Preis zu übernehmen. Die Preise sind ungefähre Richtwerte, du kannst sie anpassen.</p>
        <div className="svcs">
          {services.map((k) => {
            const got = have.has(k.name.toLowerCase());
            return (
              <button key={k.name} className={'svc' + (got ? ' got' : '')} onClick={() => onService(k)}>
                <i style={{ background: categoryOf(k.category).color }} />
                <b>{k.name}</b>
                <span className="muted">{got ? 'schon erfasst' : `${eur(k.amount)} / ${cycleInfo(k.cycle).per}`}</span>
              </button>
            );
          })}
          <button className="svc own" onClick={onNew}><b>+ Eigenes Abo</b><span className="muted">nicht in der Liste?</span></button>
        </div>
      </section>
    </>
  );
}

// ---------------- Statistik ----------------
const PERIODS: { id: Period; label: string; n: number; every: number; unit: string }[] = [
  { id: 'day', label: 'Tag', n: 30, every: 5, unit: 'Tag' },
  { id: 'week', label: 'Woche', n: 12, every: 2, unit: 'Woche' },
  { id: 'month', label: 'Monat', n: 12, every: 1, unit: 'Monat' },
];

function Stats({ subs }: { subs: Sub[] }) {
  const [period, setPeriod] = useState<Period>('month');
  const p = PERIODS.find((x) => x.id === period)!;
  const data = useMemo(() => buckets(subs, period, p.n), [subs, period]);
  const [sel, setSel] = useState<string | null>(null);
  const selB = data.find((b) => b.key === sel) ?? data[data.length - 1];
  const done = data.filter((b) => !b.current);
  const sum = data.reduce((a, b) => a + b.paid, 0);
  const avg = done.length ? done.reduce((a, b) => a + b.paid, 0) / done.length : 0;
  const top = [...done].sort((a, b) => b.paid - a.paid)[0];
  const t = today();
  const lifetime = allCharges(subs, new Date(1990, 0, 1), t).reduce((a, c) => a + c.amount, 0);
  const rangeItems = data.flatMap((b) => b.items).filter((c) => c.date <= t);

  return (
    <>
      <section className="card">
        <div className="head">
          <h2>Ausgaben pro {p.unit}</h2>
          <div className="seg" role="group" aria-label="Zeitraum">
            {PERIODS.map((x) => (
              <button key={x.id} aria-pressed={period === x.id} onClick={() => { setPeriod(x.id); setSel(null); }}>{x.label}</button>
            ))}
          </div>
        </div>
        <dl className="kpis">
          <div><dt>Summe letzte {p.n} {p.id === 'day' ? 'Tage' : p.id === 'week' ? 'Wochen' : 'Monate'}</dt><dd>{eur(sum)}</dd></div>
          <div><dt>Ø pro {p.unit}</dt><dd>{eur(avg)}</dd></div>
          <div><dt>Teuerste{p.id === 'week' ? '' : 'r'} {p.unit}</dt><dd>{top && top.paid > 0 ? `${eur(top.paid)}` : '–'}<small>{top && top.paid > 0 ? ` · ${top.long}` : ''}</small></dd></div>
          <div><dt>Insgesamt seit Beginn</dt><dd>{eur(lifetime)}</dd></div>
        </dl>
        <Bars data={data} selected={selB?.key} onSelect={setSel} every={p.every} />
        <p className="legend"><span className="sw paid" /> abgebucht <span className="sw plan" /> noch geplant · Tippe auf eine Säule für Details</p>
      </section>

      <div className="grid2">
        <section className="card">
          <h2>{selB.long}</h2>
          {selB.items.length === 0 ? (
            <p className="muted">Keine Abbuchungen.</p>
          ) : (
            <ul className="upcoming">
              {selB.items.map((c, i) => (
                <li key={c.sub.id + i} className={c.date > t ? 'plan' : ''}>
                  <span className="linkrow">
                    <span className="when">{fmtShort(c.date)}</span>
                    <span className="name"><i style={{ background: categoryOf(c.sub.category).color }} /><span className="nm">{c.sub.name}{c.date > t && <small className="muted tag">geplant</small>}</span></span>
                    <span className="amt">{eur(c.amount)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="total">Summe <b>{eur(selB.paid + selB.planned)}</b></p>
        </section>
        <section className="card">
          <h2>Kategorien im Zeitraum</h2>
          <CategoryBars items={rangeItems.map((c) => ({ cat: c.sub.category, v: c.amount }))} />
        </section>
      </div>
    </>
  );
}

function Radar() {
  return (
    <svg className="radar" viewBox="0 0 200 200" aria-hidden="true">
      <circle cx="100" cy="100" r="92" className="r0" />
      <circle cx="100" cy="100" r="64" className="r1" />
      <circle cx="100" cy="100" r="36" className="r1" />
      <path d="M100 100 L100 8 A92 92 0 0 1 180 54 Z" className="sweep" />
      <circle cx="146" cy="62" r="9" className="blip" />
      <circle cx="62" cy="128" r="6" className="blip2" />
    </svg>
  );
}

