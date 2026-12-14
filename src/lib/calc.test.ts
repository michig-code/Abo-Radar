import { describe, expect, it } from 'vitest';
import { buckets, charges, nthCharge, parse, runRate } from './calc';
import type { Sub } from '../types';

const sub = (p: Partial<Sub>): Sub => ({
  id: 'x', name: 'Test', amount: 10, cycle: 'month', start: '2026-01-31',
  category: 'sonstiges', status: 'active', updatedAt: 1, ...p,
});

describe('Abbuchungen', () => {
  it('verankert den Monatstag (31. → Monatsende)', () => {
    expect(nthCharge(parse('2026-01-31'), 'month', 1).getDate()).toBe(28);
    expect(nthCharge(parse('2026-01-31'), 'month', 2).getDate()).toBe(31);
  });
  it('zählt Abbuchungen im Zeitraum und beachtet Kündigung + Pause', () => {
    const s = sub({ start: '2026-01-15' });
    expect(charges(s, parse('2026-01-01'), parse('2026-12-31'))).toHaveLength(12);
    expect(charges({ ...s, end: '2026-06-30' }, parse('2026-01-01'), parse('2026-12-31'))).toHaveLength(6);
    expect(charges({ ...s, pauses: [{ from: '2026-03-01', to: '2026-04-30' }] }, parse('2026-01-01'), parse('2026-12-31'))).toHaveLength(10);
  });
  it('rechnet Laufkosten um', () => {
    const r = runRate([sub({ amount: 120, cycle: 'year' }), sub({ amount: 10, cycle: 'month' })]);
    expect(r.month).toBeCloseTo(20);
    expect(r.year).toBeCloseTo(240);
  });
  it('teilt in Monats-Buckets mit bezahlt/geplant', () => {
    const b = buckets([sub({ start: '2026-01-05' }), sub({ id: 'y', start: '2026-01-25' })], 'month', 3, parse('2026-12-14'));
    const last = b[b.length - 1];
    expect(last.paid).toBe(10);
    expect(last.planned).toBe(10);
  });
});
