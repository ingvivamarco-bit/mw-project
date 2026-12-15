import { useState } from 'react';
import type { Project, ScheduleResult, Task } from '../engine';
import {
  WorkCalendar,
  formatRelativeDay,
  parseRelativeDay,
  formatAssignments,
  formatDateIT,
  formatDuration,
  formatPredecessors,
  parseDateIT,
  parseDuration,
  setAssignmentsFromText,
  setPredecessorsFromText,
  updateTask,
} from '../engine';
import { EditableCell } from './EditableCell';

export const ROW_HEIGHT = 26;
/** Altezza delle righe con il nome attività su due righe. */
export const ROW_HEIGHT_WRAP = 40;

export function rowHeightOf(p: Project): number {
  return p.view?.wrapNames ? ROW_HEIGHT_WRAP : ROW_HEIGHT;
}

export interface TableLayout {
  compact?: boolean;
  baseline?: boolean;
  nameWidth?: number;
  relative?: boolean;
}

export function layoutOf(p: Project, compact = false, baseline = false): TableLayout {
  return { compact, baseline, nameWidth: p.view?.nameWidth, relative: !!p.view?.relativeDays };
}

interface Props {
  project: Project;
  sched: ScheduleResult;
  rows: Task[];
  selected: Set<number>;
  collapsed: Set<number>;
  issuesByTask: Map<number, string[]>;
  onSelect: (id: number, e: React.MouseEvent) => void;
  onToggleCollapse: (id: number) => void;
  onOpenInfo: (id: number) => void;
  apply: (fn: (p: Project) => Project | null) => void;
  /** Mostra solo le colonne principali (usato in stampa). */
  compact?: boolean;
  /** Variazioni rispetto alla baseline; se presenti, aggiunge le colonne della baseline. */
  variance?: Map<number, { start: number; finish: number } | null>;
}

export const COLUMNS = [
  { key: 'row', label: '', width: 40 },
  { key: 'wbs', label: 'WBS', width: 54 },
  { key: 'name', label: 'Nome attività', width: 240 },
  { key: 'duration', label: 'Durata', width: 64 },
  { key: 'start', label: 'Inizio', width: 96 },
  { key: 'finish', label: 'Fine', width: 96 },
  { key: 'preds', label: 'Predecessori', width: 100 },
  { key: 'res', label: 'Nomi risorse', width: 150 },
  { key: 'pct', label: '% compl.', width: 64 },
  { key: 'slack', label: 'Margine tot.', width: 80 },
];

/** Colonne mostrate quando il progetto ha una baseline. */
export const BASELINE_COLUMNS = [
  { key: 'bfinish', label: 'Fine baseline', width: 96 },
  { key: 'fvar', label: 'Var. fine', width: 64 },
];

/** Colonne nascoste nella stampa "solo colonne principali". */
const SECONDARY = new Set(['preds', 'res', 'pct', 'slack', 'bfinish', 'fvar']);

export function visibleColumns({ compact = false, baseline = false, nameWidth, relative = false }: TableLayout = {}) {
  const all = (baseline ? [...COLUMNS, ...BASELINE_COLUMNS] : COLUMNS).map((c) => {
    if (c.key === 'name' && nameWidth) return { ...c, width: nameWidth };
    if (relative && c.key === 'start') return { ...c, label: 'Giorno inizio', width: 76 };
    if (relative && c.key === 'finish') return { ...c, label: 'Giorno fine', width: 76 };
    if (relative && c.key === 'bfinish') return { ...c, label: 'Fine baseline', width: 76 };
    return c;
  });
  return compact ? all.filter((c) => !SECONDARY.has(c.key)) : all;
}

export function tableWidth(layout: TableLayout = {}): number {
  return visibleColumns(layout).reduce((s, c) => s + c.width, 0);
}

function formatVariance(v: number): string {
  return v === 0 ? '0 g' : `${v > 0 ? '+' : ''}${formatDuration(v)}`;
}

