import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { cloud, cloudInfo, store } from '../lib/store';

type Dev = Awaited<ReturnType<typeof store.devices>>[number];

export function Devices({ initialCode, paired }: { initialCode: string; paired: boolean }) {
  const [code, setCode] = useState<string | null>(null);
  const [qr, setQr] = useState('');
  const [left, setLeft] = useState(0);
  const [input, setInput] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: 'ok' | 'err'; m: string } | null>(null);
  const [devs, setDevs] = useState<Dev[]>([]);

  const loadDevs = () => store.devices().then(setDevs).catch(() => setDevs([]));
  useEffect(() => {
    if (paired) void loadDevs();
  }, [paired]);

  useEffect(() => {
    if (!code) return;
    const end = Date.now() + 10 * 60_000;
    const t = setInterval(() => {
      const s = Math.max(0, Math.round((end - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        setCode(null);
        void loadDevs();
      }
    }, 1000);
    setLeft(600);
    return () => clearInterval(t);
  }, [code]);

  if (!cloud) {
    return (
      <section className="card">
        <h2>Geräte verbinden</h2>
        <p>
          Abo-Radar läuft gerade nur auf diesem Gerät. Damit Handy und Computer dieselben Abos sehen, richte einmalig ein
          kostenloses Supabase-Projekt ein und trage <code>VITE_SUPABASE_URL</code> und <code>VITE_SUPABASE_ANON_KEY</code> ein.
          Die Schritte stehen in der README.
        </p>
      </section>
    );
  }

  const make = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const c = await store.pairCode();
      const link = `${location.origin}${location.pathname}#pair=${c}`;
      setQr(await QRCode.toDataURL(link, { margin: 1, width: 480, color: { dark: '#06222e', light: '#ffffff' } }));
      setCode(c);
      void loadDevs();
    } catch (e) {
      setMsg({
        t: 'err',
        m: `Code konnte nicht erstellt werden: ${(e as Error).message} · Eingetragene Adresse: ${cloudInfo.raw} · benutzt: ${cloudInfo.used}`,
      });
    } finally {
      setBusy(false);
    }
  };

  const claim = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await store.claim(input);
      setInput('');
      history.replaceState(null, '', location.pathname + '#einstellungen');
      setMsg({ t: 'ok', m: 'Verbunden! Deine Abos werden jetzt abgeglichen.' });
      void loadDevs();
    } catch (e) {
      setMsg({ t: 'err', m: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const fmt = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;

  return (
    <div className="grid2">
      <section className="card">
        <h2>Neues Gerät hinzufügen</h2>
        <p>Erstelle hier einen Code und scanne den QR-Code mit dem anderen Gerät. Du kannst den Code dort auch eintippen. Er gilt 10 Minuten und nur einmal.</p>
        {code ? (
          <div className="pair">
            <img src={qr} alt={`QR-Code zum Koppeln, Code ${fmt(code)}`} />
            <div>
              <div className="code">{fmt(code)}</div>
              <p className="muted">noch {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} Min. gültig</p>
              <button className="ghost" onClick={make} disabled={busy}>Neuen Code erstellen</button>
            </div>
          </div>
        ) : (
          <button className="primary" onClick={make} disabled={busy}>
            {busy ? 'Einen Moment …' : 'Kopplungscode erstellen'}
          </button>
        )}
      </section>

      <section className="card">
        <h2>Mit Code verbinden</h2>
        <p>Auf dem anderen Gerät wurde ein Code angezeigt? Gib ihn hier ein.{paired && ' Achtung: Dieses Gerät wechselt dann zu den Abos des anderen Geräts; deine lokalen Abos werden dorthin übertragen.'}</p>
        <form onSubmit={claim} className="inline">
          <input
            id="pair-code"
            value={input}
            onChange={(e) => setInput(e.target.value.toUpperCase())}
            placeholder="ABCD-2345"
            autoCapitalize="characters"
            autoComplete="off"
            aria-label="Kopplungscode"
          />
          <button className="primary" disabled={busy || input.replace(/[\s-]/g, '').length < 8}>Verbinden</button>
        </form>
        {msg && <p className={msg.t === 'ok' ? 'okmsg' : 'err'} role="status">{msg.m}</p>}
      </section>

      {paired && (
        <section className="card span2">
          <h2>Verbundene Geräte</h2>
          {devs.length === 0 ? (
            <p className="muted">Noch keine weiteren Geräte.</p>
          ) : (
            <ul className="devs">
              {devs.map((d) => (
                <li key={d.id}>
                  <span>
                    <b>{d.label || 'Gerät'}</b>
                    {d.is_current && <span className="pill">dieses Gerät</span>}
                    <span className="muted"> · zuletzt aktiv {d.last_seen ? new Date(d.last_seen).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '–'}</span>
                  </span>
                  {d.is_current ? (
                    <button className="ghost" onClick={() => store.unpair()}>Trennen</button>
                  ) : (
                    <button className="ghost" onClick={() => store.removeDevice(d.id).then(loadDevs)}>Entfernen</button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
