import type { LinkType, Project, ScheduledTask, ScheduleIssue, ScheduleResult, Task } from './types';
import { WorkCalendar } from './calendar';
import { computeOutline } from './wbs';
import { assignmentCost, assignmentWork } from './resources';

interface Edge {
  from: number;
  to: number;
  type: LinkType;
  lag: number;
}

/**
 * Calcola la programmazione con il metodo del percorso critico (CPM):
 * passata in avanti (inizio/fine anticipati), passata all'indietro (inizio/fine posticipati),
 * margine totale e libero. I riepiloghi aggregano i figli.
 *
 * Collegamenti con attività di riepilogo: un riepilogo come successore (FI o II) vincola
 * tutte le sue attività figlie; un riepilogo come predecessore (FI o FF) vale come
 * collegamento da ciascuna figlia. Gli altri casi vengono segnalati e ignorati.
 */
export interface ScheduleOptions {
  /** Inizio minimo (indice di giorno lavorativo) per attività, usato dal livellamento. */
  minStart?: Map<number, number>;
}

export function schedule(project: Project, options: ScheduleOptions = {}): ScheduleResult {
  const issues: ScheduleIssue[] = [];
  const cal = new WorkCalendar(project.calendar, project.start);
  const outline = computeOutline(project.tasks);
  const byId = new Map<number, Task>(project.tasks.map((t) => [t.id, t]));
  const rowOf = new Map<number, number>(project.tasks.map((t, i) => [t.id, i + 1]));

  const leavesOf = (id: number): number[] => {
    const info = outline.get(id)!;
    if (!info.isSummary) return [id];
    return info.childrenIds.flatMap(leavesOf);
  };
  const isAncestor = (a: number, b: number): boolean => {
    for (let p = outline.get(b)?.parentId ?? null; p !== null; p = outline.get(p)?.parentId ?? null) if (p === a) return true;
    return false;
  };

  // --- Collegamenti espansi sulle attività foglia ---
  const edges: Edge[] = [];
  for (const t of project.tasks) {
    for (const dep of t.predecessors) {
      const pred = byId.get(dep.predecessorId);
      if (!pred) {
        issues.push({ taskId: t.id, message: `Predecessore inesistente (id ${dep.predecessorId})` });
        continue;
      }
      if (pred.id === t.id || isAncestor(pred.id, t.id) || isAncestor(t.id, pred.id)) {
        issues.push({ taskId: t.id, message: `Collegamento non valido tra un riepilogo e una sua attività (riga ${rowOf.get(pred.id)})` });
        continue;
      }
      const predSummary = outline.get(pred.id)!.isSummary;
      const succSummary = outline.get(t.id)!.isSummary;
      if (predSummary && (dep.type === 'SS' || dep.type === 'SF')) {
        issues.push({ taskId: t.id, message: `Collegamento ${dep.type} da un riepilogo non supportato (riga ${rowOf.get(pred.id)})` });
        continue;
      }
      if (succSummary && (dep.type === 'FF' || dep.type === 'SF')) {
        issues.push({ taskId: t.id, message: `Collegamento ${dep.type} verso un riepilogo non supportato` });
        continue;
      }
      for (const from of leavesOf(pred.id)) for (const to of leavesOf(t.id)) edges.push({ from, to, type: dep.type, lag: dep.lag });
    }
  }

  const leaves = project.tasks.filter((t) => !outline.get(t.id)!.isSummary);
  const incoming = new Map<number, Edge[]>(leaves.map((t) => [t.id, []]));
  const outgoing = new Map<number, Edge[]>(leaves.map((t) => [t.id, []]));
  for (const e of edges) {
    incoming.get(e.to)!.push(e);
    outgoing.get(e.from)!.push(e);
  }

  // --- Ordinamento topologico (Kahn), con rilevamento dei cicli ---
  const indeg = new Map<number, number>(leaves.map((t) => [t.id, incoming.get(t.id)!.length]));
  const queue = leaves.filter((t) => indeg.get(t.id) === 0).map((t) => t.id);
  const order: number[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const e of outgoing.get(id)!) {
      indeg.set(e.to, indeg.get(e.to)! - 1);
      if (indeg.get(e.to) === 0) queue.push(e.to);
    }
  }
  const cyclic = new Set(leaves.map((t) => t.id).filter((id) => !order.includes(id)));
  if (cyclic.size) {
    issues.push({
      taskId: null,
      message: `Collegamenti circolari tra le righe ${[...cyclic].map((id) => rowOf.get(id)).sort((a, b) => a! - b!).join(', ')}: i loro collegamenti sono ignorati`,
    });
    for (const id of cyclic) order.push(id);
  }
  const usable = (e: Edge) => !cyclic.has(e.from) && !cyclic.has(e.to);

  const dur = (t: Task) => Math.max(0, Math.round(t.duration));
  const ES = new Map<number, number>();
  const EF = new Map<number, number>();
  const delayOf = new Map<number, number>();

  // --- Passata in avanti ---
  for (const id of order) {
    const t = byId.get(id)!;
    const d = dur(t);
    let es = 0;
    for (const e of incoming.get(id)!) {
      if (!usable(e)) continue;
      const pES = ES.get(e.from)!;
      const pEF = EF.get(e.from)!;
      const bound =
        e.type === 'FS' ? pEF + e.lag : e.type === 'SS' ? pES + e.lag : e.type === 'FF' ? pEF + e.lag - d : pES + e.lag - d;
      es = Math.max(es, bound);
    }
    const c = t.constraint;
    if (c.type !== 'ASAP' && !c.date) {
      issues.push({ taskId: id, message: 'Vincolo senza data: ignorato' });
    } else if (c.type === 'SNET') {
      es = Math.max(es, cal.indexOnOrAfter(c.date!));
    } else if (c.type === 'FNET') {
      es = Math.max(es, cal.indexOnOrAfter(c.date!) + 1 - d);
    } else if (c.type === 'MSO') {
      const fixed = cal.indexOnOrAfter(c.date!);
      if (fixed < es) issues.push({ taskId: id, message: 'Il vincolo "Deve iniziare il" è in conflitto con i predecessori' });
      es = fixed;
    }
    // Ritardo di livellamento: sposta l'attività dopo i vincoli (non per "Deve iniziare il").
    if (c.type !== 'MSO' || !c.date) {
      const base = es;
      es += Math.max(0, Math.round(t.levelingDelay ?? 0));
      const min = options.minStart?.get(id);
      if (min !== undefined) es = Math.max(es, min);
      delayOf.set(id, es - base);
    }
    ES.set(id, es);
    EF.set(id, es + d);
  }

  const projectStartIdx = leaves.length ? Math.min(0, ...leaves.map((t) => ES.get(t.id)!)) : 0;
  const projectFinishIdx = leaves.length ? Math.max(...leaves.map((t) => EF.get(t.id)!)) : 0;

  // --- Passata all'indietro ---
  const LS = new Map<number, number>();
  const LF = new Map<number, number>();
  for (const id of [...order].reverse()) {
    const t = byId.get(id)!;
    const d = dur(t);
    let lf = projectFinishIdx;
    for (const e of outgoing.get(id)!) {
      if (!usable(e)) continue;
      const sLS = LS.get(e.to)!;
      const sLF = LF.get(e.to)!;
      const bound =
        e.type === 'FS' ? sLS - e.lag : e.type === 'SS' ? sLS - e.lag + d : e.type === 'FF' ? sLF - e.lag : sLF - e.lag + d;
      lf = Math.min(lf, bound);
    }
    if (t.constraint.type === 'MSO' && t.constraint.date) lf = Math.min(lf, ES.get(id)! + d);
    LF.set(id, lf);
    LS.set(id, lf - d);
  }

  // --- Margine libero ---
  const freeSlack = new Map<number, number>();
  for (const id of order) {
    let fs = projectFinishIdx - EF.get(id)!;
    for (const e of outgoing.get(id)!) {
      if (!usable(e)) continue;
      const sES = ES.get(e.to)!;
      const sEF = EF.get(e.to)!;
      const gap =
        e.type === 'FS'
          ? sES - (EF.get(id)! + e.lag)
          : e.type === 'SS'
            ? sES - (ES.get(id)! + e.lag)
            : e.type === 'FF'
              ? sEF - (EF.get(id)! + e.lag)
              : sEF - (ES.get(id)! + e.lag);
      fs = Math.min(fs, gap);
    }
    freeSlack.set(id, Math.max(0, fs));
  }

  // --- Risultati per attività (foglie, poi riepiloghi dal basso verso l'alto) ---
  const result = new Map<number, ScheduledTask>();
  const resById = new Map(project.resources.map((r) => [r.id, r]));
  const hours = project.calendar.hoursPerDay;

  const displayDates = (es: number, ef: number, milestone: boolean, hasPreds: boolean) => {
    if (milestone) {
      // Come in Project: una cardine che segue un'attività cade alla fine del giorno precedente.
      const idx = ef > es ? ef - 1 : hasPreds ? es - 1 : es;
      const d = cal.dateOf(idx);
      return { startDate: d, finishDate: d };
    }
    return { startDate: cal.dateOf(es), finishDate: cal.dateOf(Math.max(es, ef - 1)) };
  };

  for (const t of leaves) {
    const id = t.id;
    const info = outline.get(id)!;
    const d = dur(t);
    const isMilestone = d === 0 || !!t.milestone;
    const totalSlack = LS.get(id)! - ES.get(id)!;
    let work = 0;
    let cost = 0;
    for (const a of t.assignments) {
      const r = resById.get(a.resourceId);
      if (!r) continue;
      work += assignmentWork(r, a, d, hours);
      cost += assignmentCost(r, a, d, hours);
    }
    result.set(id, {
      id,
      row: rowOf.get(id)!,
      wbs: info.wbs,
      isSummary: false,
      isMilestone,
      parentId: info.parentId,
      duration: d,
      earlyStart: ES.get(id)!,
      earlyFinish: EF.get(id)!,
      lateStart: LS.get(id)!,
      lateFinish: LF.get(id)!,
      totalSlack,
      freeSlack: freeSlack.get(id)!,
      critical: totalSlack <= 0,
      ...displayDates(ES.get(id)!, EF.get(id)!, isMilestone, t.predecessors.length > 0 || incoming.get(id)!.length > 0),
      percentComplete: clampPct(t.percentComplete),
      levelingDelay: delayOf.get(id) ?? 0,
      work,
      cost,
    });
  }

  for (const t of [...project.tasks].reverse()) {
    const info = outline.get(t.id)!;
    if (!info.isSummary) continue;
    const kids = info.childrenIds.map((c) => result.get(c)!);
    const es = Math.min(...kids.map((k) => k.earlyStart));
    const ef = Math.max(...kids.map((k) => k.earlyFinish));
    const ls = Math.min(...kids.map((k) => k.lateStart));
    const lf = Math.max(...kids.map((k) => k.lateFinish));
    const totalDur = kids.reduce((s, k) => s + k.duration, 0);
    const pct = totalDur > 0 ? kids.reduce((s, k) => s + k.duration * k.percentComplete, 0) / totalDur : kids.reduce((s, k) => s + k.percentComplete, 0) / kids.length;
    const totalSlack = Math.min(...kids.map((k) => k.totalSlack));
    if (t.constraint.type !== 'ASAP') issues.push({ taskId: t.id, message: 'I vincoli sulle attività di riepilogo sono ignorati' });
    result.set(t.id, {
      id: t.id,
      row: rowOf.get(t.id)!,
      wbs: info.wbs,
      isSummary: true,
      isMilestone: false,
      parentId: info.parentId,
      duration: ef - es,
      earlyStart: es,
      earlyFinish: ef,
      lateStart: ls,
      lateFinish: lf,
      totalSlack,
      freeSlack: Math.min(...kids.map((k) => k.freeSlack)),
      critical: totalSlack <= 0,
      startDate: cal.dateOf(es),
      finishDate: cal.dateOf(Math.max(es, ef - 1)),
      percentComplete: Math.round(pct),
      levelingDelay: 0,
      work: kids.reduce((s, k) => s + k.work, 0),
      cost: kids.reduce((s, k) => s + k.cost, 0),
    });
  }

  return {
    tasks: result,
    projectStart: cal.dateOf(projectStartIdx),
    projectFinish: cal.dateOf(Math.max(projectStartIdx, projectFinishIdx - 1)),
    projectDuration: projectFinishIdx - projectStartIdx,
    issues,
  };
}

function clampPct(p: number): number {
  return Math.max(0, Math.min(100, Math.round(p || 0)));
}
