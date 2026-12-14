import { describe, expect, it } from 'vitest';
import {
  setBaseline,
  clearBaseline,
  hasBaseline,
  baselineVariance,
  projectFinishVariance,
  updateTask,
  levelResources,
  clearLeveling,
  resourceUsageDetail,
  WorkCalendar,
  defaultCalendar,
  easterSunday,
  emptyProject,
  formatDateIT,
  formatPredecessors,
  indentTasks,
  insertTask,
  linkTasks,
  makeTask,
  outdentTasks,
  parseDateIT,
  parseDuration,
  parsePredecessorText,
  resourceUsage,
  sampleProject,
  schedule,
  setAssignmentsFromText,
  setPredecessorsFromText,
  deleteTasks,
  computeOutline,
  type Project,
  type Task,
} from '../src/engine';

const START = '2026-12-14'; // lunedì

function project(tasks: Task[]): Project {
  return { ...emptyProject(START), tasks };
}

describe('calendario', () => {
  it('calcola la Pasqua', () => {
    expect(easterSunday(2026)).toBe('2026-04-05');
    expect(easterSunday(2027)).toBe('2027-03-28');
  });

  it('salta weekend e festività italiane', () => {
    const cal = new WorkCalendar(defaultCalendar(2026), START);
    expect(cal.dateOf(0)).toBe('2026-12-14');
    expect(cal.dateOf(5)).toBe('2026-12-21');
    // 24 dic giovedì, 25 e 26 festivi, 28 lunedì
    expect(cal.dateOf(8)).toBe('2026-12-24');
    expect(cal.dateOf(9)).toBe('2026-12-28');
    expect(cal.dateOf(-1)).toBe('2026-12-11');
    expect(cal.indexOnOrAfter('2026-12-19')).toBe(5);
    expect(cal.indexOnOrAfter('2026-12-10')).toBe(-2);
  });

  it('parte dal primo giorno lavorativo se l\'inizio cade di sabato', () => {
    const cal = new WorkCalendar(defaultCalendar(2026), '2026-12-12');
    expect(cal.dateOf(0)).toBe('2026-12-14');
  });
});

describe('testi', () => {
  it('durate', () => {
    expect(parseDuration('5g')).toBe(5);
    expect(parseDuration('5 g')).toBe(5);
    expect(parseDuration('2s')).toBe(10);
    expect(parseDuration('3')).toBe(3);
    expect(parseDuration('abc')).toBeNull();
  });

  it('predecessori in stile Project', () => {
    expect(parsePredecessorText('3;5II+2g; 7FF-1g;8IF')).toEqual([
      { row: 3, type: 'FS', lag: 0 },
      { row: 5, type: 'SS', lag: 2 },
      { row: 7, type: 'FF', lag: -1 },
      { row: 8, type: 'SF', lag: 0 },
    ]);
    expect(parsePredecessorText('x')).toBeNull();
    const text = formatPredecessors(
      [
        { predecessorId: 10, type: 'FS', lag: 0 },
        { predecessorId: 11, type: 'SS', lag: 2 },
      ],
      (id) => id - 9,
    );
    expect(text).toBe('1;2II+2g');
  });

  it('date in italiano', () => {
    expect(formatDateIT('2026-12-14')).toBe('lun 14/12/26');
    expect(parseDateIT('14/12/26')).toBe('2026-12-14');
    expect(parseDateIT('lun 14/12/2026')).toBe('2026-12-14');
    expect(parseDateIT('31/02/26')).toBeNull();
  });
});

