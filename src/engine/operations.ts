import type { Dependency, Project, Resource, Task } from './types';
import { defaultCalendar } from './calendar';
import { normalizeOutlineLevels, subtreeRange } from './wbs';
import { parsePredecessorText } from './links';
import { parseAssignmentText } from './resources';

/** Operazioni di modifica pure: restituiscono sempre un nuovo progetto. */

export function nextId(items: { id: number }[]): number {
  return items.reduce((m, x) => Math.max(m, x.id), 0) + 1;
}

export function emptyProject(start: string, name = 'Nuovo progetto'): Project {
  return { name, start, calendar: defaultCalendar(Number(start.slice(0, 4)) - 1, 7), tasks: [], resources: [] };
}

export function makeTask(id: number, name: string, duration = 1, outlineLevel = 1): Task {
  return { id, name, duration, outlineLevel, predecessors: [], constraint: { type: 'ASAP' }, percentComplete: 0, assignments: [] };
}

/** Inserisce una nuova attività dopo l'indice dato (-1 = in testa), allo stesso livello. */
export function insertTask(p: Project, afterIndex: number, name = 'Nuova attività'): { project: Project; id: number } {
  const id = nextId(p.tasks);
  const level = afterIndex >= 0 && p.tasks[afterIndex] ? p.tasks[afterIndex].outlineLevel : 1;
  const tasks = [...p.tasks];
  tasks.splice(afterIndex + 1, 0, makeTask(id, name, 1, level));
  return { project: { ...p, tasks }, id };
}

export function updateTask(p: Project, id: number, patch: Partial<Task>): Project {
  return { ...p, tasks: p.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) };
}

/** Elimina le attività (e i loro discendenti) e i collegamenti che le riguardano. */
export function deleteTasks(p: Project, ids: number[]): Project {
  const remove = new Set<number>();
  for (const id of ids) {
    const i = p.tasks.findIndex((t) => t.id === id);
    if (i < 0) continue;
    const [a, b] = subtreeRange(p.tasks, i);
    for (let k = a; k < b; k++) remove.add(p.tasks[k].id);
  }
  const tasks = p.tasks
    .filter((t) => !remove.has(t.id))
    .map((t) => ({ ...t, predecessors: t.predecessors.filter((d) => !remove.has(d.predecessorId)) }));
  return { ...p, tasks: normalizeOutlineLevels(tasks) };
}

/** Aumenta il rientro (l'attività diventa figlia della precedente), con i suoi discendenti. */
export function indentTasks(p: Project, ids: number[]): Project {
  let tasks = [...p.tasks];
  for (const id of ids) {
    const i = tasks.findIndex((t) => t.id === id);
    if (i <= 0) continue;
    if (tasks[i].outlineLevel > tasks[i - 1].outlineLevel) continue; // già figlia
    const [a, b] = subtreeRange(tasks, i);
    tasks = tasks.map((t, k) => (k >= a && k < b ? { ...t, outlineLevel: t.outlineLevel + 1 } : t));
  }
  return { ...p, tasks: dropSummaryLinksToChildren(normalizeOutlineLevels(tasks)) };
}

/** Riduce il rientro, con i discendenti. */
export function outdentTasks(p: Project, ids: number[]): Project {
  let tasks = [...p.tasks];
  for (const id of ids) {
    const i = tasks.findIndex((t) => t.id === id);
    if (i < 0 || tasks[i].outlineLevel <= 1) continue;
    const [a, b] = subtreeRange(tasks, i);
    tasks = tasks.map((t, k) => (k >= a && k < b ? { ...t, outlineLevel: t.outlineLevel - 1 } : t));
  }
  return { ...p, tasks: normalizeOutlineLevels(tasks) };
}

