import type { Cycle, Sub } from '../types';

// ---------- Datum (immer lokal, nie UTC) ----------
export const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const today = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
export const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7)); // Montag

export const CYCLES: { id: Cycle; label: string; per: string; months: number }[] = [
  { id: 'week', label: 'Wöchentlich', per: 'Woche', months: 0 },
  { id: 'month', label: 'Monatlich', per: 'Monat', months: 1 },
  { id: 'quarter', label: 'Vierteljährlich', per: 'Quartal', months: 3 },
  { id: 'half', label: 'Halbjährlich', per: 'Halbjahr', months: 6 },
  { id: 'year', label: 'Jährlich', per: 'Jahr', months: 12 },
];
export const cycleInfo = (c: Cycle) => CYCLES.find((x) => x.id === c)!;

/** Wie oft pro Jahr wird abgebucht? */
export const perYear = (c: Cycle) => (c === 'week' ? 52 : 12 / cycleInfo(c).months);

/** n-te Abbuchung ab Startdatum; Monatstag bleibt verankert (31. → letzter Tag). */
export function nthCharge(start: Date, cycle: Cycle, n: number): Date {
  if (cycle === 'week') return addDays(start, 7 * n);
  const months = cycleInfo(cycle).months * n;
  const y = start.getFullYear();
  const m = start.getMonth() + months;
  const ty = y + Math.floor(m / 12);
  const tm = ((m % 12) + 12) % 12;
  return new Date(ty, tm, Math.min(start.getDate(), daysIn(ty, tm)));
}

const paused = (s: Sub, d: Date) =>
  (s.pauses || []).some((p) => d >= parse(p.from) && (!p.to || d <= parse(p.to)));

export interface Charge {
  sub: Sub;
  date: Date;
  amount: number;
}

/** Alle Abbuchungen eines Abos im Zeitraum [from, to]. */
export function charges(s: Sub, from: Date, to: Date): Charge[] {
  if (s.deleted || !s.start) return [];
  const start = parse(s.start);
  const end = s.end ? parse(s.end) : null;
  const out: Charge[] = [];
  for (let n = 0; n < 5000; n++) {
    const d = nthCharge(start, s.cycle, n);
    if (d > to || (end && d > end)) break;
    if (d >= from && !paused(s, d)) out.push({ sub: s, date: d, amount: s.amount });
  }
  return out;
}

export function allCharges(subs: Sub[], from: Date, to: Date): Charge[] {
  return subs.flatMap((s) => charges(s, from, to)).sort((a, b) => +a.date - +b.date);
}

/** Nächste Abbuchung ab heute (nur aktive Abos). */
export function nextCharge(s: Sub, from = today()): Date | null {
  if (s.status !== 'active') return null;
  const c = charges(s, from, addDays(from, 800));
  return c[0]?.date ?? null;
}

export const isActive = (s: Sub) => !s.deleted && s.status === 'active';

/** Laufende Kosten aller aktiven Abos, umgerechnet. */
export function runRate(subs: Sub[]) {
  const year = subs.filter(isActive).reduce((t, s) => t + s.amount * perYear(s.cycle), 0);
  return { year, month: year / 12, week: year / 52, day: year / 365 };
}

export const monthly = (s: Sub) => (s.amount * perYear(s.cycle)) / 12;

// ---------- Zeitreihen für die Statistik ----------
export type Period = 'day' | 'week' | 'month';

export interface Bucket {
  key: string;
  label: string;
  long: string;
  from: Date;
  to: Date;
  paid: number;     // bereits abgebucht (bis heute)
  planned: number;  // noch geplant (nach heute)
  items: Charge[];
  current: boolean;
}

const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const fmtDate = (d: Date) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
export const fmtShort = (d: Date) => `${WD[d.getDay()]}, ${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`;

function isoWeek(d: Date) {
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(t.getFullYear(), 0, 4);
  return 1 + Math.round(((+t - +w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
}

/** Buckets bis einschließlich aktueller Periode. */
export function buckets(subs: Sub[], period: Period, count: number, now = today()): Bucket[] {
  const list: Bucket[] = [];
  for (let i = count - 1; i >= 0; i--) {
    let from: Date, to: Date, label: string, long: string;
    if (period === 'day') {
      from = addDays(now, -i);
      to = from;
      label = String(from.getDate());
      long = fmtShort(from);
    } else if (period === 'week') {
      from = addDays(startOfWeek(now), -7 * i);
      to = addDays(from, 6);
      label = `KW ${isoWeek(from)}`;
      long = `KW ${isoWeek(from)} · ${pad(from.getDate())}.${pad(from.getMonth() + 1)}. – ${pad(to.getDate())}.${pad(to.getMonth() + 1)}.`;
    } else {
      from = new Date(now.getFullYear(), now.getMonth() - i, 1);
      to = new Date(from.getFullYear(), from.getMonth() + 1, 0);
      label = MON[from.getMonth()];
      long = `${MON[from.getMonth()]} ${from.getFullYear()}`;
    }
    const items = allCharges(subs, from, to);
    const paid = items.filter((c) => c.date <= now).reduce((t, c) => t + c.amount, 0);
    const planned = items.filter((c) => c.date > now).reduce((t, c) => t + c.amount, 0);
    list.push({ key: ymd(from), label, long, from, to, paid, planned, items, current: i === 0 });
  }
  return list;
}

export const eur = (n: number) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n);

export const uid = () =>
  (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));
