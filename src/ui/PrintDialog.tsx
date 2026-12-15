import { useState } from 'react';
import type { TitleBlock } from '../engine';
import { todayISO } from '../engine';
import type { PaperSize, PrintOptions } from './print';

export type PrintRequest = PrintOptions & { compact: boolean; titleBlock: TitleBlock; showTitleBlock: boolean };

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
  const [showTitleBlock, setShowTitleBlock] = useState(true);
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
      <input type={type} value={tb[key] ?? ''} onChange={(e) => setTb({ ...tb, [key]: e.target.value })} disabled={!showTitleBlock} />
    </div>
  );
  const footer = [tb.code, tb.title, tb.revision ? `Rev. ${tb.revision}` : ''].filter(Boolean).join(' · ');
  const req: PrintRequest = {
    paper,
    fitWidth: fit !== 'none',
    onePage: fit === 'page',
    compact,
    titleBlock: tb,
    showTitleBlock,
    footer: showTitleBlock ? footer : undefined,
  };
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" style={{ width: 520 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title">Stampa diagramma di Gantt</div>
        <div className="tab-body print-dialog" style={{ minHeight: 0 }}>
          <div className="form-row">
            <label>Formato foglio:</label>
            <select value={paper} onChange={(e) => setPaper(e.target.value as PaperSize)}>
              <option value="A4">A4 orizzontale</option>
              <option value="A3">A3 orizzontale</option>
              <option value="A2">A2 orizzontale</option>
              <option value="A1">A1 orizzontale</option>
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
              <input type="checkbox" checked={showTitleBlock} onChange={(e) => setShowTitleBlock(e.target.checked)} /> Cartiglio, legenda e numeri di pagina
            </label>
          </div>
          {field('code', 'Codice elaborato:')}
          {field('title', 'Titolo:')}
          {field('revision', 'Revisione:')}
          {field('date', 'Data:', 'date')}
          {field('signature', 'Firma / redatto da:')}
          <p className="hint">
            I dati del cartiglio vengono salvati nel progetto. La scala cronologica è quella scelta in "Formato".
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
