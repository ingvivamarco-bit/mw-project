import { useState } from 'react';
import type { PaperSize, PrintOptions } from './print';

interface Props {
  canExportPdf: boolean;
  onPrint: (opts: PrintOptions & { compact: boolean }, mode: 'print' | 'pdf') => void;
  onClose: () => void;
}

/** Finestra "Stampa": formato, adattamento alla pagina, colonne. */
export function PrintDialog({ canExportPdf, onPrint, onClose }: Props) {
  const [paper, setPaper] = useState<PaperSize>('A3');
  const [fitWidth, setFitWidth] = useState(true);
  const [compact, setCompact] = useState(true);
  const opts = { paper, fitWidth, compact };
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" style={{ width: 460 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title">Stampa diagramma di Gantt</div>
        <div className="tab-body" style={{ minHeight: 0 }}>
          <div className="form-row">
            <label>Formato pagina:</label>
            <select value={paper} onChange={(e) => setPaper(e.target.value as PaperSize)}>
              <option value="A4">A4 orizzontale</option>
              <option value="A3">A3 orizzontale</option>
            </select>
          </div>
          <div className="form-row">
            <label className="check">
              <input type="checkbox" checked={fitWidth} onChange={(e) => setFitWidth(e.target.checked)} /> Adatta alla larghezza della pagina
            </label>
          </div>
          <div className="form-row">
            <label className="check">
              <input type="checkbox" checked={compact} onChange={(e) => setCompact(e.target.checked)} /> Solo colonne principali (WBS, nome, durata, inizio, fine)
            </label>
          </div>
          <p className="hint">
            La scala cronologica è quella scelta in "Formato" (giorni, settimane, mesi). Le attività di riepilogo compresse restano compresse.
            {!canExportPdf && ' Per un PDF scegli "Salva come PDF" o "Microsoft Print to PDF" come stampante.'}
          </p>
        </div>
        <div className="modal-actions">
          {canExportPdf && <button onClick={() => onPrint(opts, 'pdf')}>Salva PDF…</button>}
          <button className="primary" onClick={() => onPrint(opts, 'print')}>
            Stampa…
          </button>
          <button onClick={onClose}>Annulla</button>
        </div>
      </div>
    </div>
  );
}
