import { useCallback, useEffect, useReducer } from 'react';
import { safeFileName, sampleProject, validateProject, type Project } from '../engine';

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

/** Nome base proposto per i file: quello del file aperto o il titolo senza caratteri speciali. */
export function fileBaseName(p: Project, openedFile: string | null): string {
  return openedFile ? openedFile : safeFileName(p.name);
}

/** Toglie cartella ed estensione (.mwp.json, .json, .xml, .pdf) da un nome o percorso di file. */
export function stripFileName(pathOrName: string): string {
  const name = pathOrName.split(/[\\/]/).pop() ?? pathOrName;
  return name.replace(/\.(mwp\.json|json|xml|pdf)$/i, '');
}

/**
 * Salva il progetto su file. Nella versione desktop usa la finestra "Salva con nome";
 * nel browser scarica il file. Restituisce il percorso salvato (desktop) o null.
 */
export async function downloadProject(p: Project, baseName: string, folder?: string | null): Promise<string | null> {
  const json = JSON.stringify(p, null, 2);
  const fileName = `${baseName}.mwp.json`;
  if (window.mwDesktop) return window.mwDesktop.saveProject(fileName, json, folder);
  const blob = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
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
export async function saveTextFile(name: string, content: string, filterName: string, extension: string, mime: string, folder?: string | null): Promise<string | null> {
  if (window.mwDesktop?.saveTextFile) return window.mwDesktop.saveTextFile(name, content, filterName, extension, folder);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return null;
}

/** Cartella di un percorso Windows o POSIX ("" se non c'è). */
export function folderOf(fullPath: string): string {
  const i = Math.max(fullPath.lastIndexOf('\\'), fullPath.lastIndexOf('/'));
  return i > 0 ? fullPath.slice(0, i) : '';
}

const FILE_KEY = 'mw-project-file';

/** Nome e cartella del file aperto, ricordati tra una sessione e l'altra. */
export function loadOpenedFile(): { name: string | null; folder: string | null } {
  try {
    const v = JSON.parse(localStorage.getItem(FILE_KEY) ?? '{}');
    return { name: typeof v.name === 'string' ? v.name : null, folder: typeof v.folder === 'string' ? v.folder : null };
  } catch {
    return { name: null, folder: null };
  }
}

export function storeOpenedFile(name: string | null, folder: string | null): void {
  try {
    localStorage.setItem(FILE_KEY, JSON.stringify({ name, folder }));
  } catch {
    // archiviazione non disponibile: nessun problema, si propone Documenti
  }
}

/** Nome del PDF: codice elaborato del cartiglio se presente, altrimenti il nome base del progetto. */
export function pdfBaseName(p: Project, openedFile: string | null): string {
  const code = p.titleBlock?.code?.trim();
  return code ? safeFileName(code) : fileBaseName(p, openedFile);
}
