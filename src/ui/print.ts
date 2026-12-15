/** Stampa e esportazione PDF del Gantt. */

export type PaperSize = 'A4' | 'A3' | 'A2' | 'A1';

/** Lato lungo del foglio in mm (stampa orizzontale). */
const PAPER_LONG_MM: Record<PaperSize, number> = { A4: 297, A3: 420, A2: 594, A1: 841 };
/** Lato corto del foglio in mm. */
const PAPER_SHORT_MM: Record<PaperSize, number> = { A4: 210, A3: 297, A2: 420, A1: 594 };

/** Margine laterale in mm. */
const SIDE_MARGIN_MM = 8;

/** Larghezza stampabile in px CSS (96 dpi) in orizzontale. */
export function printableWidthPx(paper: PaperSize): number {
  return ((PAPER_LONG_MM[paper] - 2 * SIDE_MARGIN_MM) / 25.4) * 96;
}

/** Altezza stampabile in px CSS (margini 8 mm sopra e 12 mm sotto). */
export function printableHeightPx(paper: PaperSize): number {
  return ((PAPER_SHORT_MM[paper] - 20) / 25.4) * 96;
}

export interface PrintOptions {
  paper: PaperSize;
  /** Riduce il contenuto per farlo stare nella larghezza della pagina. */
  fitWidth: boolean;
  /** Riduce il contenuto anche in altezza, per avere un solo foglio. */
  onePage?: boolean;
  /** Testo ripetuto in basso a sinistra su ogni pagina (codice, titolo, revisione). */
  footer?: string;
}

/** Stringa CSS tra virgolette, con caratteri speciali protetti. */
export function cssString(text: string): string {
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ')}"`;
}

/** Regola @page: formato, margini, piè di pagina con testo e numero di pagina. */
export function pageRule(opts: PrintOptions): string {
  const footer = opts.footer ? `@bottom-left { content: ${cssString(opts.footer)}; font: 9pt 'Segoe UI', sans-serif; color: #333; }` : '';
  return (
    `@page { size: ${opts.paper} landscape; margin: 8mm ${SIDE_MARGIN_MM}mm 12mm; ` +
    `${footer} @bottom-right { content: "Pag. " counter(page) " di " counter(pages); font: 9pt 'Segoe UI', sans-serif; color: #333; } }`
  );
}

/**
 * Prepara il documento per la stampa: formato pagina e fattore di scala.
 * Restituisce una funzione che ripristina lo stato precedente.
 */
export function preparePrint(opts: PrintOptions, contentWidth: number, contentHeight = 0, reservedHeight = 0): () => void {
  const style = document.createElement('style');
  style.id = 'mw-print-page';
  style.textContent = pageRule(opts);
  document.head.appendChild(style);
  const zoom = printZoom(opts, contentWidth, contentHeight, reservedHeight);
  document.documentElement.style.setProperty('--print-zoom', String(zoom));
  return () => {
    style.remove();
    document.documentElement.style.removeProperty('--print-zoom');
  };
}

/**
 * Fattore di scala per far stare il contenuto nel foglio (mai ingrandito).
 * reservedHeight: altezza in px di ciò che non viene scalato (cartiglio).
 */
export function printZoom(opts: PrintOptions, contentWidth: number, contentHeight: number, reservedHeight = 0): number {
  let zoom = 1;
  if (opts.fitWidth || opts.onePage) zoom = Math.min(zoom, printableWidthPx(opts.paper) / Math.max(1, contentWidth));
  // 2% di margine per arrotondamenti di Chrome.
  if (opts.onePage && contentHeight > 0) zoom = Math.min(zoom, (0.98 * (printableHeightPx(opts.paper) - reservedHeight)) / contentHeight);
  return zoom;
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