describe('struttura WBS', () => {
  it('numera e individua i riepiloghi', () => {
    const o = computeOutline([makeTask(1, 'A', 1, 1), makeTask(2, 'A1', 1, 2), makeTask(3, 'A2', 1, 2), makeTask(4, 'A2a', 1, 3), makeTask(5, 'B', 1, 1)]);
    expect([...o.values()].map((x) => x.wbs)).toEqual(['1', '1.1', '1.2', '1.2.1', '2']);
    expect(o.get(1)!.isSummary).toBe(true);
    expect(o.get(3)!.parentId).toBe(1);
    expect(o.get(5)!.parentId).toBeNull();
  });

  it('rientro e riduzione rientro con i discendenti', () => {
    let p = project([makeTask(1, 'A', 1, 1), makeTask(2, 'B', 1, 1), makeTask(3, 'C', 1, 2)]);
    p = indentTasks(p, [2]);
    expect(p.tasks.map((t) => t.outlineLevel)).toEqual([1, 2, 3]);
    p = outdentTasks(p, [2]);
    expect(p.tasks.map((t) => t.outlineLevel)).toEqual([1, 1, 2]);
  });

  it('eliminare un riepilogo elimina figli e collegamenti', () => {
    let p = project([makeTask(1, 'A', 1, 1), makeTask(2, 'A1', 1, 2), makeTask(3, 'B', 1, 1)]);
    p = linkTasks(p, [2, 3]);
    p = deleteTasks(p, [1]);
    expect(p.tasks.map((t) => t.id)).toEqual([3]);
    expect(p.tasks[0].predecessors).toEqual([]);
  });
});

describe('programmazione CPM', () => {
  it('catena Fine-Inizio con percorso critico e margini', () => {
    // A(3) -> B(2) -> D(1); A -> C(1) -> D
    let p = project([makeTask(1, 'A', 3), makeTask(2, 'B', 2), makeTask(3, 'C', 1), makeTask(4, 'D', 1)]);
    p = linkTasks(p, [1, 2, 4]);
    p = linkTasks(p, [1, 3, 4]);
    const s = schedule(p);
    const [a, b, c, d] = [1, 2, 3, 4].map((id) => s.tasks.get(id)!);
    expect([a.earlyStart, b.earlyStart, c.earlyStart, d.earlyStart]).toEqual([0, 3, 3, 5]);
    expect(s.projectDuration).toBe(6);
    expect(a.critical && b.critical && d.critical).toBe(true);
    expect(c.critical).toBe(false);
    expect(c.totalSlack).toBe(1);
    expect(c.freeSlack).toBe(1);
    expect(b.startDate).toBe('2026-12-17');
    expect(b.finishDate).toBe('2026-12-18');
    expect(s.projectFinish).toBe('2026-12-21');
  });

  it('collegamenti II, FF, IF con ritardo e anticipo', () => {
    const p = project([
      makeTask(1, 'A', 5),
      { ...makeTask(2, 'B', 3), predecessors: [{ predecessorId: 1, type: 'SS', lag: 2 }] },
      { ...makeTask(3, 'C', 2), predecessors: [{ predecessorId: 1, type: 'FF', lag: 1 }] },
      { ...makeTask(4, 'D', 2), predecessors: [{ predecessorId: 1, type: 'FS', lag: -2 }] },
      { ...makeTask(5, 'E', 4), predecessors: [{ predecessorId: 1, type: 'SF', lag: 6 }] },
    ]);
    const s = schedule(p);
    expect(s.tasks.get(2)!.earlyStart).toBe(2);
    expect(s.tasks.get(3)!.earlyFinish).toBe(6);
    expect(s.tasks.get(4)!.earlyStart).toBe(3);
    expect(s.tasks.get(5)!.earlyFinish).toBe(6);
    expect(s.issues).toEqual([]);
  });

  it('vincoli "Iniziare non prima del" e "Deve iniziare il"', () => {
    const p = project([
      { ...makeTask(1, 'A', 2), constraint: { type: 'SNET', date: '2026-12-19' } },
      { ...makeTask(2, 'B', 2), constraint: { type: 'MSO', date: '2026-12-16' } },
    ]);
    const s = schedule(p);
    expect(s.tasks.get(1)!.startDate).toBe('2026-12-21');
    expect(s.tasks.get(2)!.startDate).toBe('2026-12-16');
    expect(s.tasks.get(2)!.totalSlack).toBe(0);
  });

  it('riepiloghi aggregano date, durata e completamento', () => {
    const p = project([
      makeTask(1, 'Fase', 0, 1),
      { ...makeTask(2, 'A', 2, 2), percentComplete: 100 },
      { ...makeTask(3, 'B', 2, 2), predecessors: [{ predecessorId: 2, type: 'FS', lag: 0 }] },
      { ...makeTask(4, 'Dopo la fase', 1, 1), predecessors: [{ predecessorId: 1, type: 'FS', lag: 0 }] },
    ]);
    const s = schedule(p);
    const sum = s.tasks.get(1)!;
    expect(sum.isSummary).toBe(true);
    expect(sum.duration).toBe(4);
    expect(sum.percentComplete).toBe(50);
    expect(s.tasks.get(4)!.earlyStart).toBe(4);
  });

  it('cardine dopo un\'attività cade sul giorno di fine, come in Project', () => {
    const p = project([makeTask(1, 'A', 5), { ...makeTask(2, 'Completo', 0), predecessors: [{ predecessorId: 1, type: 'FS', lag: 0 }] }]);
    const s = schedule(p);
    expect(s.tasks.get(2)!.isMilestone).toBe(true);
    expect(s.tasks.get(2)!.startDate).toBe('2026-12-18');
  });

  it('segnala i collegamenti circolari senza bloccarsi', () => {
    const p = project([
      { ...makeTask(1, 'A', 1), predecessors: [{ predecessorId: 2, type: 'FS', lag: 0 }] },
      { ...makeTask(2, 'B', 1), predecessors: [{ predecessorId: 1, type: 'FS', lag: 0 }] },
    ]);
    const s = schedule(p);
    expect(s.issues.some((i) => i.message.includes('circolari'))).toBe(true);
    expect(s.tasks.size).toBe(2);
  });

  it('la colonna Predecessori usa i numeri di riga', () => {
    let p = project([makeTask(10, 'A', 1), makeTask(20, 'B', 1)]);
    p = setPredecessorsFromText(p, 20, '1FF+1g')!;
    expect(p.tasks[1].predecessors).toEqual([{ predecessorId: 10, type: 'FF', lag: 1 }]);
    expect(setPredecessorsFromText(p, 20, '2')).toBeNull();
  });
});

