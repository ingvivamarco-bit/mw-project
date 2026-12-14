import type { Task } from './types';

export interface OutlineInfo {
  wbs: string;
  parentId: number | null;
  isSummary: boolean;
  childrenIds: number[];
}

/**
 * Calcola codici WBS, padri e figli dalla sequenza dei livelli di struttura.
 * Un livello che salta in avanti di più di uno viene trattato come figlio diretto.
 */
export function computeOutline(tasks: Task[]): Map<number, OutlineInfo> {
  const result = new Map<number, OutlineInfo>();
  const stack: { id: number; level: number }[] = [];
  const counters: number[] = [];
  for (const t of tasks) {
    while (stack.length && stack[stack.length - 1].level >= t.outlineLevel) stack.pop();
    const depth = stack.length; // livello effettivo - 1
    counters.length = depth + 1;
    counters[depth] = (counters[depth] ?? 0) + 1;
    const parent = stack.length ? stack[stack.length - 1].id : null;
    result.set(t.id, { wbs: counters.slice(0, depth + 1).join('.'), parentId: parent, isSummary: false, childrenIds: [] });
    if (parent !== null) {
      const p = result.get(parent)!;
      p.isSummary = true;
      p.childrenIds.push(t.id);
    }
    stack.push({ id: t.id, level: t.outlineLevel });
  }
  return result;
}

/** Livello effettivo (1-based) di ogni attività, dopo la normalizzazione dei salti. */
export function normalizeOutlineLevels(tasks: Task[]): Task[] {
  const levels: number[] = [];
  return tasks.map((t, i) => {
    const prev = i === 0 ? 0 : levels[i - 1];
    const level = Math.max(1, Math.min(t.outlineLevel, prev + 1));
    levels.push(level);
    return level === t.outlineLevel ? t : { ...t, outlineLevel: level };
  });
}

/** Indici [inizio, fine) del blocco formato dall'attività e dai suoi discendenti. */
export function subtreeRange(tasks: Task[], index: number): [number, number] {
  const level = tasks[index].outlineLevel;
  let end = index + 1;
  while (end < tasks.length && tasks[end].outlineLevel > level) end++;
  return [index, end];
}
