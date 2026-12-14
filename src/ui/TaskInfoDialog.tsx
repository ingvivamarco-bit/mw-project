import { useState } from 'react';
import type { ConstraintType, Dependency, LinkType, Project, ScheduleResult, Task } from '../engine';
import { LINK_NAMES_IT, formatDateIT, formatDuration, parseDuration, updateTask } from '../engine';

const CONSTRAINTS: Record<ConstraintType, string> = {
  ASAP: 'Il più presto possibile',
  SNET: 'Iniziare non prima del',
  FNET: 'Finire non prima del',
  MSO: 'Deve iniziare il',
};

interface Props {
  project: Project;
  sched: ScheduleResult;
  taskId: number;
  onClose: () => void;
  apply: (fn: (p: Project) => Project | null) => void;
}

/** Finestra "Informazioni attività": Generale, Predecessori, Avanzate, Note. */
export function TaskInfoDialog({ project, sched, taskId, onClose, apply }: Props) {
  const original = project.tasks.find((t) => t.id === taskId)!;
  const st = sched.tasks.get(taskId)!;
  const [tab, setTab] = useState<'gen' | 'pred' | 'adv' | 'note'>('gen');
  const [draft, setDraft] = useState<Task>(original);
  const [durText, setDurText] = useState(formatDuration(original.duration));
  const others = project.tasks.filter((t) => t.id !== taskId);

  const setDep = (i: number, patch: Partial<Dependency>) =>
    setDraft({ ...draft, predecessors: draft.predecessors.map((d, k) => (k === i ? { ...d, ...patch } : d)) });

  const save = () => {
    const d = parseDuration(durText);
    const next: Task = { ...draft, duration: d ?? draft.duration };
    apply((p) => updateTask(p, taskId, next));
    onClose();
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title">Informazioni attività</div>
        <div className="tabs">
          {(
            [
              ['gen', 'Generale'],
              ['pred', 'Predecessori'],
              ['adv', 'Avanzate'],
              ['note', 'Note'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
        </div>
        <div className="form-row">
          <label>Nome:</label>
          <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} style={{ flex: 1 }} />
          <label>Durata:</label>
          <input value={st.isSummary ? formatDuration(st.duration) : durText} disabled={st.isSummary} onChange={(e) => setDurText(e.target.value)} style={{ width: 70 }} />
        </div>

        {tab === 'gen' && (
          <div className="tab-body">
            <div className="form-row">
              <label>% completamento:</label>
              <input
                type="number"
                min={0}
                max={100}
                value={draft.percentComplete}
                disabled={st.isSummary}
                onChange={(e) => setDraft({ ...draft, percentComplete: Number(e.target.value) })}
                style={{ width: 70 }}
              />
            </div>
            <div className="form-row">
              <label>Inizio:</label>
              <span>{formatDateIT(st.startDate)}</span>
              <label>Fine:</label>
              <span>{formatDateIT(st.finishDate)}</span>
            </div>
            <div className="form-row">
              <label>Margine totale:</label>
              <span>{formatDuration(st.totalSlack)}</span>
              <label>Margine libero:</label>
              <span>{formatDuration(st.freeSlack)}</span>
              {st.critical && <span className="badge critical">Critica</span>}
            </div>
          </div>
        )}

        {tab === 'pred' && (
          <div className="tab-body">
            <table className="dialog-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Nome attività</th>
                  <th>Tipo</th>
                  <th>Ritardo</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {draft.predecessors.map((d, i) => (
                  <tr key={i}>
                    <td>{sched.tasks.get(d.predecessorId)?.row}</td>
                    <td>
                      <select value={d.predecessorId} onChange={(e) => setDep(i, { predecessorId: Number(e.target.value) })}>
                        {others.map((t) => (
                          <option key={t.id} value={t.id}>
                            {sched.tasks.get(t.id)?.row} - {t.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select value={d.type} onChange={(e) => setDep(i, { type: e.target.value as LinkType })}>
                        {(Object.keys(LINK_NAMES_IT) as LinkType[]).map((k) => (
                          <option key={k} value={k}>
                            {LINK_NAMES_IT[k]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input type="number" value={d.lag} onChange={(e) => setDep(i, { lag: Math.round(Number(e.target.value)) })} style={{ width: 60 }} /> g
                    </td>
                    <td>
                      <button className="icon" onClick={() => setDraft({ ...draft, predecessors: draft.predecessors.filter((_, k) => k !== i) })}>
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {others.length > 0 && (
              <button onClick={() => setDraft({ ...draft, predecessors: [...draft.predecessors, { predecessorId: others[0].id, type: 'FS', lag: 0 }] })}>
                + Aggiungi predecessore
              </button>
            )}
          </div>
        )}

        {tab === 'adv' && (
          <div className="tab-body">
            <div className="form-row">
              <label>Tipo di vincolo:</label>
              <select
                value={draft.constraint.type}
                disabled={st.isSummary}
                onChange={(e) => {
                  const type = e.target.value as ConstraintType;
                  setDraft({ ...draft, constraint: type === 'ASAP' ? { type } : { type, date: draft.constraint.date ?? st.startDate } });
                }}
              >
                {Object.entries(CONSTRAINTS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
              <label>Data vincolo:</label>
              <input
                type="date"
                disabled={draft.constraint.type === 'ASAP'}
                value={draft.constraint.date ?? ''}
                onChange={(e) => setDraft({ ...draft, constraint: { ...draft.constraint, date: e.target.value } })}
              />
            </div>
            <div className="form-row">
              <label>Ritardo livellamento:</label>
              <input
                type="number"
                min={0}
                step={1}
                style={{ width: 70 }}
                disabled={st.isSummary || draft.constraint.type === 'MSO'}
                value={draft.levelingDelay ?? 0}
                onChange={(e) => {
                  const v = Math.max(0, Math.round(Number(e.target.value) || 0));
                  setDraft({ ...draft, levelingDelay: v || undefined });
                }}
              />
              <span className="muted">giorni lavorativi</span>
            </div>
            <div className="form-row">
              <label>Codice WBS:</label>
              <span>{st.wbs}</span>
            </div>
            <div className="form-row">
              <label>
                <input type="checkbox" checked={!!draft.milestone} disabled={st.isSummary} onChange={(e) => setDraft({ ...draft, milestone: e.target.checked })} /> Segna come
                attività cardine
              </label>
            </div>
          </div>
        )}

        {tab === 'note' && (
          <div className="tab-body">
            <textarea rows={8} style={{ width: '100%' }} value={draft.notes ?? ''} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
          </div>
        )}

        <div className="modal-actions">
          <button className="primary" onClick={save}>
            OK
          </button>
          <button onClick={onClose}>Annulla</button>
        </div>
      </div>
    </div>
  );
}
