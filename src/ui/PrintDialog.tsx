import { useState } from 'react';
import type { TitleBlock } from '../engine';
import { todayISO } from '../engine';
import type { Orientation, PaperSize, PrintOptions } from './print';

export type PrintRequest = PrintOptions & { compact: boolean; titleBlock: TitleBlock; showTitleBlock: boolean; showLegend: boolean };

interface Props {
  projectName: string;
  titleBlock?: TitleBlock;
  canExportPdf: boolean;
  onPrint: (req: PrintRequest, mode: 'print' | 'pdf') => void;
  onClose: () => void;
}

/** Finestra "Stampa": formato, adattamento al foglio, colonne, cartiglio. */
export function PrintDialog({ projectName, titleBlock, canExportPdf, onPrint, onClose }: Props) {
  const [paper, setPaper] = useState<PaperSize>('A3');
  const [fit, setFit] = useState<'none' | 'width' | 'page'>('page');
  const [compact, setCompact] = useState(true);
  const [orientation, setOrientation] = useState<Orientation>('landscape');
  const [showTitleBlock, setShowTitleBlock] = useState(true);
  const [showLegend, setShowLegend] = useState(true);
  const [pageNumbers, setPageNumbers] = useState(true);
  const [tb, setTb] = useState<TitleBlock>({
    code: titleBlock?.code ?? '',
    title: titleBlock?.title ?? projectName,
    revision: titleBlock?.revision ?? '00',
    date: titleBlock?.date ?? todayISO(),
    signature: titleBlock?.signature ?? '',
  });
  const field = (key: keyof TitleBlock, label: string, type = 'text') => (
    <div className="form-row">
      <label>{label}</label>
      <input type={type} value={tb[key] ?? ''} onChange={(e) => setTb({ ...tb, [key]: e.target.value })}  />
    </div>
  );
  const footer = [tb.code, tb.title, tb.revision ? `Rev. ${tb.revision}` : ''].filter(Boolean).join(' · ');
  const req: PrintRequest = {
    paper,
    orientation,
    showLegend,
    pageNumbers,
    fitWidth: fit !== 'none',
    onePage: fit === 'page',
    compact,
    titleBlock: tb,
    showTitleBlock,
    footer: pageNumbers && footer ? footer : undefined,
  };
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" style={{ width: 520 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title">Stampa diagramma di Gantt</div>
        <div className="tab-body print-dialog" style={{ minHeight: 0 }}>
          <div className="form-row">
            <label>Formato foglio:</label>
            <select value={paper} onChange={(e) => setPaper(e.target.value as PaperSize)}>
              <option value="A4">A4 (297 × 210 mm)</option>
              <option value="A3">A3 (420 × 297 mm)</option>
              <option value="A2">A2 (594 × 420 mm)</option>
              <option value="A1">A1 (841 × 594 mm)</option>
              <option value="A0">A0 (1189 × 841 mm)</option>
            </select>
            <select value={orientation} onChange={(e) => setOrientation(e.target.value as Orientation)}>
              <option value="landscape">Orizzontale</option>
              <option value="portrait">Verticale</option>
            </select>
          </div>
          <div className="form-row">
            <label>Adattamento:</label>
            <select value={fit} onChange={(e) => setFit(e.target.value as typeof fit)}>
              <option value="page">Adatta a un solo foglio (tavola)</option>
              <option value="width">Adatta alla larghezza (più fogli in altezza)</option>
              <option value="none">Dimensione reale (più fogli)</option>
            </select>
          </div>
          <div className="form-row">
            <label className="check">
              <input type="checkbox" checked={compact} onChange={(e) => setCompact(e.target.checked)} /> Solo colonne principali (WBS, nome, durata, inizio, fine)
            </label>
          </div>
          <div className="form-row">
            <label className="check">
              <input type="checkbox" checked={showTitleBlock} onChange={(e) => setShowTitleBlock(e.target.checked)} /> Cartiglio MW Project
            </label>
            <label className="check">
              <input type="checkbox" checked={showLegend} onChange={(e) => setShowLegend(e.target.checked)} /> Legenda
            </label>
            <label className="check">
              <input type="checkbox" checked={pageNumbers} onChange={(e) => setPageNumbers(e.target.checked)} /> Numeri di pagina e codice a piè di pagina
            </label>
          </div>
          {field('code', 'Codice elaborato:')}
          {field('title', 'Titolo:')}
          {field('revision', 'Revisione:')}
          {field('date', 'Data:', 'date')}
          {field('signature', 'Firma / redatto da:')}
          <p className="hint">
            I dati del cartiglio vengono salvati nel progetto; il PDF prende il nome dal codice elaborato e viene proposto nella cartella del progetto. La scala cronologica è quella scelta in "Formato".
            {!canExportPdf && ' Per un PDF scegli "Salva come PDF" o "Microsoft Print to PDF" come stampante, con lo stesso formato del foglio.'}
          </p>
        </div>
        <div className="modal-actions">
          {canExportPdf && <button onClick={() => onPrint(req, 'pdf')}>Salva PDF…</button>}
          <button className="primary" onClick={() => onPrint(req, 'print')}>
            Stampa…
          </button>
          <button onClick={onClose}>Annulla</button>
        </div>
      </div>
    </div>
  );
}
