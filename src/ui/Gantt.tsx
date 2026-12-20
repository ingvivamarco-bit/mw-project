import { useMemo } from 'react';
import type { Project, ScheduleResult, Task } from '../engine';
import { addDays, dayLetterIT, monthLabelIT, parseISO, weekLabelIT, WorkCalendar, formatDateIT, formatDuration, formatRelativeDay } from '../engine';
import { rowHeightOf } from './TaskTable';

export type Zoom = 'giorni' | 'settimane' | 'mesi';
const DAY_WIDTH: Record<Zoom, number> = { giorni: 22, settimane: 8, mesi: 2.5 };

interface Props {
  project: Project;
  sched: ScheduleResult;
  rows: Task[];
  selected: Set<number>;
  zoom: Zoom;
  showCritical: boolean;
  /** Disegna le barre della baseline sotto quelle attuali. */
  showBaseline?: boolean;
  onSelect: (id: number, e: React.MouseEvent) => void;
}

const HEADER_H = 2 * 18;

function daysBetween(a: string, b: string): number {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86400000);
}

export function Gantt({ project, sched, rows, selected, zoom, showCritical, showBaseline = false, onSelect }: Props) {
  const dayW = DAY_WIDTH[zoom];
  const ROW_HEIGHT = rowHeightOf(project);
  const relative = !!project.view?.relativeDays;
  const hideLinks = !!project.view?.hideLinks;
  const cal = useMemo(() => new WorkCalendar(project.calendar, project.start), [project.calendar, project.start]);
  const showDate = (iso: string) => (relative ? formatRelativeDay(cal.indexOnOrAfter(iso)) : formatDateIT(iso));

  // Intervallo visualizzato. Con i giorni da inizio lavori la scala ha solo i giorni lavorativi
  // (sabati e festivi non occupano spazio) e un margine ridotto: il Gantt sta meglio in un foglio.
  const i0 = relative ? cal.indexOnOrAfter(sched.projectStart) - 2 : 0;
  const iEnd = relative ? cal.indexOnOrAfter(sched.projectFinish) + 3 : 0;
  const from = relative
    ? cal.dateOf(i0)
    : addDays(sched.projectStart < project.start ? sched.projectStart : project.start, -7 - ((parseISO(project.start).getUTCDay() + 6) % 7));
  const to = relative ? cal.dateOf(iEnd) : addDays(sched.projectFinish, 21);
  const totalDays = relative ? iEnd - i0 + 1 : daysBetween(from, to) + 1;
  const width = totalDays * dayW;
  const height = rows.length * ROW_HEIGHT;
  const x = (iso: string) => (relative ? (cal.indexOnOrAfter(iso) - i0) * dayW : daysBetween(from, iso) * dayW);
  const rowIndex = new Map(rows.map((t, i) => [t.id, i]));

  const days = relative ? Array.from({ length: totalDays }, (_, i) => cal.dateOf(i0 + i)) : Array.from({ length: totalDays }, (_, i) => addDays(from, i));
  const today = new Date().toISOString().slice(0, 10);

  // Intestazione a due livelli.
  const top: { label: string; x: number; w: number }[] = [];
  /** Inizi di settimana (scala relativa): linee verticali leggere nel corpo del Gantt. */
  const weekLines: number[] = [];
  const bottom: { label: string; x: number; w: number }[] = [];
  if (relative) {
    // Scala senza date (cronoprogrammi PFTE): settimane di calendario e giorni lavorativi da inizio lavori.
    const week0 = addDays(sched.projectStart, -((parseISO(sched.projectStart).getUTCDay() + 6) % 7));
    const weekNo = (d: string) => Math.floor(daysBetween(week0, d) / 7) + 1;
    // Gruppi di giorni lavorativi consecutivi della stessa settimana.
    const weeks: { n: number; x: number; w: number }[] = [];
    days.forEach((d, i) => {
      const n = weekNo(d);
      const last = weeks[weeks.length - 1];
      if (last && last.n === n) last.w += dayW;
      else weeks.push({ n, x: i * dayW, w: dayW });
    });
    const valid = weeks.filter((w) => w.n >= 1);
    for (const w of valid) weekLines.push(w.x);
    if (zoom === 'giorni') {
      for (const w of valid) top.push({ label: w.w >= 4 * dayW ? `Settimana ${w.n}` : `S${w.n}`, x: w.x, w: w.w });
      days.forEach((_d, i) => {
        if (i0 + i >= 0) bottom.push({ label: String(i0 + i + 1), x: i * dayW, w: dayW });
      });
    } else if (zoom === 'settimane') {
      for (const w of valid) {
        if ((w.n - 1) % 4 === 0) top.push({ label: `Settimane ${w.n}-${w.n + 3}`, x: w.x, w: 0 });
        bottom.push({ label: `S${w.n}`, x: w.x, w: w.w });
      }
    } else {
      for (const w of valid) {
        if ((w.n - 1) % 13 === 0) top.push({ label: `Settimane ${w.n}-${w.n + 12}`, x: w.x, w: 0 });
        if ((w.n - 1) % 4 === 0) bottom.push({ label: `S${w.n}`, x: w.x, w: 0 });
      }
    }
  } else if (zoom === 'giorni') {
    for (const d of days) {
      if (parseISO(d).getUTCDay() === 1 || d === from) top.push({ label: weekLabelIT(d), x: x(d), w: 7 * dayW });
      bottom.push({ label: dayLetterIT(d), x: x(d), w: dayW });
    }
  } else if (zoom === 'settimane') {
    for (const d of days) {
      if (parseISO(d).getUTCDate() === 1 || d === from) top.push({ label: monthLabelIT(d), x: x(d), w: 0 });
      if (parseISO(d).getUTCDay() === 1) bottom.push({ label: String(parseISO(d).getUTCDate()), x: x(d), w: 7 * dayW });
    }
  } else {
    for (const d of days) {
      if ((parseISO(d).getUTCMonth() % 3 === 0 && parseISO(d).getUTCDate() === 1) || d === from)
        top.push({ label: `T${Math.floor(parseISO(d).getUTCMonth() / 3) + 1} ${parseISO(d).getUTCFullYear()}`, x: x(d), w: 0 });
      if (parseISO(d).getUTCDate() === 1) bottom.push({ label: monthLabelIT(d).slice(0, 3), x: x(d), w: 0 });
    }
  }

  const barColor = (critical: boolean) => (showCritical && critical ? 'var(--critical)' : 'var(--bar)');

  return (
    <div className="gantt">
      <svg width={width} height={HEADER_H} className="gantt-header">
        {top.map((h, i) => (
          <g key={`t${i}`}>
            <line x1={h.x} x2={h.x} y1={0} y2={18} stroke="var(--grid)" />
            <text x={h.x + 4} y={13}>
              {h.label}
            </text>
          </g>
        ))}
        {bottom.map((h, i) => (
          <g key={`b${i}`}>
            <line x1={h.x} x2={h.x} y1={18} y2={36} stroke="var(--grid)" />
            <text x={h.x + (zoom === 'giorni' ? dayW / 2 : 3)} y={31} textAnchor={zoom === 'giorni' ? 'middle' : 'start'}>
              {h.label}
            </text>
          </g>
        ))}
        <line x1={0} x2={width} y1={18} y2={18} stroke="var(--grid)" />
      </svg>
      <svg width={width} height={height} className="gantt-body">
        <defs>
          <marker id="arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0,0 L6,3 L0,6 z" fill="var(--link)" />
          </marker>
        </defs>
        {/* Giorni non lavorativi */}
        {weekLines.map((wx) => (
          <line key={`w${wx}`} x1={wx} x2={wx} y1={0} y2={height} stroke="var(--grid)" />
        ))}
        {dayW >= 2 &&
          !relative &&
          days.map((d) =>
            cal.isWorkingDay(d) ? null : <rect key={d} x={x(d)} y={0} width={dayW} height={height} fill="var(--nonworking)" />,
          )}
        {rows.map((t, i) =>
          selected.has(t.id) ? <rect key={`s${t.id}`} x={0} y={i * ROW_HEIGHT} width={width} height={ROW_HEIGHT} fill="var(--row-selected)" /> : null,
        )}
        {!relative && today >= from && today <= to && <line x1={x(today)} x2={x(today)} y1={0} y2={height} stroke="var(--today)" strokeDasharray="4 3" />}

        {/* Collegamenti */}
        {!hideLinks && rows.flatMap((t) =>
          t.predecessors.map((dep) => {
            const a = sched.tasks.get(dep.predecessorId);
            const b = sched.tasks.get(t.id);
            const ia = rowIndex.get(dep.predecessorId);
            const ib = rowIndex.get(t.id);
            if (!a || !b || ia === undefined || ib === undefined) return null;
            const fromEnd = dep.type === 'FS' || dep.type === 'FF';
            const toStart = dep.type === 'FS' || dep.type === 'SS';
            const ax = fromEnd ? x(a.finishDate) + (a.isMilestone ? dayW / 2 : dayW) : x(a.startDate);
            const bx = toStart ? x(b.startDate) + (b.isMilestone ? dayW / 2 : 0) : x(b.finishDate) + dayW;
            const ay = ia * ROW_HEIGHT + ROW_HEIGHT / 2;
            const by = ib * ROW_HEIGHT + (ib > ia ? 5 : ROW_HEIGHT - 5);
            const critical = showCritical && a.critical && b.critical;
            const midX = fromEnd ? Math.max(ax + 6, toStart ? bx : ax + 6) : Math.min(ax - 6, bx);
            const path =
              toStart && bx >= ax + 6
                ? `M${ax},${ay} H${bx} V${by}`
                : `M${ax},${ay} H${midX} V${(ia + (ib > ia ? 1 : 0)) * ROW_HEIGHT} H${toStart ? bx - 8 : bx + 8} V${ib * ROW_HEIGHT + ROW_HEIGHT / 2} H${bx}`;
            return (
              <path
                key={`${dep.predecessorId}-${t.id}`}
                d={path}
                fill="none"
                stroke={critical ? 'var(--critical)' : 'var(--link)'}
                strokeWidth={1}
                markerEnd="url(#arrow)"
              />
            );
          }),
        )}

        {/* Barre della baseline (sotto le barre attuali, come nel Gantt verifica di Project) */}
        {showBaseline &&
          rows.map((t, i) => {
            const b = t.baseline;
            if (!b) return null;
            const y = i * ROW_HEIGHT;
            if (b.duration === 0) {
              const cx = x(b.start) + dayW / 2;
              const cy = y + ROW_HEIGHT - 6;
              return <path key={`b${t.id}`} d={`M${cx},${cy - 4} L${cx + 4},${cy} L${cx},${cy + 4} L${cx - 4},${cy} Z`} fill="var(--baseline)" />;
            }
            const bx0 = x(b.start);
            const bx1 = x(b.finish) + dayW;
            return (
              <rect key={`b${t.id}`} x={bx0} y={y + ROW_HEIGHT - 8} width={Math.max(2, bx1 - bx0)} height={4} fill="var(--baseline)">
                <title>{`Baseline: ${showDate(b.start)} → ${showDate(b.finish)} (${formatDuration(b.duration)})`}</title>
              </rect>
            );
          })}

        {/* Barre */}
        {rows.map((t, i) => {
          const st = sched.tasks.get(t.id)!;
          const y = i * ROW_HEIGHT;
          const x0 = x(st.startDate);
          const x1 = x(st.finishDate) + dayW;
          const tip = `${t.name}\n${showDate(st.startDate)} → ${showDate(st.finishDate)}\nDurata: ${formatDuration(st.duration)} · Margine totale: ${formatDuration(st.totalSlack)}`;
          if (st.isSummary) {
            return (
              <g key={t.id} onMouseDown={(e) => onSelect(t.id, e)}>
                <title>{tip}</title>
                <path
                  d={
                    showBaseline
                      ? `M${x0},${y + 5} H${x1} V${y + 15} L${x1 - 5},${y + 10} H${x0 + 5} L${x0},${y + 15} Z`
                      : `M${x0},${y + 8} H${x1} V${y + 18} L${x1 - 5},${y + 13} H${x0 + 5} L${x0},${y + 18} Z`
                  }
                  fill={showCritical && st.critical ? 'var(--critical)' : 'var(--summary)'}
                />
              </g>
            );
          }
          if (st.isMilestone) {
            const cx = st.duration === 0 ? x(st.startDate) + dayW / 2 : x1;
            const cy = y + ROW_HEIGHT / 2 - (showBaseline && t.baseline ? 3 : 0);
            return (
              <g key={t.id} onMouseDown={(e) => onSelect(t.id, e)}>
                <title>{tip}</title>
                <path d={`M${cx},${cy - 7} L${cx + 7},${cy} L${cx},${cy + 7} L${cx - 7},${cy} Z`} fill={showCritical && st.critical ? 'var(--critical)' : 'var(--milestone)'} />
                <text x={cx + 10} y={cy + 4} className="bar-label">
                  {relative ? showDate(st.startDate) : formatDateIT(st.startDate).slice(4, 9)}
                </text>
              </g>
            );
          }
          const w = Math.max(2, x1 - x0);
          // Come in Project: una linea sottile dall'inizio prima del livellamento.
          const preX = st.levelingDelay > 0 ? x(cal.dateOf(st.earlyStart - st.levelingDelay)) : null;
          return (
            <g key={t.id} onMouseDown={(e) => onSelect(t.id, e)}>
              <title>{st.levelingDelay > 0 ? `${tip}\nRitardo livellamento: ${formatDuration(st.levelingDelay)}` : tip}</title>
              {preX !== null && <line x1={preX} x2={x0} y1={y + ROW_HEIGHT / 2} y2={y + ROW_HEIGHT / 2} stroke="var(--leveling)" strokeWidth={1.5} />}
              <rect x={x0} y={y + (showBaseline ? 4 : 6)} width={w} height={ROW_HEIGHT - (showBaseline ? 14 : 12)} rx={2} fill={barColor(st.critical)} />
              {st.percentComplete > 0 && <rect x={x0} y={y + (showBaseline ? 8 : 11)} width={(w * st.percentComplete) / 100} height={4} fill="var(--progress)" />}
              {zoom !== 'mesi' && (
                <text x={x1 + 4} y={y + ROW_HEIGHT / 2 + 4} className="bar-label">
                  {project.resources.length && t.assignments.length
                    ? t.assignments
                        .map((a) => project.resources.find((r) => r.id === a.resourceId)?.name)
                        .filter(Boolean)
                        .join('; ')
                    : ''}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
