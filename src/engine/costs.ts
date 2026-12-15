/**
 * Budget e costo realizzato (valore acquisito), come le colonne e i report di Project:
 * - Budget: importo previsto per un'attività o un ramo della WBS, confrontato con il costo calcolato.
 * - Valore pianificato (PV, "CBLP"), valore acquisito (EV, "CBLR"), costo effettivo (AC, "CELR")
 *   alla data di stato, con le variazioni e gli indici SPI/CPI e la stima a finire.
 * MW Project non registra costi effettivi separati: come Project quando i costi effettivi sono
 * calcolati, il costo effettivo è il costo previsto × % completamento.
 */
import type { Project, ScheduleResult } from './types';
import { WorkCalendar, addDays } from './calendar';

export interface EarnedValueRow {
  id: number;
  /** Budget impostato o, per i riepiloghi senza budget, somma dei budget dei figli. null se assente. */
  budget: number | null;
  /** Costo previsto (calcolato dalle risorse). */
  cost: number;
  /** Budget al completamento = costo della baseline (BAC). null senza baseline. */
  bac: number | null;
  pv: number | null;
  ev: number | null;
  ac: number;
  sv: number | null;
  cv: number | null;
  spi: number | null;
  cpi: number | null;
  /** Stima a finire (EAC = BAC / CPI); senza avanzamento è il costo previsto. */
  eac: number;
}

export interface CostCurvePoint {
  date: string;
  /** Costo previsto cumulato. */
  planned: number;
  /** Costo della baseline cumulato (valore pianificato). */
  baseline: number | null;
}

export interface CostAnalysis {
  statusDate: string;
  rows: Map<number, EarnedValueRow>;
  total: EarnedValueRow & { id: 0 };
  curve: CostCurvePoint[];
}

/** Quota (0-1) di un intervallo di giorni lavorativi [a, b) trascorsa prima dell'indice e. */
function elapsed(a: number, b: number, e: number): number {
  if (b <= a) return e > a ? 1 : 0;
  return Math.min(1, Math.max(0, (e - a) / (b - a)));
}

const ratio = (num: number | null, den: number | null): number | null => (num === null || den === null || den === 0 ? null : num / den);

export function costAnalysis(project: Project, sched: ScheduleResult, today: string): CostAnalysis {
  const statusDate = project.statusDate || today;
  const cal = new WorkCalendar(project.calendar, project.start);
  // Primo giorno lavorativo dopo la data di stato: il giorno di stato conta come trascorso.
  const e = cal.indexOnOrAfter(addDays(statusDate, 1));
  const hasBl = project.tasks.some((t) => !!t.baseline);

  // Finestre di spesa delle attività elementari: [inizio, fine) in giorni lavorativi.
  interface Leaf {
    id: number;
    cost: number;
    a: number;
    b: number;
    blCost: number | null;
    blA: number;
    blB: number;
    pct: number;
  }
  const leaves: Leaf[] = [];
  const rows = new Map<number, EarnedValueRow>();
  for (const t of project.tasks) {
    const st = sched.tasks.get(t.id);
    if (!st || st.isSummary) continue;
    const bl = t.baseline;
    const blA = bl ? cal.indexOnOrAfter(bl.start) : 0;
    const blB = bl ? (bl.duration === 0 ? blA : cal.indexOnOrAfter(bl.finish) + 1) : 0;
    leaves.push({ id: t.id, cost: st.cost, a: st.earlyStart, b: st.earlyFinish, blCost: bl ? bl.cost : null, blA, blB, pct: st.percentComplete / 100 });
  }
  for (const l of leaves) {
    const bac = l.blCost;
    const pv = bac === null ? (hasBl ? 0 : null) : bac * elapsed(l.blA, l.blB, e);
    const ev = bac === null ? (hasBl ? 0 : null) : bac * l.pct;
    const ac = l.cost * l.pct;
    rows.set(l.id, rowFrom(l.id, project.tasks.find((t) => t.id === l.id)?.budget ?? null, l.cost, bac, pv, ev, ac));
  }

  // Riepiloghi: somma dei figli diretti (l'ordine inverso garantisce che i figli siano già calcolati).
  for (const t of [...project.tasks].reverse()) {
    const st = sched.tasks.get(t.id);
    if (!st || !st.isSummary) continue;
    const kids = project.tasks.filter((k) => sched.tasks.get(k.id)?.parentId === t.id).map((k) => rows.get(k.id)!).filter(Boolean);
    rows.set(t.id, sumRows(t.id, kids, t.budget ?? null));
  }
  const top = project.tasks.filter((t) => sched.tasks.get(t.id)?.parentId === null).map((t) => rows.get(t.id)!).filter(Boolean);
  const total = { ...sumRows(0, top, null), id: 0 as const };

  // Curva a S: costo cumulato giorno per giorno, distribuito in modo uniforme sulla durata.
  const curve: CostCurvePoint[] = [];
  if (leaves.length) {
    const from = Math.min(...leaves.map((l) => l.a), ...leaves.filter((l) => l.blCost !== null).map((l) => l.blA));
    const to = Math.max(...leaves.map((l) => Math.max(l.b, l.a + 1)), ...leaves.filter((l) => l.blCost !== null).map((l) => Math.max(l.blB, l.blA + 1)));
    for (let i = from; i <= to; i++) {
      let planned = 0;
      let baseline = 0;
      for (const l of leaves) {
        planned += l.cost * elapsed(l.a, l.b, i);
        if (l.blCost !== null) baseline += l.blCost * elapsed(l.blA, l.blB, i);
      }
      // Il punto i rappresenta la fine del giorno i-1.
      curve.push({ date: cal.dateOf(i - 1), planned, baseline: hasBl ? baseline : null });
    }
  }
  return { statusDate, rows, total, curve };
}

function rowFrom(id: number, budget: number | null, cost: number, bac: number | null, pv: number | null, ev: number | null, ac: number): EarnedValueRow {
  const cpi = ratio(ev, ac);
  return {
    id,
    budget,
    cost,
    bac,
    pv,
    ev,
    ac,
    sv: ev !== null && pv !== null ? ev - pv : null,
    cv: ev !== null ? ev - ac : null,
    spi: ratio(ev, pv),
    cpi,
    eac: bac !== null && cpi !== null && cpi > 0 ? bac / cpi : cost,
  };
}

function sumRows(id: number, kids: EarnedValueRow[], ownBudget: number | null): EarnedValueRow {
  const sum = (f: (r: EarnedValueRow) => number | null): number | null => {
    const vals = kids.map(f).filter((v): v is number => v !== null);
    return vals.length ? vals.reduce((s, v) => s + v, 0) : null;
  };
  const row = rowFrom(id, ownBudget ?? sum((r) => r.budget), sum((r) => r.cost) ?? 0, sum((r) => r.bac), sum((r) => r.pv), sum((r) => r.ev), sum((r) => r.ac) ?? 0);
  // La stima a finire di un ramo è la somma delle stime delle sue attività.
  row.eac = sum((r) => r.eac) ?? 0;
  return row;
}
