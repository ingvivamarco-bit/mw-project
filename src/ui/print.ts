/** Stampa e esportazione PDF del Gantt. */

export type PaperSize = 'A4' | 'A3' | 'A2' | 'A1' | 'A0';
export type Orientation = 'landscape' | 'portrait';

/** Lati dei fogli UNI EN ISO 216 in mm: [lato lungo, lato corto]. */
const PAPER_MM: Record<PaperSize, [number, number]> = {
  A4: [297, 210],
  A3: [420, 297],
  A2: [594, 420],
  A1: [841, 594],
  A0: [1189, 841],
};

/** Margini in mm: in basso più spazio per i numeri di pagina. */
const MARGIN_MM = 8;
const MARGIN_BOTTOM_NUMBERS_MM = 12;

export interface PrintOptions {
  paper: PaperSize;
  /** Orizzontale se assente. */
  orientation?: Orientation;
  /** Riduce il contenuto per farlo stare nella larghezza della pagina. */
  fitWidth: boolean;
  /** Riduce il contenuto anche in altezza, per avere un solo foglio. */
  onePage?: boolean;
  /** Testo ripetuto in basso a sinistra su ogni pagina (codice, titolo, revisione). */
  footer?: string;
  /** "Pag. n di N" in basso a destra (predefinito sì). */
  pageNumbers?: boolean;
}

/** Larghezza e altezza del foglio in mm secondo l'orientamento. */
export function pageSizeMm(paper: PaperSize, orientation: Orientation = 'landscape'): { width: number; height: number } {
  const [long, short] = PAPER_MM[paper];
  return orientation === 'portrait' ? { width: short, height: long } : { width: long, height: short };
}

const mmToPx = (mm: number) => (mm / 25.4) * 96;
const bottomMargin = (opts: PrintOptions) => (opts.pageNumbers === false && !opts.footer ? MARGIN_MM : MARGIN_BOTTOM_NUMBERS_MM);

/** Larghezza stampabile in px CSS (96 dpi). */
export function printableWidthPx(paper: PaperSize, orientation: Orientation = 'landscape'): number {
  return mmToPx(pageSizeMm(paper, orientation).width - 2 * MARGIN_MM);
}

/** Altezza stampabile in px CSS. */
export function printableHeightPx(paper: PaperSize, orientation: Orientation = 'landscape', bottomMm = MARGIN_BOTTOM_NUMBERS_MM): number {
  return mmToPx(pageSizeMm(paper, orientation).height - MARGIN_MM - bottomMm);
}

/** Stringa CSS tra virgolette, con caratteri speciali protetti. */
export function cssString(text: string): string {
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ')}"`;
}

/**
 * Regola @page: formato in mm (Chromium non riconosce i nomi A2/A1/A0, che finirebbero in Letter),
 * margini, piè di pagina con testo e numero di pagina.
 */
export function pageRule(opts: PrintOptions): string {
  const { width, height } = pageSizeMm(opts.paper, opts.orientation);
  const font = "font: 9pt 'Segoe UI', sans-serif; color: #333;";
  const footer = opts.footer ? `@bottom-left { content: ${cssString(opts.footer)}; ${font} }` : '';
  const numbers = opts.pageNumbers === false ? '' : `@bottom-right { content: "Pag. " counter(page) " di " counter(pages); ${font} }`;
  return `@page { size: ${width}mm ${height}mm; margin: ${MARGIN_MM}mm ${MARGIN_MM}mm ${bottomMargin(opts)}mm; ${footer} ${numbers} }`;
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
 * reservedHeight: altezza in px di ciò che non viene scalato (cartiglio e legenda).
 */
export function printZoom(opts: PrintOptions, contentWidth: number, contentHeight: number, reservedHeight = 0): number {
  let zoom = 1;
  if (opts.fitWidth || opts.onePage) zoom = Math.min(zoom, printableWidthPx(opts.paper, opts.orientation) / Math.max(1, contentWidth));
  // 3% di margine per arrotondamenti di Chromium.
  if (opts.onePage && contentHeight > 0)
    zoom = Math.min(zoom, (0.97 * (printableHeightPx(opts.paper, opts.orientation, bottomMargin(opts)) - reservedHeight)) / contentHeight);
  return zoom;
}

declare global {
  interface Window {
    mwDesktop?: {
      saveProject: (suggestedName: string, content: string, folder?: string | null) => Promise<string | null>;
      /** Formato in mm passato a printToPDF; folder: cartella proposta. */
      exportPdf?: (suggestedName: string, page?: { widthMm: number; heightMm: number }, folder?: string | null) => Promise<string | null>;
      /** Percorso completo di un file scelto con la finestra Apri (solo versione desktop). */
      pathForFile?: (file: File) => string;
      saveTextFile?: (suggestedName: string, content: string, filterName: string, extension: string, folder?: string | null) => Promise<string | null>;
    };
  }
}
