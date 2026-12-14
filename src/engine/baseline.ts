import type { Project, ScheduleResult, Task } from './types';
import { WorkCalendar } from './calendar';

/**
 * "Imposta baseline" di Project: salva inizio, fine, durata, lavoro e costo calcolati di
 * ogni attività (riepiloghi compresi) come piano di riferimento.
 */
export function setBaseline(project: Project, sched: ScheduleResult, savedOn: string): Project {
  return {
    ...project,
    baselineSavedOn: savedOn,
    tasks: project.tasks.map((t) => {
      const st = sched.tasks.get(t.id);
      if (!st) return t;
      return { ...t, baseline: { start: st.startDate, finish: st.finishDate, duration: st.duration, work: st.work, cost: st.cost } };
    }),
  };
}

/** "Cancella baseline". */
export function clearBaseline(project: Project): Project {
  const { baselineSavedOn: _drop, ...rest } = project;
  return {
    ...rest,
    tasks: project.tasks.map((t) => {
      if (!t.baseline) return t;
      const { baseline: _b, ...task } = t;
      return task as Task;
    }),
  };
}

export function hasBaseline(project: Project): boolean {
  return project.tasks.some((t) => !!t.baseline);
}

/**
 * Variazioni rispetto alla baseline in giorni lavorativi (positivo = in ritardo), come
 * "Variazione inizio" e "Variazione fine" di Project. null se l'attività non ha baseline.
 */
export function baselineVariance(project: Project, sched: ScheduleResult): Map<number, { start: number; finish: number } | null> {
  const cal = new WorkCalendar(project.calendar, project.start);
  const out = new Map<number, { start: number; finish: number } | null>();
  for (const t of project.tasks) {
    const st = sched.tasks.get(t.id);
    if (!st || !t.baseline) {
      out.set(t.id, null);
      continue;
    }
    out.set(t.id, {
      start: cal.indexOnOrAfter(st.startDate) - cal.indexOnOrAfter(t.baseline.start),
      finish: cal.indexOnOrAfter(st.finishDate) - cal.indexOnOrAfter(t.baseline.finish),
    });
  }
  return out;
}

/** Variazione della fine progetto rispetto alla baseline (giorni lavorativi), null se assente. */
export function projectFinishVariance(project: Project, sched: ScheduleResult): number | null {
  const finishes = project.tasks.map((t) => t.baseline?.finish).filter((f): f is string => !!f);
  if (!finishes.length) return null;
  const cal = new WorkCalendar(project.calendar, project.start);
  const baseFinish = finishes.reduce((a, b) => (a > b ? a : b));
  return cal.indexOnOrAfter(sched.projectFinish) - cal.indexOnOrAfter(baseFinish);
}
