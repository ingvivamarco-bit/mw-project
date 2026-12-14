import { useCallback, useEffect, useReducer } from 'react';
import { sampleProject, validateProject, type Project } from '../engine';

const STORAGE_KEY = 'mw-project:current';
const MAX_HISTORY = 100;

interface State {
  past: Project[];
  present: Project;
  future: Project[];
}

type Action =
  | { type: 'apply'; fn: (p: Project) => Project | null }
  | { type: 'replace'; project: Project }
  | { type: 'undo' }
  | { type: 'redo' };

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'apply': {
      const next = a.fn(s.present);
      if (!next || next === s.present) return s;
      return { past: [...s.past, s.present].slice(-MAX_HISTORY), present: next, future: [] };
    }
    case 'replace':
      return { past: [], present: a.project, future: [] };
    case 'undo':
      if (!s.past.length) return s;
      return { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] };
    case 'redo':
      if (!s.future.length) return s;
      return { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) };
  }
}

function load(): Project {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (validateProject(p)) return p;
    }
  } catch {
    /* progetto salvato illeggibile: si riparte dall'esempio */
  }
  return sampleProject();
}

/** Stato del progetto con annulla/ripeti e salvataggio automatico nel browser. */
export function useProjectStore() {
  const [state, dispatch] = useReducer(reducer, undefined, () => ({ past: [], present: load(), future: [] }));

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.present));
    } catch {
      /* archiviazione del browser non disponibile: si continua senza salvataggio automatico */
    }
  }, [state.present]);

  const apply = useCallback((fn: (p: Project) => Project | null) => dispatch({ type: 'apply', fn }), []);
  const replace = useCallback((project: Project) => dispatch({ type: 'replace', project }), []);
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);

  return { project: state.present, apply, replace, undo, redo, canUndo: state.past.length > 0, canRedo: state.future.length > 0 };
}

import './print';

export function projectFileName(p: Project): string {
  return `${p.name.replace(/[^\w\- ]+/g, '').trim() || 'progetto'}.mwp.json`;
}

/**
 * Salva il progetto su file. Nella versione desktop usa la finestra "Salva con nome";
 * nel browser scarica il file. Restituisce il percorso salvato (desktop) o null.
 */
export async function downloadProject(p: Project): Promise<string | null> {
  const json = JSON.stringify(p, null, 2);
  if (window.mwDesktop) return window.mwDesktop.saveProject(projectFileName(p), json);
  const blob = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = projectFileName(p);
  a.click();
  // Il browser può leggere il file anche dopo il clic (es. mentre chiede dove salvarlo).
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return null;
}

export async function readProjectFile(file: File): Promise<Project> {
  const p = JSON.parse(await file.text());
  if (!validateProject(p)) throw new Error('Il file non è un progetto valido');
  return p;
}

/** Salva un file di testo: finestra "Salva con nome" nel desktop, download nel browser. */
export async function saveTextFile(name: string, content: string, filterName: string, extension: string, mime: string): Promise<string | null> {
  if (window.mwDesktop?.saveTextFile) return window.mwDesktop.saveTextFile(name, content, filterName, extension);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return null;
}
