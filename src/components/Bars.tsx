import type { Bucket } from '../lib/calc';
import { eur } from '../lib/calc';

/** Säulendiagramm: bereits abgebucht (voll) + noch geplant (hell). */
export function Bars({
  data,
  selected,
  onSelect,
  every = 1,
}: {
  data: Bucket[];
  selected?: string | null;
  onSelect?: (key: string) => void;
  every?: number;
}) {
  const max = Math.max(1, ...data.map((b) => b.paid + b.planned));
  return (
    <div className="bars" role="list">
      {data.map((b, i) => {
        const total = b.paid + b.planned;
        const show = i % every === 0 || b.current;
        return (
          <button
            key={b.key}
            role="listitem"
            className={'bar' + (b.key === selected ? ' sel' : '') + (b.current ? ' cur' : '')}
            onClick={() => onSelect?.(b.key)}
            title={`${b.long}: ${eur(total)}`}
            aria-label={`${b.long}: ${eur(total)}${b.planned ? `, davon ${eur(b.planned)} noch geplant` : ''}`}
          >
            <span className="col">
              {total > 0 && <span className="val">{Math.round(total)}</span>}
              <span className="plan" style={{ height: `${(b.planned / max) * 100}%` }} />
              <span className="paid" style={{ height: `${(b.paid / max) * 100}%` }} />
            </span>
            <span className="lab">{show ? b.label : ''}</span>
          </button>
        );
      })}
    </div>
  );
}
