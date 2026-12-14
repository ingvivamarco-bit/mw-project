import type { Assignment, Project, Resource } from './types';
import { WorkCalendar } from './calendar';
import type { ScheduleResult } from './types';

/** Lavoro (ore) di un'assegnazione. Per risorse materiali e di costo il lavoro è 0. */
export function assignmentWork(r: Resource, a: Assignment, durationDays: number, hoursPerDay: number): number {
  return r.type === 'work' ? durationDays * hoursPerDay * a.units : 0;
}

/** Costo di un'assegnazione: tariffa × lavoro (o quantità) + costo per uso. */
export function assignmentCost(r: Resource, a: Assignment, durationDays: number, hoursPerDay: number): number {
  if (r.type === 'work') return r.standardRate * assignmentWork(r, a, durationDays, hoursPerDay) + r.costPerUse;
  if (r.type === 'material') return r.standardRate * a.units + r.costPerUse;
  return a.units; // risorsa di costo: le "unità" sono l'importo
}

export interface ResourceUsage {
  resourceId: number;
  /** Unità impegnate per giorno lavorativo (indice -> somma unità). */
  perDay: Map<number, number>;
  peakUnits: number;
  totalWork: number;
  totalCost: number;
  /** Giorni (date ISO) in cui la risorsa supera la disponibilità massima. */
  overallocatedDays: string[];
}

/** Uso giornaliero delle risorse di lavoro e individuazione delle sovrallocazioni. */
export function resourceUsage(project: Project, sched: ScheduleResult): Map<number, ResourceUsage> {
  const cal = new WorkCalendar(project.calendar, project.start);
  const hours = project.calendar.hoursPerDay;
  const usage = new Map<number, ResourceUsage>();
  for (const r of project.resources) {
    usage.set(r.id, { resourceId: r.id, perDay: new Map(), peakUnits: 0, totalWork: 0, totalCost: 0, overallocatedDays: [] });
  }
  const byId = new Map(project.resources.map((r) => [r.id, r]));
  for (const t of project.tasks) {
    const st = sched.tasks.get(t.id);
    if (!st || st.isSummary) continue;
    for (const a of t.assignments) {
      const r = byId.get(a.resourceId);
      const u = usage.get(a.resourceId);
      if (!r || !u) continue;
      u.totalWork += assignmentWork(r, a, st.duration, hours);
      u.totalCost += assignmentCost(r, a, st.duration, hours);
      if (r.type !== 'work') continue;
      for (let d = st.earlyStart; d < st.earlyFinish; d++) u.perDay.set(d, (u.perDay.get(d) ?? 0) + a.units);
    }
  }
  for (const [id, u] of usage) {
    const r = byId.get(id)!;
    for (const [day, units] of [...u.perDay].sort((a, b) => a[0] - b[0])) {
      u.peakUnits = Math.max(u.peakUnits, units);
      if (units > r.maxUnits + 1e-9) u.overallocatedDays.push(cal.dateOf(day));
    }
  }
  return usage;
}

/** Analizza la colonna Risorse: "Squadra edile[50%];Gru;Calcestruzzo[12]". */
export function parseAssignmentText(text: string): { name: string; units: number | null }[] | null {
  const out: { name: string; units: number | null }[] = [];
  for (const raw of text.split(';')) {
    const part = raw.trim();
    if (!part) continue;
    const m = part.match(/^(.+?)\s*(?:\[\s*([\d.,]+)\s*(%?)\s*\])?$/);
    if (!m) return null;
    let units: number | null = null;
    if (m[2]) {
      const v = Number(m[2].replace(',', '.'));
      if (!Number.isFinite(v)) return null;
      units = m[3] ? v / 100 : v;
    }
    out.push({ name: m[1].trim(), units });
  }
  return out;
}

export function formatAssignments(assignments: Assignment[], resources: Resource[]): string {
  const byId = new Map(resources.map((r) => [r.id, r]));
  return assignments
    .map((a) => {
      const r = byId.get(a.resourceId);
      if (!r) return null;
      if (r.type === 'work') return a.units === 1 ? r.name : `${r.name}[${Math.round(a.units * 100)}%]`;
      return `${r.name}[${a.units}]`;
    })
    .filter(Boolean)
    .join(';');
}

export interface UsageAssignmentRow {
  taskId: number;
  /** Lavoro totale (ore) per le risorse di lavoro, quantità per i materiali, importo per i costi. */
  total: number;
  /** Ore (o quantità) per data ISO del giorno lavorativo. */
  perDate: Map<string, number>;
}

export interface UsageResourceRow {
  resourceId: number;
  total: number;
  perDate: Map<string, number>;
  /** Date in cui le unità assegnate superano la disponibilità massima. */
  overDates: Set<string>;
  assignments: UsageAssignmentRow[];
}

/**
 * Dati della vista "Uso risorse": per ogni risorsa le assegnazioni e il lavoro giorno per
 * giorno. Il lavoro (o la quantità per i materiali) è distribuito uniformemente sulla durata.
 */
export function resourceUsageDetail(project: Project, sched: ScheduleResult): UsageResourceRow[] {
  const cal = new WorkCalendar(project.calendar, project.start);
  const hours = project.calendar.hoursPerDay;
  const unitsPerDate = new Map<number, Map<string, number>>();
  const rows = new Map<number, UsageResourceRow>(
    project.resources.map((r) => [r.id, { resourceId: r.id, total: 0, perDate: new Map(), overDates: new Set(), assignments: [] }]),
  );
  const byId = new Map(project.resources.map((r) => [r.id, r]));
  for (const t of project.tasks) {
    const st = sched.tasks.get(t.id);
    if (!st || st.isSummary) continue;
    for (const a of t.assignments) {
      const r = byId.get(a.resourceId);
      const row = rows.get(a.resourceId);
      if (!r || !row) continue;
      const total = r.type === 'work' ? assignmentWork(r, a, st.duration, hours) : a.units;
      const perDate = new Map<string, number>();
      const days = Math.max(1, st.earlyFinish - st.earlyStart);
      for (let d = st.earlyStart; d < st.earlyStart + days; d++) {
        const date = cal.dateOf(d);
        perDate.set(date, total / days);
        row.perDate.set(date, (row.perDate.get(date) ?? 0) + total / days);
        if (r.type === 'work' && st.duration > 0) {
          const u = unitsPerDate.get(r.id) ?? new Map<string, number>();
          u.set(date, (u.get(date) ?? 0) + a.units);
          unitsPerDate.set(r.id, u);
        }
      }
      row.total += total;
      row.assignments.push({ taskId: t.id, total, perDate });
    }
  }
  for (const [id, u] of unitsPerDate) {
    const r = byId.get(id)!;
    const row = rows.get(id)!;
    for (const [date, units] of u) if (units > r.maxUnits + 1e-9) row.overDates.add(date);
  }
  return project.resources.map((r) => rows.get(r.id)!);
}