/** Rimuove i collegamenti tra un riepilogo e i suoi discendenti, che non hanno senso. */
function dropSummaryLinksToChildren(tasks: Task[]): Task[] {
  const ancestors = new Map<number, Set<number>>();
  const stack: Task[] = [];
  for (const t of tasks) {
    while (stack.length && stack[stack.length - 1].outlineLevel >= t.outlineLevel) stack.pop();
    ancestors.set(t.id, new Set(stack.map((s) => s.id)));
    stack.push(t);
  }
  return tasks.map((t) => {
    const anc = ancestors.get(t.id)!;
    const keep = t.predecessors.filter((d) => !anc.has(d.predecessorId) && !ancestors.get(d.predecessorId)?.has(t.id));
    return keep.length === t.predecessors.length ? t : { ...t, predecessors: keep };
  });
}

/** Collega in sequenza Fine-Inizio le attività nell'ordine dato (come "Collega attività"). */
export function linkTasks(p: Project, ids: number[]): Project {
  let out = p;
  for (let i = 1; i < ids.length; i++) {
    const t = out.tasks.find((x) => x.id === ids[i]);
    if (!t || t.predecessors.some((d) => d.predecessorId === ids[i - 1])) continue;
    out = updateTask(out, t.id, { predecessors: [...t.predecessors, { predecessorId: ids[i - 1], type: 'FS', lag: 0 }] });
  }
  return out;
}

/** Elimina i collegamenti tra le attività selezionate (o tutti i loro predecessori se è una sola). */
export function unlinkTasks(p: Project, ids: number[]): Project {
  const set = new Set(ids);
  return {
    ...p,
    tasks: p.tasks.map((t) => {
      if (!set.has(t.id)) return t;
      const keep = ids.length === 1 ? [] : t.predecessors.filter((d) => !set.has(d.predecessorId));
      return { ...t, predecessors: keep };
    }),
  };
}

/** Imposta i predecessori dal testo della colonna (numeri di riga). Restituisce null se non valido. */
export function setPredecessorsFromText(p: Project, id: number, text: string): Project | null {
  const parsed = parsePredecessorText(text);
  if (!parsed) return null;
  const deps: Dependency[] = [];
  for (const l of parsed) {
    const pred = p.tasks[l.row - 1];
    if (!pred || pred.id === id) return null;
    deps.push({ predecessorId: pred.id, type: l.type, lag: l.lag });
  }
  return updateTask(p, id, { predecessors: deps });
}

/** Imposta le assegnazioni dal testo; crea le risorse mancanti come in Project. */
export function setAssignmentsFromText(p: Project, id: number, text: string): Project | null {
  const parsed = parseAssignmentText(text);
  if (!parsed) return null;
  let resources = [...p.resources];
  const assignments = parsed.map(({ name, units }) => {
    let r = resources.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!r) {
      r = makeResource(nextId(resources), name);
      resources = [...resources, r];
    }
    return { resourceId: r.id, units: units ?? 1 };
  });
  return { ...updateTask({ ...p, resources }, id, { assignments }) };
}

export function makeResource(id: number, name: string): Resource {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
    .slice(0, 3);
  return { id, name, type: 'work', initials, group: '', maxUnits: 1, standardRate: 0, costPerUse: 0 };
}

export function addResource(p: Project, name = 'Nuova risorsa'): Project {
  return { ...p, resources: [...p.resources, makeResource(nextId(p.resources), name)] };
}

export function updateResource(p: Project, id: number, patch: Partial<Resource>): Project {
  return { ...p, resources: p.resources.map((r) => (r.id === id ? { ...r, ...patch } : r)) };
}

export function deleteResource(p: Project, id: number): Project {
  return {
    ...p,
    resources: p.resources.filter((r) => r.id !== id),
    tasks: p.tasks.map((t) => ({ ...t, assignments: t.assignments.filter((a) => a.resourceId !== id) })),
  };
}

/** Controllo minimo di un file di progetto caricato. */
export function validateProject(x: unknown): x is Project {
  const p = x as Project;
  return (
    !!p &&
    typeof p.name === 'string' &&
    typeof p.start === 'string' &&
    Array.isArray(p.tasks) &&
    Array.isArray(p.resources) &&
    !!p.calendar &&
    Array.isArray(p.calendar.workingWeekdays)
  );
}
