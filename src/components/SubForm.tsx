import { useState } from 'react';
import type { CategoryId, Cycle, Sub } from '../types';
import { CATEGORIES } from '../data/services';
import { CYCLES, cycleInfo, eur, today, ymd } from '../lib/calc';
import { PROVIDERS, researchSub, type AiResult } from '../lib/ai';
import { store } from '../lib/store';

export function SubForm({
  initial,
  onSave,
  onClose,
}: {
  initial: Sub;
  onSave: (s: Sub) => void;
  onClose: () => void;
}) {
  const [s, setS] = useState<Sub>(initial);
  const [amount, setAmount] = useState(initial.amount ? String(initial.amount).replace('.', ',') : '');
  const [err, setErr] = useState('');
  const up = (p: Partial<Sub>) => setS((x) => ({ ...x, ...p }));
  const [ai, setAi] = useState<{ busy: boolean; res?: AiResult; err?: string }>({ busy: false });
  const aiCfg = store.settings.ai;
  const provider = PROVIDERS.find((p) => p.id === aiCfg.provider)!;
  const hasKey = !!aiCfg.keys[aiCfg.provider];

  const search = async () => {
    if (!s.name.trim()) return setAi({ busy: false, err: 'Gib zuerst einen Namen ein, z. B. „chess.com Diamond“.' });
    setAi({ busy: true });
    try {
      const res = await researchSub(s.name.trim(), aiCfg);
      setAi({ busy: false, res });
      up({ name: res.name || s.name, cycle: res.cycle, category: res.category, note: s.note || res.note });
      setAmount(String(res.amount).replace('.', ','));
    } catch (e) {
      setAi({ busy: false, err: (e as Error).message });
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(amount.replace(/\./g, '').replace(',', '.'));
    if (!s.name.trim()) return setErr('Bitte einen Namen eingeben.');
    if (!isFinite(n) || n <= 0) return setErr('Bitte einen Betrag größer 0 eingeben, z. B. 12,99.');
    if (!s.start) return setErr('Bitte das Datum der ersten Abbuchung angeben.');
    onSave({ ...s, name: s.name.trim(), amount: Math.round(n * 100) / 100 });
  };

  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="sheet" onSubmit={submit} aria-labelledby="f-title">
        <h2 id="f-title">{initial.name ? 'Abo bearbeiten' : 'Neues Abo'}</h2>
        <label>
          Name
          <span className="namerow">
            <input id="f-name" autoFocus value={s.name} onChange={(e) => up({ name: e.target.value })} placeholder="z. B. chess.com Diamond" />
            <button type="button" className="aibtn" onClick={search} disabled={ai.busy || !hasKey} title={hasKey ? `Mit ${provider.label} im Web suchen` : 'Erst in den Einstellungen einen API-Schlüssel eintragen'}>
              {ai.busy ? <span className="spin" aria-hidden="true" /> : <span aria-hidden="true">✦</span>}
              {ai.busy ? 'Sucht …' : 'Mit KI suchen'}
            </button>
          </span>
        </label>
        {!hasKey && <p className="hint">Für die KI-Suche unter <a href="#einstellungen" onClick={onClose}>Einstellungen</a> einen API-Schlüssel eintragen.</p>}
        {ai.err && <p className="err" role="alert">{ai.err}</p>}
        {ai.res && (
          <div className="aires" role="status">
            <b>Gefunden: {eur(ai.res.amount)} / {cycleInfo(ai.res.cycle).per}</b>
            <span className={`conf c-${ai.res.confidence}`}>Sicherheit: {ai.res.confidence}</span>
            {ai.res.note && <p>{ai.res.note}</p>}
            {ai.res.sources.length > 0 && (
              <p className="src">Quellen: {ai.res.sources.map((u, i) => (
                <a key={u} href={u} target="_blank" rel="noreferrer noopener">{new URL(u).hostname.replace(/^www\./, '')}{i < ai.res!.sources.length - 1 ? ', ' : ''}</a>
              ))}</p>
            )}
            <p className="muted">Bitte vor dem Speichern prüfen.</p>
          </div>
        )}
        <div className="row2">
          <label>
            Betrag in €
            <input id="f-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="12,99" />
          </label>
          <label>
            Abrechnung
            <select id="f-cycle" value={s.cycle} onChange={(e) => up({ cycle: e.target.value as Cycle })}>
              {CYCLES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="row2">
          <label>
            Erste Abbuchung
            <input id="f-start" type="date" value={s.start} max={ymd(new Date(today().getFullYear() + 2, 0, 1))} onChange={(e) => up({ start: e.target.value })} />
          </label>
          <label>
            Kategorie
            <select id="f-cat" value={s.category} onChange={(e) => up({ category: e.target.value as CategoryId })}>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Notiz <span className="muted">(optional)</span>
          <input id="f-note" value={s.note || ''} onChange={(e) => up({ note: e.target.value })} placeholder="z. B. Familien-Abo, Kundennummer …" />
        </label>
        <p className="hint">Tipp: Das Datum der ersten Abbuchung bestimmt alle weiteren Termine und die Statistik rückwirkend.</p>
        {err && <p className="err" role="alert">{err}</p>}
        <div className="actions">
          <button type="button" className="ghost" onClick={onClose}>Abbrechen</button>
          <button type="submit" className="primary">Speichern</button>
        </div>
      </form>
    </div>
  );
}
