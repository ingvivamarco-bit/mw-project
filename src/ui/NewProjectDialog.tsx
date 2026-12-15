import { useMemo, useState } from 'react';
import { emptyProject, PROJECT_TEMPLATES, schedule, type Project, type ProjectTemplate } from '../engine';

interface Props {
  /** Il progetto aperto ha attività: la scelta lo sostituisce. */
  replacing: boolean;
  defaultStart: string;
  onCreate: (p: Project) => void;
  onOpenFile: () => void;
  onImportXml: () => void;
  onClose: () => void;
}

/** Primo lunedì da oggi in poi (ISO). */
export function nextMonday(todayIso: string): string {
  const d = new Date(`${todayIso}T12:00:00`);
  const add = (8 - d.getDay()) % 7;
  d.setDate(d.getDate() + add);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Anteprima: mini Gantt del modello. */
function Preview({ template }: { template: ProjectTemplate }) {
  const bars = useMemo(() => {
    const p = template.create('2027-03-01');
    const s = schedule(p);
    const total = Math.max(1, s.projectDuration);
    return p.tasks.slice(0, 18).map((t) => {
      const st = s.tasks.get(t.id)!;
      return { x: st.earlyStart / total, w: Math.max(0, st.earlyFinish - st.earlyStart) / total, summary: st.isSummary, milestone: st.isMilestone, critical: st.critical };
    });
  }, [template]);
  const W = 180;
  const H = 96;
  const rowH = Math.min(7, H / bars.length);
  return (
    <svg width={W} height={H} className="tpl-preview" aria-hidden>
      {bars.map((b, i) => {
        const y = 4 + i * rowH;
        const x = 6 + b.x * (W - 12);
        if (b.milestone) return <rect key={i} x={x - 2.5} y={y} width={5} height={5} transform={`rotate(45 ${x} ${y + 2.5})`} fill="var(--milestone)" />;
        if (b.summary) return <rect key={i} x={x} y={y + 1} width={Math.max(2, b.w * (W - 12))} height={2.5} fill="var(--summary)" />;
        return <rect key={i} x={x} y={y} width={Math.max(2, b.w * (W - 12))} height={rowH - 2} rx={1} fill={b.critical ? 'var(--critical)' : 'var(--bar)'} />;
      })}
    </svg>
  );
}

/** Schermata "Nuovo": progetto vuoto, da file, da XML di Project o da un modello. */
export function NewProjectDialog({ replacing, defaultStart, onCreate, onOpenFile, onImportXml, onClose }: Props) {
  const [start, setStart] = useState(defaultStart);
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal new-dialog" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title">Nuovo</div>
        <div className="tab-body" style={{ minHeight: 0 }}>
          <div className="new-top">
            <button className="tpl-card" onClick={() => onCreate(emptyProject(start))}>
              <span className="tpl-icon">＋</span>
              <strong>Progetto vuoto</strong>
            </button>
            <button className="tpl-card" onClick={onOpenFile}>
              <span className="tpl-icon">📂</span>
              <strong>Da progetto esistente…</strong>
              <small>File .mwp.json salvato</small>
            </button>
            <button className="tpl-card" onClick={onImportXml}>
              <span className="tpl-icon">⇪</span>
              <strong>Da Microsoft Project…</strong>
              <small>File XML (Salva con nome → Formato XML)</small>
            </button>
            <div className="new-start">
              <label>
                Inizio lavori
                <input type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} />
              </label>
              {replacing && <p className="hint">Il progetto aperto verrà sostituito; con Ctrl+Z torni indietro.</p>}
            </div>
          </div>
          <div className="tpl-section">Modelli</div>
          <div className="tpl-grid">
            {PROJECT_TEMPLATES.map((t) => (
              <button key={t.id} className="tpl-card model" onClick={() => onCreate(t.create(start))} title={t.description}>
                <Preview template={t} />
                <strong>{t.name}</strong>
                <small>{t.description}</small>
              </button>
            ))}
          </div>
          <p className="hint">Le durate dei modelli sono indicative: adattale al progetto. I modelli usano il calendario lun-ven con le festività nazionali.</p>
        </div>
        <div className="modal-actions">
          <button onClick={onClose}>Annulla</button>
        </div>
      </div>
    </div>
  );
}