export function TaskTable({ project, sched, rows, selected, collapsed, issuesByTask, onSelect, onToggleCollapse, onOpenInfo, apply, compact = false, variance }: Props) {
  const rowOf = (id: number) => sched.tasks.get(id)?.row;
  const baseline = !!variance;
  const layout = layoutOf(project, compact, baseline);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const columns = visibleColumns(dragWidth !== null ? { ...layout, nameWidth: dragWidth } : layout);
  const relative = !!layout.relative;
  const rowHeight = rowHeightOf(project);
  const wrap = !!project.view?.wrapNames;
  const cal = new WorkCalendar(project.calendar, project.start);
  const showDate = (iso: string) => (relative ? formatRelativeDay(cal.indexOnOrAfter(iso)) : formatDateIT(iso));
  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const w0 = columns.find((c) => c.key === 'name')!.width;
    let w = w0;
    const move = (ev: MouseEvent) => {
      w = Math.max(120, Math.min(900, Math.round(w0 + ev.clientX - x0)));
      setDragWidth(w);
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      setDragWidth(null);
      if (w !== w0) apply((p) => ({ ...p, view: { ...p.view, nameWidth: w } }));
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  const gridTemplate = columns.map((c) => `${c.width}px`).join(' ');

  return (
    <div className={`task-table ${compact ? 'compact' : ''}`} style={{ width: columns.reduce((w, c) => w + c.width, 0) }}>
      <div className="thead" style={{ gridTemplateColumns: gridTemplate }}>
        {columns.map((c) => (
          <div key={c.key} className={`th ${c.key === 'name' ? 'resizable' : ''}`}>
            {c.label}
            {c.key === 'name' && <span className="col-resizer" onMouseDown={startResize} onDoubleClick={() => apply((p) => ({ ...p, view: { ...p.view, nameWidth: undefined } }))} title="Trascina per cambiare la larghezza (doppio clic: larghezza standard)" />}
          </div>
        ))}
      </div>
      {rows.map((t) => {
        const st = sched.tasks.get(t.id)!;
        const issues = issuesByTask.get(t.id);
        const isSel = selected.has(t.id);
        return (
          <div
            key={t.id}
            className={`tr ${isSel ? 'selected' : ''} ${st.isSummary ? 'summary' : ''} ${st.critical ? 'critical' : ''} ${wrap ? 'wrap' : ''}`}
            style={{ gridTemplateColumns: gridTemplate, height: rowHeight }}
            onMouseDown={(e) => onSelect(t.id, e)}
          >
            <div className="cell rownum" onDoubleClick={() => onOpenInfo(t.id)} title="Doppio clic: Informazioni attività">
              {issues ? <span className="warn" title={issues.join('\n')}>⚠</span> : null}
              {st.row}
            </div>
            <div className="cell readonly mono">{st.wbs}</div>
            <div className="name-cell" style={{ paddingLeft: (t.outlineLevel - 1) * 16 }}>
              {st.isSummary ? (
                <button className="twisty" onMouseDown={(e) => e.stopPropagation()} onClick={() => onToggleCollapse(t.id)}>
                  {collapsed.has(t.id) ? '▸' : '▾'}
                </button>
              ) : (
                <span className="twisty-space" />
              )}
              <EditableCell
                value={t.name}
                className={st.isSummary ? 'bold' : ''}
                onCommit={(v) => {
                  if (!v.trim()) return false;
                  apply((p) => updateTask(p, t.id, { name: v.trim() }));
                }}
              />
            </div>
            <EditableCell
              value={formatDuration(st.duration)}
              align="right"
              onCommit={
                st.isSummary
                  ? undefined
                  : (v) => {
                      const d = parseDuration(v);
                      if (d === null) return false;
                      apply((p) => updateTask(p, t.id, { duration: d }));
                    }
              }
            />
            <EditableCell
              value={showDate(st.startDate)}
              title={t.constraint.type !== 'ASAP' ? 'Attività con vincolo di data' : undefined}
              display={
                <>
                  {t.constraint.type !== 'ASAP' && <span className="constraint-icon">📌</span>}
                  {showDate(st.startDate)}
                </>
              }
              onCommit={
                st.isSummary
                  ? undefined
                  : (v) => {
                      // Con i giorni relativi si scrive "g12"; altrimenti una data.
                      const rel = relative ? parseRelativeDay(v) : null;
                      const iso = rel !== null ? cal.dateOf(rel) : parseDateIT(v);
                      if (!iso) return false;
                      // Come in Project: inserire una data di inizio imposta "Iniziare non prima del".
                      apply((p) => updateTask(p, t.id, { constraint: { type: 'SNET', date: iso } }));
                    }
              }
            />
            <EditableCell value={showDate(st.finishDate)} />
            <EditableCell
              value={formatPredecessors(t.predecessors, rowOf)}
              onCommit={(v) => {
                const next = setPredecessorsFromText(project, t.id, v);
                if (!next) return false;
                apply(() => next);
              }}
            />
            <EditableCell
              value={formatAssignments(t.assignments, project.resources)}
              onCommit={
                st.isSummary
                  ? undefined
                  : (v) => {
                      const next = setAssignmentsFromText(project, t.id, v);
                      if (!next) return false;
                      apply(() => next);
                    }
              }
            />
            <EditableCell
              value={`${st.percentComplete}%`}
              align="right"
              onCommit={
                st.isSummary
                  ? undefined
                  : (v) => {
                      const n = Number(v.replace('%', '').replace(',', '.').trim());
                      if (!Number.isFinite(n) || n < 0 || n > 100) return false;
                      apply((p) => updateTask(p, t.id, { percentComplete: Math.round(n) }));
                    }
              }
            />
            <EditableCell value={formatDuration(st.totalSlack)} align="right" />
            {baseline && <EditableCell value={t.baseline ? showDate(t.baseline.finish) : ''} />}
            {baseline &&
              (() => {
                const v = variance.get(t.id);
                return (
                  <div className={`cell readonly right ${v && v.finish > 0 ? 'late' : v && v.finish < 0 ? 'early' : ''}`} title="Variazione fine rispetto alla baseline (giorni lavorativi)">
                    {v ? formatVariance(v.finish) : ''}
                  </div>
                );
              })()}
          </div>
        );
      })}
    </div>
  );
}