describe('risorse', () => {
  it('crea le risorse mancanti e calcola lavoro, costi e sovrallocazioni', () => {
    let p = project([makeTask(1, 'A', 2), makeTask(2, 'B', 3)]);
    p = setAssignmentsFromText(p, 1, 'Squadra[50%]')!;
    p = setAssignmentsFromText(p, 2, 'Squadra; Gru')!;
    expect(p.resources.map((r) => r.name)).toEqual(['Squadra', 'Gru']);
    p = { ...p, resources: p.resources.map((r) => ({ ...r, standardRate: 10 })) };
    const s = schedule(p);
    expect(s.tasks.get(1)!.work).toBe(8);
    expect(s.tasks.get(2)!.cost).toBe(480);
    const u = resourceUsage(p, s).get(1)!;
    expect(u.peakUnits).toBe(1.5);
    expect(u.overallocatedDays).toEqual(['2026-12-14', '2026-12-15']);
  });

  it('il progetto di esempio si calcola senza problemi', () => {
    const p = sampleProject();
    const s = schedule(p);
    expect(s.issues).toEqual([]);
    expect(s.tasks.get(13)!.critical).toBe(true);
    expect(s.tasks.get(9)!.critical).toBe(false);
  });

  it('inserisce attività dopo la riga selezionata allo stesso livello', () => {
    const p = insertTask(project([makeTask(1, 'A', 1, 1), makeTask(2, 'A1', 1, 2)]), 1).project;
    expect(p.tasks[2].outlineLevel).toBe(2);
  });
});

describe('Uso risorse', () => {
  it('distribuisce il lavoro per giorno e segna le sovrallocazioni', () => {
    const p = sampleProject();
    const rows = resourceUsageDetail(p, schedule(p));
    const squadra = rows.find((r) => r.resourceId === 1)!;
    expect(squadra.total).toBe(240);
    // Recinzione (100%) e Baraccamenti (50%) si sovrappongono martedì e mercoledì.
    expect(squadra.perDate.get('2027-01-12')).toBe(12);
    expect([...squadra.overDates].sort()).toEqual(['2027-01-12', '2027-01-13']);
    const cls = rows.find((r) => r.resourceId === 5)!;
    expect(cls.total).toBe(40);
    expect(cls.overDates.size).toBe(0);
    expect(cls.assignments[0].perDate.get('2027-01-21')).toBe(5);
  });
});

