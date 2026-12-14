import type { Project, ResourceType, ScheduleResult } from '../engine';
import { addResource, deleteResource, formatCurrency, formatHours, resourceUsage, updateResource } from '../engine';
import { EditableCell } from './EditableCell';

const TYPE_LABEL: Record<ResourceType, string> = { work: 'Lavoro', material: 'Materiale', cost: 'Costo' };

interface Props {
  project: Project;
  sched: ScheduleResult;
  apply: (fn: (p: Project) => Project | null) => void;
}

const num = (v: string) => {
  const n = Number(v.replace('€', '').replace('%', '').replace(/\./g, '').replace(',', '.').trim());
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** Equivalente del "Foglio risorse" di Project, con uso e sovrallocazioni. */
export function ResourceSheet({ project, sched, apply }: Props) {
  const usage = resourceUsage(project, sched);
  return (
    <div className="resource-sheet">
      <table>
        <thead>
          <tr>
            <th></th>
            <th>Nome risorsa</th>
            <th>Tipo</th>
            <th>Etichetta materiale</th>
            <th>Sigla</th>
            <th>Gruppo</th>
            <th>Disp. max</th>
            <th>Tariffa std.</th>
            <th>Costo/uso</th>
            <th>Lavoro</th>
            <th>Costo</th>
            <th>Picco</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {project.resources.map((r, i) => {
            const u = usage.get(r.id)!;
            const over = u.overallocatedDays.length > 0;
            return (
              <tr key={r.id} className={over ? 'overallocated' : ''}>
                <td className="rownum">
                  {over ? (
                    <span className="warn" title={`Sovrallocata in ${u.overallocatedDays.length} giorni, dal ${u.overallocatedDays[0]}`}>
                      ⚠
                    </span>
                  ) : null}
                  {i + 1}
                </td>
                <td>
                  <EditableCell value={r.name} onCommit={(v) => (v.trim() ? apply((p) => updateResource(p, r.id, { name: v.trim() })) : false)} />
                </td>
                <td>
                  <select value={r.type} onChange={(e) => apply((p) => updateResource(p, r.id, { type: e.target.value as ResourceType }))}>
                    {Object.entries(TYPE_LABEL).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <EditableCell value={r.materialLabel ?? ''} onCommit={r.type === 'material' ? (v) => apply((p) => updateResource(p, r.id, { materialLabel: v.trim() })) : undefined} />
                </td>
                <td>
                  <EditableCell value={r.initials} onCommit={(v) => apply((p) => updateResource(p, r.id, { initials: v.trim() }))} />
                </td>
                <td>
                  <EditableCell value={r.group} onCommit={(v) => apply((p) => updateResource(p, r.id, { group: v.trim() }))} />
                </td>
                <td>
                  <EditableCell
                    value={r.type === 'work' ? `${Math.round(r.maxUnits * 100)}%` : ''}
                    align="right"
                    onCommit={
                      r.type === 'work'
                        ? (v) => {
                            const n = num(v);
                            if (n === null) return false;
                            apply((p) => updateResource(p, r.id, { maxUnits: n / 100 }));
                          }
                        : undefined
                    }
                  />
                </td>
                <td>
                  <EditableCell
                    value={r.type === 'cost' ? '' : `${formatCurrency(r.standardRate)}${r.type === 'work' ? '/h' : ''}`}
                    align="right"
                    onCommit={
                      r.type === 'cost'
                        ? undefined
                        : (v) => {
                            const n = num(v.replace('/h', ''));
                            if (n === null) return false;
                            apply((p) => updateResource(p, r.id, { standardRate: n }));
                          }
                    }
                  />
                </td>
                <td>
                  <EditableCell
                    value={formatCurrency(r.costPerUse)}
                    align="right"
                    onCommit={(v) => {
                      const n = num(v);
                      if (n === null) return false;
                      apply((p) => updateResource(p, r.id, { costPerUse: n }));
                    }}
                  />
                </td>
                <td className="num">{r.type === 'work' ? formatHours(u.totalWork) : ''}</td>
                <td className="num">{formatCurrency(u.totalCost)}</td>
                <td className="num">{r.type === 'work' ? `${Math.round(u.peakUnits * 100)}%` : ''}</td>
                <td>
                  <button className="icon" title="Elimina risorsa" onClick={() => apply((p) => deleteResource(p, r.id))}>
                    ✕
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <button onClick={() => apply((p) => addResource(p))}>+ Aggiungi risorsa</button>
      <p className="hint">
        Assegna le risorse dalla colonna "Nomi risorse" del Gantt, ad es. <code>Squadra edile[50%];Calcestruzzo C25/30[40]</code>. I nomi nuovi
        creano la risorsa automaticamente. Le righe con ⚠ sono sovrallocate (impegno oltre la disponibilità massima).
      </p>
    </div>
  );
}
