import type { Project } from './types';
import { defaultCalendar } from './calendar';
import { makeTask } from './operations';

/** Progetto di esempio: piccolo cantiere edile. */
export function sampleProject(start = '2027-01-11'): Project {
  const T = makeTask;
  const tasks = [
    T(1, 'Allestimento cantiere', 0, 1),
    { ...T(2, 'Recinzione e accessi', 3, 2), assignments: [{ resourceId: 1, units: 1 }] },
    { ...T(3, 'Baraccamenti e servizi', 2, 2), predecessors: [{ predecessorId: 2, type: 'SS' as const, lag: 1 }], assignments: [{ resourceId: 1, units: 0.5 }] },
    T(4, 'Strutture', 0, 1),
    { ...T(5, 'Scavi di fondazione', 5, 2), predecessors: [{ predecessorId: 2, type: 'FS' as const, lag: 0 }], assignments: [{ resourceId: 2, units: 1 }, { resourceId: 3, units: 1 }] },
    { ...T(6, 'Fondazioni in c.a.', 8, 2), predecessors: [{ predecessorId: 5, type: 'FS' as const, lag: 0 }], assignments: [{ resourceId: 1, units: 1 }, { resourceId: 5, units: 40 }] },
    { ...T(7, 'Maturazione getto', 5, 2), predecessors: [{ predecessorId: 6, type: 'FS' as const, lag: 0 }] },
    { ...T(8, 'Strutture in elevazione', 15, 2), predecessors: [{ predecessorId: 7, type: 'FS' as const, lag: 0 }], assignments: [{ resourceId: 1, units: 1 }, { resourceId: 4, units: 1 }] },
    { ...T(9, 'Impianti sotto traccia', 6, 2), predecessors: [{ predecessorId: 8, type: 'SS' as const, lag: 8 }], assignments: [{ resourceId: 6, units: 1 }] },
    { ...T(10, 'Fine strutture', 0, 2), predecessors: [{ predecessorId: 8, type: 'FS' as const, lag: 0 }] },
    T(11, 'Smobilizzo', 0, 1),
    { ...T(12, 'Pulizia e smontaggio cantiere', 3, 2), predecessors: [{ predecessorId: 10, type: 'FS' as const, lag: 0 }, { predecessorId: 9, type: 'FS' as const, lag: 0 }], assignments: [{ resourceId: 1, units: 1 }] },
    { ...T(13, 'Fine lavori', 0, 1), predecessors: [{ predecessorId: 12, type: 'FS' as const, lag: 0 }] },
  ];
  return {
    name: 'Cantiere di esempio',
    start,
    calendar: defaultCalendar(Number(start.slice(0, 4)) - 1, 7),
    tasks,
    resources: [
      { id: 1, name: 'Squadra edile', type: 'work', initials: 'SE', group: 'Manodopera', maxUnits: 1, standardRate: 120, costPerUse: 0 },
      { id: 2, name: 'Escavatore', type: 'work', initials: 'ES', group: 'Mezzi', maxUnits: 1, standardRate: 65, costPerUse: 300 },
      { id: 3, name: 'Autocarro', type: 'work', initials: 'AU', group: 'Mezzi', maxUnits: 1, standardRate: 45, costPerUse: 0 },
      { id: 4, name: 'Gru a torre', type: 'work', initials: 'GR', group: 'Mezzi', maxUnits: 1, standardRate: 30, costPerUse: 2500 },
      { id: 5, name: 'Calcestruzzo C25/30', type: 'material', initials: 'CLS', group: 'Materiali', maxUnits: 1, standardRate: 110, costPerUse: 0, materialLabel: 'm³' },
      { id: 6, name: 'Elettricista', type: 'work', initials: 'EL', group: 'Manodopera', maxUnits: 1, standardRate: 35, costPerUse: 0 },
    ],
  };
}
