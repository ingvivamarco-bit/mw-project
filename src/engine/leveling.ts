import type { Project, ScheduleResult } from './types';
import { schedule } from './scheduler';

export interface LevelingResult {
  project: Project;
  /** Attività spostate dal livellamento. */
  moved: number;
  /** Sovrallocazioni che non si possono risolvere spostando le attività. */
  unresolved: string[];
}

const EPS = 1e-9;

/**
 * Livellamento delle risorse, come "Livella tutto" di Project in versione semplificata:
 * le attività vengono esaminate in ordine di inizio (a parità, prima quelle con meno margine)
 * e quelle che sovrallocano una risorsa di lavoro sono ritardate fino al primo giorno in cui
 * le risorse sono disponibili. Il ritardo è salvato come "Ritardo livellamento" e rispetta
 * collegamenti e vincoli; le attività con "Deve iniziare il" non vengono spostate.
 */
export function levelResources(project: Project): LevelingResult {
  const base: Project = { ...project, tasks: project.tasks.map((t) => (t.levelingDelay ? { ...t, levelingDelay: 0 } : t)) };
  const resById = new Map(project.resources.map((r) => [r.id, r]));
  const minStart = new Map<number, number>();
  const unresolved = new Set<string>();
  let sched: ScheduleResult = schedule(base);
  const maxIterations = 20 * project.tasks.length + 100;

  for (let iter = 0; iter < maxIterations; iter++) {
    sched = schedule(base, { minStart });
    const order = base.tasks
      .map((t) => ({ t, st: sched.tasks.get(t.id)! }))
      .filter(({ st }) => st && !st.isSummary && st.duration > 0)
      .sort((a, b) => a.st.earlyStart - b.st.earlyStart || a.st.totalSlack - b.st.totalSlack || a.st.row - b.st.row);
    const load = new Map<number, Map<number, number>>();
    const loadOf = (rid: number, day: number) => load.get(rid)?.get(day) ?? 0;
    let shifted = false;

    for (const { t, st } of order) {
      const work = t.assignments.filter((a) => resById.get(a.resourceId)?.type === 'work' && a.units > 0);
      if (!work.length) continue;
      const fits = (start: number) =>
        work.every((a) => {
          const max = resById.get(a.resourceId)!.maxUnits;
          for (let d = start; d < start + st.duration; d++) {
            const used = loadOf(a.resourceId, d);
            // Un'assegnazione che da sola supera la disponibilità richiede la risorsa libera.
            if (a.units > max + EPS ? used > EPS : used + a.units > max + EPS) return false;
          }
          return true;
        });
      const fixed = t.constraint.type === 'MSO' && !!t.constraint.date;
      let start = st.earlyStart;
      if (!fixed) {
        const limit = start + 5000;
        while (!fits(start) && start < limit) start++;
      } else if (!fits(start)) {
        unresolved.add(`${t.name}: ha il vincolo "Deve iniziare il" e non può essere spostata`);
      }
      if (start > st.earlyStart) {
        minStart.set(t.id, start);
        shifted = true;
        break;
      }
      for (const a of work) {
        const m = load.get(a.resourceId) ?? new Map<number, number>();
        for (let d = start; d < start + st.duration; d++) m.set(d, (m.get(d) ?? 0) + a.units);
        load.set(a.resourceId, m);
      }
    }
    if (!shifted) break;
  }

  let moved = 0;
  const tasks = base.tasks.map((t) => {
    const delay = sched.tasks.get(t.id)?.levelingDelay ?? 0;
    if (delay > 0) moved++;
    return delay > 0 ? { ...t, levelingDelay: delay } : t.levelingDelay !== undefined ? withoutDelay(t) : t;
  });
  return { project: { ...project, tasks }, moved, unresolved: [...unresolved] };
}

/** Toglie il ritardo di livellamento da tutte le attività ("Cancella livellamento"). */
export function clearLeveling(project: Project): Project {
  return { ...project, tasks: project.tasks.map((t) => (t.levelingDelay !== undefined ? withoutDelay(t) : t)) };
}

function withoutDelay<T extends { levelingDelay?: number }>(t: T): T {
  const { levelingDelay: _drop, ...rest } = t;
  return rest as T;
}
