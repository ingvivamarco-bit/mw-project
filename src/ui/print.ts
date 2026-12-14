/** Stampa e esportazione PDF del Gantt. */

export type PaperSize = 'A4' | 'A3';

/** Larghezza stampabile in px CSS (96 dpi) in orizzontale, con margini di 8 mm per lato. */
const PRINTABLE_WIDTH_PX: Record<PaperSize, number> = {
  A4: ((297 - 16) / 25.4) * 96,
  A3: ((420 - 16) / 25.4) * 96,
};

export interface PrintOptions {
  paper: PaperSize;
  /** Riduce il contenuto per farlo stare nella larghezza della pagina. */
  fitWidth: boolean;
}

/**
 * Prepara il documento per la stampa: formato pagina e fattore di scala.
 * Restituisce una funzione che ripristina lo stato precedente.
 */
export function preparePrint(opts: PrintOptions, contentWidth: number): () => void {
  const style = document.createElement('style');
  style.id = 'mw-print-page';
  style.textContent = `@page { size: ${opts.paper} landscape; margin: 8mm; }`;
  document.head.appendChild(style);
  const zoom = opts.fitWidth ? Math.min(1, PRINTABLE_WIDTH_PX[opts.paper] / Math.max(1, contentWidth)) : 1;
  document.documentElement.style.setProperty('--print-zoom', String(zoom));
  return () => {
    style.remove();
    document.documentElement.style.removeProperty('--print-zoom');
  };
}

declare global {
  interface Window {
    mwDesktop?: {
      saveProject: (suggestedName: string, content: string) => Promise<string | null>;
      exportPdf?: (suggestedName: string) => Promise<string | null>;
      saveTextFile?: (suggestedName: string, content: string, filterName: string, extension: string) => Promise<string | null>;
    };
  }
}
