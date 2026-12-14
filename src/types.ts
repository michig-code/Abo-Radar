export type Cycle = 'week' | 'month' | 'quarter' | 'half' | 'year';

export type CategoryId =
  | 'streaming' | 'musik' | 'software' | 'gaming' | 'sport'
  | 'telekom' | 'lesen' | 'versicherung' | 'sonstiges';

export type Status = 'active' | 'paused' | 'cancelled';

export interface Sub {
  id: string;
  name: string;
  amount: number;        // EUR per cycle
  cycle: Cycle;
  start: string;         // YYYY-MM-DD, first charge
  category: CategoryId;
  status: Status;
  end?: string;          // YYYY-MM-DD, last day charges can happen (cancelled)
  pauses?: { from: string; to?: string }[];
  note?: string;
  updatedAt: number;     // ms epoch, last-write-wins sync
  deleted?: boolean;
}

export interface KnownService {
  name: string;
  category: CategoryId;
  amount: number;        // approximate EUR price per cycle
  cycle: Cycle;
}
