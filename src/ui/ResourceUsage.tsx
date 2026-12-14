import { useMemo, useState } from 'react';
import type { Project, ResourceType, ScheduleResult } from '../engine';
import { addDays, dayLetterIT, monthLabelIT, parseISO, resourceUsageDetail, weekLabelIT, WorkCalendar } from '../engine';
import type { Zoom } from './Gantt';

interface Props {
  project: Project;
  sched: ScheduleResult;
  zoom: Zoom;
}

interface Period {
  key: string;
  label: string;
  title: string;
  dates: string[];
  working: boolean;
}

/** Lunedì della settimana della data. */
function mondayOf(iso: string): string {
  return addDays(iso, -((parseISO(iso).getUTCDay() + 6) % 7));
}

/** Periodi della scala cronologica tra inizio e fine progetto. */
function periods(from: string, to: string, zoom: Zoom, cal: WorkCalendar): Period[] {
  const out: Period[] = [];
  const byKey = new Map<string, Period>();
  for (let d = zoom === 'settimane' ? mondayOf(from) : from; d <= to; d = addDays(d, 1)) {
    const key = zoom === 'giorni' ? d : zoom === 'settimane' ? mondayOf(d) : d.slice(0, 7);
    let p = byKey.get(key);
    if (!p) {
      const label = zoom === 'giorni' ? `${dayLetterIT(d)} ${parseISO(d).getUTCDate()}` : zoom === 'settimane' ? weekLabelIT(key) : monthLabelIT(d);
      p = { key, label, title: label, dates: [], working: false };
      byKey.set(key, p);
      out.push(p);
    }
    p.dates.push(d);
    if (cal.isWorkingDay(d)) p.working = true;
  }
  return out;
}

const fmt = (v: number, type: ResourceType, label?: string) => {
  if (v === 0) return '';
  const n = Math.round(v * 100) / 100;
  const s = n.toLocaleString('it-IT', { maximumFractionDigits: 2 });
  return type === 'work' ? `${s} h` : type === 'cost' ? `${s} €` : label ? `${s} ${label}` : s;
};

/** Equivalente della vista "Uso risorse" di Project: lavoro per risorsa e periodo. */
export function ResourceUsage({ project, sched, zoom }: Props) {
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const cal = useMemo(() => new WorkCalendar(project.calendar, project.start), [project.calendar, project.start]);
  const usage = useMemo(() => resourceUsageDetail(project, sched), [project, sched]);
  const cols = useMemo(() => periods(sched.projectStart, sched.projectFinish, zoom, cal), [sched, zoom, cal]);
  const taskById = new Map(project.tasks.map((t) => [t.id, t]));
  const sum = (perDate: Map<string, number>, p: Period) => p.dates.reduce((s, d) => s + (perDate.get(d) ?? 0), 0);

  if (project.resources.length === 0) return <div className="empty">Nessuna risorsa. Aggiungile dal Foglio risorse.</div>;

  return (
    <div className="usage">
      <table>
        <thead>
          <tr>
            <th className="usage-name">Nome risorsa / attività</th>
            <th className="usage-total">Lavoro</th>
            <th className="usage-detail">Dettagli</th>
            {cols.map((c) => (
              <th key={c.key} className={c.working ? '' : 'nonworking'} title={c.title}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {usage.map((u) => {
            const r = project.resources.find((x) => x.id === u.resourceId)!;
            const over = u.overDates.size > 0;
            const open = !collapsed.has(r.id);
            const unit = r.type === 'work' ? 'Lavoro' : r.type === 'material' ? 'Quantità' : 'Costo';
            return [
              <tr key={`r${r.id}`} className={`usage-resource ${over ? 'overallocated' : ''}`}>
                <td className="usage-name">
                  <button
                    className="toggle"
                    onClick={() => {
                      const s = new Set(collapsed);
                      if (s.has(r.id)) s.delete(r.id);
                      else s.add(r.id);
                      setCollapsed(s);
                    }}
                    disabled={u.assignments.length === 0}
                  >
                    {u.assignments.length ? (open ? '▾' : '▸') : ''}
                  </button>
                  {over && (
                    <span className="warn" title={`Sovrallocata in ${u.overDates.size} giorni: va oltre la disponibilità massima (${Math.round(r.maxUnits * 100)}%)`}>
                      ⚠{' '}
                    </span>
                  )}
                  {r.name}
                </td>
                <td className="usage-total">{fmt(u.total, r.type, r.materialLabel)}</td>
                <td className="usage-detail">{unit}</td>
                {cols.map((c) => {
                  const overCell = c.dates.some((d) => u.overDates.has(d));
                  return (
                    <td key={c.key} className={`${c.working ? '' : 'nonworking'} ${overCell ? 'over' : ''}`}>
                      {fmt(sum(u.perDate, c), r.type, r.materialLabel)}
                    </td>
                  );
                })}
              </tr>,
              ...(open
                ? u.assignments.map((a) => (
                    <tr key={`a${r.id}-${a.taskId}`} className="usage-assignment">
                      <td className="usage-name">{taskById.get(a.taskId)?.name}</td>
                      <td className="usage-total">{fmt(a.total, r.type, r.materialLabel)}</td>
                      <td className="usage-detail">{unit}</td>
                      {cols.map((c) => (
                        <td key={c.key} className={c.working ? '' : 'nonworking'}>
                          {fmt(sum(a.perDate, c), r.type, r.materialLabel)}
                        </td>
                      ))}
                    </tr>
                  ))
                : []),
            ];
          })}
        </tbody>
      </table>
      <p className="hint">Il lavoro di ogni assegnazione è distribuito uniformemente sulla durata dell'attività. Le celle rosse indicano i periodi in cui la risorsa è sovrallocata.</p>
    </div>
  );
}
