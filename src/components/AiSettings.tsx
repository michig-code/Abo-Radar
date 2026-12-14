import { useState } from 'react';
import { PROVIDERS, researchSub, type AiSettings, type ProviderId } from '../lib/ai';
import { store } from '../lib/store';

export function AiSettingsCard({ synced }: { synced: boolean }) {
  const [cfg, setCfg] = useState<AiSettings>(store.settings.ai);
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState<{ t: 'ok' | 'err'; m: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const p = PROVIDERS.find((x) => x.id === cfg.provider)!;

  const set = (next: AiSettings) => {
    setCfg(next);
    setMsg(null);
  };
  const save = () => {
    store.saveSettings(cfg);
    setMsg({ t: 'ok', m: synced ? 'Gespeichert und mit deinen Geräten synchronisiert.' : 'Gespeichert.' });
  };
  const test = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await researchSub('Netflix Standard', cfg);
      setMsg({ t: 'ok', m: `Funktioniert: Netflix Standard kostet laut ${p.label} ${r.amount.toFixed(2).replace('.', ',')} €.` });
    } catch (e) {
      setMsg({ t: 'err', m: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card span2">
      <h2>KI-Suche</h2>
      <p className="muted">
        Im Abo-Formular findet „Mit KI suchen“ per Websuche den aktuellen Preis, die Abrechnung und die Kategorie, z. B. für
        „chess.com Diamond“. Die Suche läuft über deinen eigenen API-Schlüssel; der Anbieter berechnet sie dir pro Anfrage.
      </p>
      <div className="provs" role="radiogroup" aria-label="KI-Anbieter">
        {PROVIDERS.map((x) => (
          <button
            key={x.id}
            role="radio"
            aria-checked={cfg.provider === x.id}
            className="prov"
            onClick={() => set({ ...cfg, provider: x.id as ProviderId })}
          >
            <b>{x.label}</b>
            <span className="muted">{cfg.keys[x.id] ? 'Schlüssel hinterlegt' : 'kein Schlüssel'}</span>
          </button>
        ))}
      </div>
      <div className="row2 aiform">
        <label>
          API-Schlüssel für {p.label}
          <span className="namerow">
            <input
              id="ai-key"
              type={show ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              placeholder={p.keyHint}
              value={cfg.keys[cfg.provider] || ''}
              onChange={(e) => set({ ...cfg, keys: { ...cfg.keys, [cfg.provider]: e.target.value.trim() } })}
            />
            <button type="button" className="ghost" onClick={() => setShow(!show)}>{show ? 'Verbergen' : 'Zeigen'}</button>
          </span>
          <a className="small" href={p.keyUrl} target="_blank" rel="noreferrer noopener">Schlüssel bei {p.label} erstellen</a>
        </label>
        <label>
          Modell
          <input
            id="ai-model"
            spellCheck={false}
            placeholder={p.model}
            value={cfg.models[cfg.provider] || ''}
            onChange={(e) => set({ ...cfg, models: { ...cfg.models, [cfg.provider]: e.target.value.trim() } })}
          />
          <span className="small muted">Leer lassen für {p.model}</span>
        </label>
      </div>
      <div className="actions left">
        <button className="primary" onClick={save}>Speichern</button>
        <button className="ghost" onClick={test} disabled={busy || !cfg.keys[cfg.provider]}>{busy ? 'Teste …' : 'Verbindung testen'}</button>
      </div>
      {msg && <p className={msg.t === 'ok' ? 'okmsg' : 'err'} role="status">{msg.m}</p>}
      <p className="hint">
        {synced
          ? 'Deine Schlüssel werden mit deinen gekoppelten Geräten synchronisiert und liegen dafür in deiner Supabase-Datenbank, geschützt durch das Geräte-Token. Nutze am besten Schlüssel mit Ausgabenlimit.'
          : 'Die Schlüssel liegen in diesem Browser. Sobald du Geräte koppelst, werden sie mit ihnen synchronisiert.'}
      </p>
    </section>
  );
}