describe('livellamento risorse', () => {
  it('ritarda le attività che sovrallocano una risorsa', () => {
    const p = sampleProject();
    const { project, moved, unresolved } = levelResources(p);
    expect(moved).toBe(1);
    expect(unresolved).toEqual([]);
    const s = schedule(project);
    // Baraccamenti (Squadra edile al 50%) parte dopo la Recinzione (Squadra edile al 100%).
    expect(project.tasks.find((t) => t.id === 3)!.levelingDelay).toBe(2);
    expect(s.tasks.get(3)!.startDate).toBe('2027-01-14');
    expect(s.projectFinish).toBe(schedule(p).projectFinish);
    expect(resourceUsageDetail(project, s).every((u) => u.overDates.size === 0)).toBe(true);
    // Cancella livellamento riporta alle date di partenza.
    expect(schedule(clearLeveling(project)).tasks.get(3)!.startDate).toBe('2027-01-12');
  });

  it('mette in sequenza attività parallele e sposta anche i successori', () => {
    const p = emptyProject('2027-01-04');
    p.resources = [{ id: 1, name: 'Squadra', type: 'work', initials: 'S', group: '', maxUnits: 1, standardRate: 0, costPerUse: 0 }];
    const t = (id: number, duration: number, preds: number[] = []) => ({
      id, name: `A${id}`, duration, outlineLevel: 1, constraint: { type: 'ASAP' as const }, percentComplete: 0,
      predecessors: preds.map((x) => ({ predecessorId: x, type: 'FS' as const, lag: 0 })),
      assignments: id <= 2 ? [{ resourceId: 1, units: 1 }] : [],
    });
    p.tasks = [t(1, 5), t(2, 3), t(3, 2, [2])];
    const { project } = levelResources(p);
    const s = schedule(project);
    expect(s.tasks.get(1)!.startDate).toBe('2027-01-04');
    expect(s.tasks.get(2)!.startDate).toBe('2027-01-12'); // il 6 gennaio è festivo
    expect(s.tasks.get(3)!.startDate).toBe('2027-01-15');
    expect(project.tasks[2].levelingDelay).toBeUndefined();
  });

  it('non sposta le attività con "Deve iniziare il" e lo segnala', () => {
    const p = emptyProject('2027-01-04');
    p.resources = [{ id: 1, name: 'Gru', type: 'work', initials: 'G', group: '', maxUnits: 1, standardRate: 0, costPerUse: 0 }];
    const base = { outlineLevel: 1, percentComplete: 0, predecessors: [], assignments: [{ resourceId: 1, units: 1 }] };
    p.tasks = [
      { ...base, id: 1, name: 'Montaggio', duration: 3, constraint: { type: 'MSO', date: '2027-01-04' } },
      { ...base, id: 2, name: 'Getto', duration: 3, constraint: { type: 'MSO', date: '2027-01-05' } },
    ];
    const { unresolved } = levelResources(p);
    expect(unresolved.length).toBe(1);
    expect(unresolved[0]).toContain('Getto');
  });
});

describe('baseline', () => {
  it('salva il piano e calcola le variazioni', () => {
    const p = setBaseline(sampleProject(), schedule(sampleProject()), '2026-12-14');
    expect(hasBaseline(p)).toBe(true);
    expect(p.tasks[1].baseline).toEqual({ start: '2027-01-11', finish: '2027-01-13', duration: 3, work: 24, cost: 2880 });
    // Lo scavo dura 2 giorni in più: slittano le attività successive e la fine progetto.
    const late = updateTask(p, 5, { duration: 7 });
    const s = schedule(late);
    const v = baselineVariance(late, s);
    expect(v.get(5)).toEqual({ start: 0, finish: 2 });
    expect(v.get(13)).toEqual({ start: 2, finish: 2 });
    expect(projectFinishVariance(late, s)).toBe(2);
    const cleared = clearBaseline(late);
    expect(hasBaseline(cleared)).toBe(false);
    expect(cleared.baselineSavedOn).toBeUndefined();
  });
});
