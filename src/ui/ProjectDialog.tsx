import { useState } from 'react';
import type { Project } from '../engine';
import { italianHolidays } from '../engine';

const WEEKDAYS = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];

interface Props {
  project: Project;
  onClose: () => void;
  apply: (fn: (p: Project) => Project | null) => void;
}

/** "Informazioni progetto" e "Modifica orario lavorativo" in un'unica finestra. */
export function ProjectDialog({ project, onClose, apply }: Props) {
  const [name, setName] = useState(project.name);
  const [start, setStart] = useState(project.start);
  const [weekdays, setWeekdays] = useState(new Set(project.calendar.workingWeekdays));
  const [hours, setHours] = useState(project.calendar.hoursPerDay);
  const [holidays, setHolidays] = useState(project.calendar.holidays.join('\n'));
  const [error, setError] = useState('');

  const save = () => {
    const list = holidays
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) return setError('Le festività vanno scritte come aaaa-mm-gg, una per riga.');
    if (weekdays.size === 0) return setError('Serve almeno un giorno lavorativo.');
    if (!name.trim() || !start) return setError('Nome e data di inizio sono obbligatori.');
    apply((p) => ({
      ...p,
      name: name.trim(),
      start,
      calendar: { ...p.calendar, workingWeekdays: [...weekdays].sort(), hoursPerDay: hours, holidays: [...new Set(list)].sort() },
    }));
    onClose();
  };

  const addItalian = () => {
    const y = Number(start.slice(0, 4));
    const extra = [y - 1, y, y + 1, y + 2, y + 3].flatMap(italianHolidays);
    const all = new Set([...holidays.split(/\s+/).filter(Boolean), ...extra]);
    setHolidays([...all].sort().join('\n'));
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title">Informazioni progetto e calendario</div>
        <div className="tab-body">
          <div className="form-row">
            <label>Nome progetto:</label>
            <input value={name} onChange={(e) => setName(e.target.value)} style={{ flex: 1 }} />
          </div>
          <div className="form-row">
            <label>Data inizio:</label>
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            <label>Ore/giorno:</label>
            <input type="number" min={1} max={24} value={hours} onChange={(e) => setHours(Number(e.target.value))} style={{ width: 60 }} />
          </div>
          <div className="form-row">
            <label>Giorni lavorativi:</label>
            {WEEKDAYS.map((l, i) => (
              <label key={i} className="check">
                <input
                  type="checkbox"
                  checked={weekdays.has(i)}
                  onChange={(e) => {
                    const s = new Set(weekdays);
                    if (e.target.checked) s.add(i);
                    else s.delete(i);
                    setWeekdays(s);
                  }}
                />
                {l}
              </label>
            ))}
          </div>
          <div className="form-row top">
            <label>Giorni non lavorativi:</label>
            <textarea rows={8} value={holidays} onChange={(e) => setHolidays(e.target.value)} style={{ flex: 1 }} placeholder="aaaa-mm-gg, uno per riga (es. ferie di agosto)" />
          </div>
          <button onClick={addItalian}>Aggiungi festività nazionali italiane</button>
          {error && <p className="error">{error}</p>}
        </div>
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
