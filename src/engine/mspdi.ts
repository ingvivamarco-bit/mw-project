/**
 * Import ed export nel formato XML di Microsoft Project (MSPDI, "Formato XML (*.xml)"
 * in File > Salva con nome di Project).
 *
 * Si scambiano: nome e data di inizio del progetto, calendario (giorni lavorativi ed eccezioni),
 * attività con struttura/WBS, durate, cardini, collegamenti con ritardo, vincoli, % completamento,
 * note, risorse e assegnazioni.
 */
import { XMLParser } from 'fast-xml-parser';
import type { ConstraintType, Dependency, LinkType, Project, ProjectCalendar, Resource, ResourceType, Task } from './types';
import { addDays, parseISO, WorkCalendar } from './calendar';
import { schedule } from './scheduler';

// ---------------------------------------------------------------------------
// Codifiche MSPDI
// ---------------------------------------------------------------------------

/** Tipo di collegamento MSPDI: 0 FF, 1 FS (FI), 2 SF (IF), 3 SS (II). */
const LINK_TO_MS: Record<LinkType, number> = { FF: 0, FS: 1, SF: 2, SS: 3 };
const LINK_FROM_MS: Record<number, LinkType> = { 0: 'FF', 1: 'FS', 2: 'SF', 3: 'SS' };

/** Tipo di vincolo MSPDI: 0 ASAP, 1 ALAP, 2 MSO, 3 MFO, 4 SNET, 5 SNLT, 6 FNET, 7 FNLT. */
const CONSTRAINT_TO_MS: Record<ConstraintType, number> = { ASAP: 0, MSO: 2, SNET: 4, FNET: 6 };
const CONSTRAINT_FROM_MS: Record<number, ConstraintType> = { 0: 'ASAP', 2: 'MSO', 4: 'SNET', 6: 'FNET' };
const CONSTRAINT_NAMES: Record<number, string> = {
  1: 'Il più tardi possibile',
  3: 'Deve finire il',
  5: 'Iniziare non oltre il',
  7: 'Finire non oltre il',
};

/** Tipo di risorsa MSPDI: 0 materiale, 1 lavoro, 2 costo. */
const RES_TO_MS: Record<ResourceType, number> = { material: 0, work: 1, cost: 2 };
const RES_FROM_MS: Record<number, ResourceType> = { 0: 'material', 1: 'work', 2: 'cost' };

/** I calendari delle risorse hanno UID = RES_CAL_OFFSET + id risorsa. */
const RES_CAL_OFFSET = 1000;

/** Formato durata "giorni" e formato ritardo "giorni". */
const FORMAT_DAYS = 7;
/** Giorni trascorsi (di calendario), l'unico formato che Project usa per il ritardo di livellamento. */
const FORMAT_ELAPSED_DAYS = 8;

// ---------------------------------------------------------------------------
// Esportazione
// ---------------------------------------------------------------------------

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function hoursToDuration(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return `PT${h}H${m}M0S`;
}

function tag(name: string, value: string | number | boolean): string {
  const v = typeof value === 'boolean' ? (value ? '1' : '0') : typeof value === 'number' ? String(value) : esc(value);
  return `<${name}>${v}</${name}>`;
}

/** Orari di lavoro per un giorno da `hours` ore: 8–12 e 13–17 per 8 ore, altrimenti un blocco unico dalle 8. */
function workingTimes(hours: number): [string, string][] {
  if (hours === 8) return [['08:00:00', '12:00:00'], ['13:00:00', '17:00:00']];
  const end = 8 + Math.min(16, Math.max(1, hours));
  const hh = String(Math.floor(end)).padStart(2, '0');
  const mm = String(Math.round((end % 1) * 60)).padStart(2, '0');
  return [['08:00:00', `${hh}:${mm}:00`]];
}

/** Ora di fine della giornata lavorativa, per le date di fine. */
function endOfDay(hours: number): string {
  return workingTimes(hours).at(-1)![1];
}

export function exportMSPDI(project: Project): string {
  const sched = schedule(project);
  const workCal = new WorkCalendar(project.calendar, project.start);
  const hours = project.calendar.hoursPerDay;
  const minutesPerDay = Math.round(hours * 60);
  const eod = endOfDay(hours);
  const out: string[] = [];
  const push = (s: string) => out.push(s);

  push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
  push('<Project xmlns="http://schemas.microsoft.com/project">');
  push(tag('SaveVersion', 14));
  push(tag('Name', `${project.name}.xml`));
  push(tag('Title', project.name));
  push(tag('ScheduleFromStart', true));
  push(tag('StartDate', `${sched.projectStart}T08:00:00`));
  push(tag('FinishDate', `${sched.projectFinish}T${eod}`));
  push(tag('CalendarUID', 1));
  push(tag('DefaultStartTime', '08:00:00'));
  push(tag('DefaultFinishTime', eod));
  push(tag('MinutesPerDay', minutesPerDay));
  push(tag('MinutesPerWeek', minutesPerDay * project.calendar.workingWeekdays.length));
  push(tag('DaysPerMonth', 20));
  push(tag('DurationFormat', FORMAT_DAYS));
  push(tag('NewTasksAreManual', false));

  // Calendario
  push('<Calendars><Calendar>');
  push(tag('UID', 1));
  push(tag('Name', project.calendar.name || 'Standard'));
  push(tag('IsBaseCalendar', true));
  push(tag('BaseCalendarUID', -1));
  push('<WeekDays>');
  for (let d = 0; d < 7; d++) {
    const working = project.calendar.workingWeekdays.includes(d);
    push(`<WeekDay>${tag('DayType', d + 1)}${tag('DayWorking', working)}`);
    if (working) {
      push('<WorkingTimes>');
      for (const [f, t] of workingTimes(hours)) push(`<WorkingTime>${tag('FromTime', f)}${tag('ToTime', t)}</WorkingTime>`);
      push('</WorkingTimes>');
    }
    push('</WeekDay>');
  }
  push('</WeekDays>');
  if (project.calendar.holidays.length) {
    push('<Exceptions>');
    for (const h of project.calendar.holidays) {
      push(
        `<Exception>${tag('EnteredByOccurrences', false)}<TimePeriod>${tag('FromDate', `${h}T00:00:00`)}${tag('ToDate', `${h}T23:59:00`)}</TimePeriod>` +
          `${tag('Occurrences', 1)}${tag('Name', 'Giorno non lavorativo')}${tag('Type', 1)}${tag('DayWorking', false)}</Exception>`,
      );
    }
    push('</Exceptions>');
  }
  push('</Calendar>');
  // Ogni risorsa ha un calendario che eredita da quello di progetto: senza, Project ne crea
  // uno dal proprio modello predefinito (spesso 9–18) e sposta date e durate.
  for (const r of project.resources) {
    push(`<Calendar>${tag('UID', RES_CAL_OFFSET + r.id)}${tag('Name', r.name)}${tag('IsBaseCalendar', false)}${tag('BaseCalendarUID', 1)}</Calendar>`);
  }
  push('</Calendars>');

  // Attività (UID 0 = attività di riepilogo del progetto)
  push('<Tasks>');
  // Attività 0 (riepilogo di progetto) con i campi che scrive Project.
  {
    const ps = `${sched.projectStart}T08:00:00`;
    const pf = `${sched.projectFinish}T${eod}`;
    const pd = hoursToDuration(sched.projectDuration * hours);
    push(
      `<Task>${tag('UID', 0)}${tag('ID', 0)}${tag('Name', project.name)}${tag('Active', true)}${tag('Manual', false)}${tag('Type', 0)}${tag('IsNull', false)}` +
        `${tag('WBS', '0')}${tag('OutlineNumber', '0')}${tag('OutlineLevel', 0)}${tag('Priority', 500)}${tag('Start', ps)}${tag('Finish', pf)}${tag('Duration', pd)}` +
        `${tag('ManualStart', ps)}${tag('ManualFinish', pf)}${tag('ManualDuration', pd)}${tag('DurationFormat', FORMAT_DAYS)}${tag('Work', 'PT0H0M0S')}` +
        `${tag('EffortDriven', false)}${tag('Estimated', false)}${tag('Milestone', false)}${tag('Summary', true)}${tag('ConstraintType', 0)}${tag('CalendarUID', -1)}</Task>`,
    );
  }
  for (const t of project.tasks) {
    const st = sched.tasks.get(t.id)!;
    const start = `${st.startDate}T08:00:00`;
    const finish = `${st.finishDate}T${st.isMilestone && st.duration === 0 ? '08:00:00' : eod}`;
    const duration = hoursToDuration(st.duration * hours);
    // L'ordine degli elementi segue lo schema MSPDI, come nei file salvati da Project.
    const parts = [
      tag('UID', t.id),
      tag('ID', st.row),
      tag('Name', t.name),
      tag('Active', true),
      tag('Manual', false),
      tag('Type', 0),
      tag('IsNull', false),
      tag('WBS', st.wbs),
      tag('OutlineNumber', st.wbs),
      tag('OutlineLevel', t.outlineLevel),
      tag('Priority', 500),
      tag('Start', start),
      tag('Finish', finish),
      tag('Duration', duration),
      // Come nei file di Project: senza questi campi Project può azzerare la durata delle
      // attività senza predecessori né risorse.
      tag('ManualStart', start),
      tag('ManualFinish', finish),
      tag('ManualDuration', duration),
      tag('DurationFormat', FORMAT_DAYS),
      tag('Work', hoursToDuration(st.work)),
      tag('EffortDriven', false),
      tag('Estimated', false),
      tag('Milestone', st.isMilestone),
      tag('Summary', st.isSummary),
      tag('Critical', st.critical),
      tag('PercentComplete', st.percentComplete),
      tag('ConstraintType', CONSTRAINT_TO_MS[t.constraint.type]),
    ];
    // Calendario attività esplicito: senza, Project ricava la durata delle attività senza
    // risorse con il proprio calendario predefinito (9–18) e perde un'ora.
    parts.push(tag('CalendarUID', 1));
    if (t.constraint.type !== 'ASAP' && t.constraint.date) {
      parts.push(tag('ConstraintDate', `${t.constraint.date}T${t.constraint.type === 'FNET' ? eod : '08:00:00'}`));
    }
    if (st.levelingDelay > 0 && !st.isSummary) {
      // Project accetta il ritardo di livellamento solo in giorni trascorsi (formato 8): si
      // scrivono i giorni di calendario tra l'inizio senza livellamento e quello livellato.
      const before = workCal.dateOf(st.earlyStart - st.levelingDelay);
      const elapsedDays = Math.round((parseISO(st.startDate).getTime() - parseISO(before).getTime()) / 86400000);
      parts.push(tag('LevelingDelay', elapsedDays * 1440 * 10), tag('LevelingDelayFormat', FORMAT_ELAPSED_DAYS));
    }
    if (t.notes) parts.push(tag('Notes', t.notes));
    for (const d of t.predecessors) {
      parts.push(
        `<PredecessorLink>${tag('PredecessorUID', d.predecessorId)}${tag('Type', LINK_TO_MS[d.type])}${tag('CrossProject', false)}` +
          `${tag('LinkLag', d.lag * minutesPerDay * 10)}${tag('LagFormat', FORMAT_DAYS)}</PredecessorLink>`,
      );
    }
    if (t.baseline) {
      const b = t.baseline;
      parts.push(
        `<Baseline>${tag('Number', 0)}${tag('Start', `${b.start}T08:00:00`)}${tag('Finish', `${b.finish}T${b.duration === 0 ? '08:00:00' : eod}`)}` +
          `${tag('Duration', hoursToDuration(b.duration * hours))}${tag('DurationFormat', FORMAT_DAYS)}${tag('Work', hoursToDuration(b.work))}` +
          `${tag('Cost', Math.round(b.cost * 100))}</Baseline>`,
      );
    }
    push(`<Task>${parts.join('')}</Task>`);
  }
  push('</Tasks>');

  // Risorse
  push('<Resources>');
  project.resources.forEach((r, i) => {
    const parts = [tag('UID', r.id), tag('ID', i + 1), tag('Name', r.name), tag('Type', RES_TO_MS[r.type]), tag('IsNull', false), tag('Initials', r.initials)];
    if (r.type === 'material' && r.materialLabel) parts.push(tag('MaterialLabel', r.materialLabel));
    parts.push(
      tag('Group', r.group),
      tag('MaxUnits', r.type === 'work' ? r.maxUnits.toFixed(2) : '1.00'),
      tag('StandardRate', r.type === 'cost' ? 0 : r.standardRate),
      tag('StandardRateFormat', r.type === 'material' ? 7 : 2),
      tag('CostPerUse', r.costPerUse),
    );
    parts.push(tag('CalendarUID', RES_CAL_OFFSET + r.id));
    // Senza questo flag Project tratta le risorse di costo come risorse di lavoro.
    if (r.type === 'cost') parts.push(tag('IsCostResource', true));
    push(`<Resource>${parts.join('')}</Resource>`);
  });
  push('</Resources>');

  // Assegnazioni
  push('<Assignments>');
  let uid = 1;
  const resById = new Map(project.resources.map((r) => [r.id, r]));
  for (const t of project.tasks) {
    const st = sched.tasks.get(t.id)!;
    if (st.isSummary) continue;
    // Come fa Project, un'attività senza risorse ha un'assegnazione "vuota" (risorsa -65535)
    // con lavoro pari alla durata: senza, Project azzera la durata delle attività senza
    // risorse né predecessori.
    if (!t.assignments.some((a) => resById.has(a.resourceId))) {
      push(
        `<Assignment>${tag('UID', uid++)}${tag('TaskUID', t.id)}${tag('ResourceUID', -65535)}${tag('Finish', `${st.finishDate}T${st.duration === 0 ? '08:00:00' : eod}`)}` +
          `${tag('Start', `${st.startDate}T08:00:00`)}${tag('Units', 1)}${tag('Work', hoursToDuration(st.duration * hours))}</Assignment>`,
      );
      continue;
    }
    for (const a of t.assignments) {
      const r = resById.get(a.resourceId);
      if (!r) continue;
      const parts = [tag('UID', uid++), tag('TaskUID', t.id), tag('ResourceUID', r.id)];
      if (r.type === 'cost') parts.push(tag('Cost', Math.round(a.units * 100)));
      parts.push(tag('Finish', `${st.finishDate}T${eod}`), tag('Start', `${st.startDate}T08:00:00`), tag('Units', r.type === 'cost' ? 1 : a.units));
      // Per i materiali a consumo fisso Project memorizza la quantità come Work in "ore":
      // senza, interpreta Units come consumo orario e moltiplica per la durata.
      if (r.type === 'work') parts.push(tag('Work', hoursToDuration(st.duration * hours * a.units)));
      else if (r.type === 'material') parts.push(tag('Work', hoursToDuration(a.units)));
      push(`<Assignment>${parts.join('')}</Assignment>`);
    }
  }
  push('</Assignments>');
  push('</Project>');
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// Importazione
// ---------------------------------------------------------------------------

export interface ImportResult {
  project: Project;
  /** Avvisi su ciò che non è stato importato o è stato semplificato. */
  warnings: string[];
}

type X = Record<string, unknown>;

const ARRAYS = new Set(['Calendar', 'WeekDay', 'WorkingTime', 'TimePeriod', 'Exception', 'Task', 'PredecessorLink', 'Resource', 'Assignment']);

const str = (v: unknown): string => (v === undefined || v === null ? '' : String(v)).trim();
const num = (v: unknown, def = 0): number => {
  const n = Number(str(v));
  return str(v) !== '' && Number.isFinite(n) ? n : def;
};
const bool = (v: unknown): boolean => str(v) === '1' || str(v).toLowerCase() === 'true';
const arr = (v: unknown): X[] => (Array.isArray(v) ? (v as X[]) : v ? [v as X] : []);
const datePart = (v: unknown): string => str(v).slice(0, 10);

/** Durata ISO 8601 di Project ("PT40H0M0S", "P2DT4H") in ore. */
export function durationToHours(text: string): number {
  const m = text.match(/^-?P(?:(\d+(?:\.\d+)?)Y)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
  if (!m) return 0;
  const [, , , d, h, mi, s] = m.map((x) => (x ? Number(x) : 0));
  return d * 24 + h + mi / 60 + s / 3600;
}

export function importMSPDI(xml: string): ImportResult {
  const warnings: string[] = [];
  // htmlEntities: decodifica anche i riferimenti numerici (&#x27; per l'apostrofo, ecc.).
  const parser = new XMLParser({ ignoreAttributes: true, parseTagValue: false, trimValues: true, htmlEntities: true, isArray: (name) => ARRAYS.has(name) });
  let doc: X;
  try {
    doc = parser.parse(xml) as X;
  } catch {
    throw new Error('Il file non è un XML valido');
  }
  const p = doc.Project as X | undefined;
  if (!p || !p.Tasks) throw new Error('Il file non sembra un XML di Microsoft Project');

  const minutesPerDay = num(p.MinutesPerDay, 480) || 480;
  const hoursPerDay = minutesPerDay / 60;
  const name = str(p.Title) || str(p.Name).replace(/\.xml$/i, '') || 'Progetto importato';

  // Calendario di progetto
  const calendars = arr((p.Calendars as X | undefined)?.Calendar);
  const calUID = str(p.CalendarUID);
  const cal = calendars.find((c) => str(c.UID) === calUID) ?? calendars.find((c) => bool(c.IsBaseCalendar)) ?? calendars[0];
  const calendar: ProjectCalendar = { name: 'Standard', workingWeekdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay };
  if (cal) {
    calendar.name = str(cal.Name) || 'Standard';
    const holidays = new Set<string>();
    const workingDays = new Set(calendar.workingWeekdays);
    const addRange = (from: string, to: string) => {
      if (!from) return;
      const end = to || from;
      let guard = 0;
      for (let d = from; d <= end && guard < 3660; d = addDays(d, 1), guard++) holidays.add(d);
    };
    for (const wd of arr((cal.WeekDays as X | undefined)?.WeekDay)) {
      const type = num(wd.DayType, -1);
      if (type >= 1 && type <= 7) {
        if (bool(wd.DayWorking)) workingDays.add(type - 1);
        else workingDays.delete(type - 1);
      } else if (type === 0 && !bool(wd.DayWorking)) {
        // Eccezioni nel formato di Project 2003
        for (const tp of arr(wd.TimePeriod)) addRange(datePart(tp.FromDate), datePart(tp.ToDate));
      }
    }
    let skippedRecurring = 0;
    for (const ex of arr((cal.Exceptions as X | undefined)?.Exception)) {
      if (bool(ex.DayWorking)) {
        skippedRecurring++;
        continue;
      }
      const type = num(ex.Type, 1);
      const tp = arr(ex.TimePeriod)[0];
      if (!tp) continue;
      const from = datePart(tp.FromDate);
      const to = datePart(tp.ToDate);
      // Tipi MSPDI: 1 giornaliera, 2 annuale per giorno del mese, 3 annuale per posizione, 4-5 mensile, 6 settimanale.
      if (type === 1 && num(ex.Period, 1) <= 1) addRange(from, to);
      else if (type === 2) {
        // Ricorrenza annuale nello stesso giorno (es. festività): la espandiamo nell'intervallo.
        const [, mm, dd] = from.split('-');
        for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
          const d = `${y}-${mm}-${dd}`;
          if (!Number.isNaN(parseISO(d).getTime())) holidays.add(d);
        }
      } else skippedRecurring++;
    }
    if (skippedRecurring) warnings.push(`${skippedRecurring} eccezioni del calendario (giorni lavorativi speciali o ricorrenze complesse) non importate`);
    calendar.workingWeekdays = [...workingDays].sort();
    calendar.holidays = [...holidays].sort();
  }

  // Attività
  const rawTasks = arr((p.Tasks as X).Task).filter((t) => num(t.OutlineLevel, 1) > 0 && str(t.UID) !== '0' && !bool(t.IsNull));
  const uidMap = new Map<string, number>();
  rawTasks.forEach((t, i) => {
    const uid = num(t.UID, NaN);
    uidMap.set(str(t.UID), Number.isInteger(uid) && uid > 0 ? uid : 100000 + i);
  });
  let manual = 0;
  let unsupportedConstraints = 0;
  let elapsedLags = 0;
  const elapsedDelays = new Map<number, number>();
  const tasks: Task[] = rawTasks.map((t) => {
    const isSummary = bool(t.Summary);
    const hours = durationToHours(str(t.Duration));
    const duration = isSummary ? 0 : Math.round(hours / hoursPerDay);
    if (bool(t.Manual)) manual++;
    const ct = num(t.ConstraintType, 0);
    let constraint: Task['constraint'] = { type: 'ASAP' };
    if (CONSTRAINT_FROM_MS[ct] && ct !== 0) constraint = { type: CONSTRAINT_FROM_MS[ct], date: datePart(t.ConstraintDate) || undefined };
    else if (ct !== 0) {
      unsupportedConstraints++;
      warnings.push(`"${str(t.Name)}": vincolo "${CONSTRAINT_NAMES[ct] ?? ct}" non supportato, impostato "Il più presto possibile"`);
    }
    const predecessors: Dependency[] = [];
    for (const l of arr(t.PredecessorLink)) {
      const pred = uidMap.get(str(l.PredecessorUID));
      if (pred === undefined) continue;
      const lagFormat = num(l.LagFormat, FORMAT_DAYS);
      if (lagFormat === 19 || lagFormat === 20) {
        warnings.push(`"${str(t.Name)}": ritardo in percentuale non supportato, impostato a 0`);
      }
      if (lagFormat % 2 === 0 && lagFormat >= 4 && lagFormat <= 14) elapsedLags++;
      const lag = lagFormat === 19 || lagFormat === 20 ? 0 : Math.round(num(l.LinkLag) / 10 / minutesPerDay);
      predecessors.push({ predecessorId: pred, type: LINK_FROM_MS[num(l.Type, 1)] ?? 'FS', lag });
    }
    const task: Task = {
      id: uidMap.get(str(t.UID))!,
      name: str(t.Name) || '(senza nome)',
      duration,
      outlineLevel: Math.max(1, num(t.OutlineLevel, 1)),
      predecessors,
      constraint,
      percentComplete: Math.max(0, Math.min(100, num(t.PercentComplete))),
      assignments: [],
    };
    if (bool(t.Milestone) && duration > 0) task.milestone = true;
    const notes = str(t.Notes);
    if (notes) task.notes = notes;
    // Ritardo livellamento: in decimi di minuto; nei formati "trascorsi" un giorno vale 24 h.
    const delayFormat = num(t.LevelingDelayFormat, 8);
    const elapsed = delayFormat % 2 === 0 && delayFormat >= 4 && delayFormat <= 14;
    const delay = Math.round(num(t.LevelingDelay) / 10 / (elapsed ? 1440 : minutesPerDay));
    if (delay > 0 && !isSummary) {
      if (elapsed) elapsedDelays.set(task.id, delay);
      else task.levelingDelay = delay;
    }
    // Baseline principale (Number 0); i costi in MSPDI sono in centesimi.
    const bl = arr(t.Baseline).find((b) => num(b.Number, 0) === 0);
    if (bl && datePart(bl.Start) && datePart(bl.Finish)) {
      task.baseline = {
        start: datePart(bl.Start),
        finish: datePart(bl.Finish),
        duration: Math.round(durationToHours(str(bl.Duration)) / hoursPerDay),
        work: durationToHours(str(bl.Work)),
        cost: num(bl.Cost) / 100,
      };
    }
    return task;
  });
  if (manual) warnings.push(`${manual} attività a programmazione manuale importate come automatiche`);
  // Campi presenti nel file che MW Project non gestisce: un riepilogo con il numero di attività coinvolte.
  const ignored: [string, (t: X) => boolean][] = [
    ['campi personalizzati (Testo1, Numero1… / ExtendedAttribute)', (t) => t.ExtendedAttribute !== undefined],
    ['date effettive di inizio/fine (avanzamento reale)', (t) => !!str(t.ActualStart) || !!str(t.ActualFinish)],
    ['scadenze', (t) => !!str(t.Deadline)],
    ['baseline da 1 a 10', (t) => arr(t.Baseline).some((b) => num(b.Number, 0) > 0)],
    ['costi fissi', (t) => num(t.FixedCost) > 0],
    ['collegamenti ipertestuali', (t) => !!str(t.Hyperlink) || !!str(t.HyperlinkAddress)],
    ['calendari di attività diversi da quello del progetto', (t) => str(t.CalendarUID) !== '' && str(t.CalendarUID) !== '-1' && str(t.CalendarUID) !== str(p.CalendarUID ?? '1')],
  ];
  for (const [label, test] of ignored) {
    const n = rawTasks.filter(test).length;
    if (n) warnings.push(`Non importati: ${label} in ${n} attività`);
  }
  const resCalExceptions = arr((p.Calendars as X | undefined)?.Calendar).filter(
    (c) => !bool(c.IsBaseCalendar) && arr((c.Exceptions as X | undefined)?.Exception).length > 0,
  ).length;
  if (resCalExceptions) warnings.push(`Non importate: eccezioni nei calendari di ${resCalExceptions} risorse (ferie, giorni non lavorativi personali)`);
  const inactive = rawTasks.filter((t) => str(t.Active) === '0').length;
  if (inactive) warnings.push(`${inactive} attività disattivate in Project importate come attive`);
  if (elapsedLags) warnings.push(`${elapsedLags} ritardi in tempo trascorso convertiti in giorni lavorativi`);
  void unsupportedConstraints;

  // Risorse
  const rawRes = arr((p.Resources as X | undefined)?.Resource).filter((r) => str(r.UID) !== '0' && !bool(r.IsNull) && str(r.Name));
  const resUid = new Map<string, number>();
  const resources: Resource[] = rawRes.map((r, i) => {
    const uid = num(r.UID, NaN);
    const id = Number.isInteger(uid) && uid > 0 ? uid : 100000 + i;
    resUid.set(str(r.UID), id);
    const type = bool(r.IsCostResource) ? 'cost' : (RES_FROM_MS[num(r.Type, 1)] ?? 'work');
    const res: Resource = {
      id,
      name: str(r.Name),
      type,
      initials: str(r.Initials),
      group: str(r.Group),
      maxUnits: num(r.MaxUnits, 1) || 1,
      standardRate: num(r.StandardRate),
      costPerUse: num(r.CostPerUse),
    };
    const label = str(r.MaterialLabel);
    if (label) res.materialLabel = label;
    return res;
  });
  const resById = new Map(resources.map((r) => [r.id, r]));

  // Assegnazioni
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  for (const a of arr((p.Assignments as X | undefined)?.Assignment)) {
    const t = taskById.get(uidMap.get(str(a.TaskUID)) ?? -1);
    const rid = resUid.get(str(a.ResourceUID));
    if (!t || rid === undefined) continue;
    const r = resById.get(rid)!;
    const units = r.type === 'cost' ? num(a.Cost) / 100 : num(a.Units, 1);
    t.assignments.push({ resourceId: rid, units });
  }

  const start = datePart(p.StartDate) || datePart(rawTasks[0]?.Start) || new Date().toISOString().slice(0, 10);
  const project: Project = { name, start, calendar, tasks, resources };
  if (elapsedDelays.size) applyElapsedDelays(project, elapsedDelays);
  return { project, warnings };
}

/**
 * Converte i ritardi di livellamento in giorni trascorsi (come li salva Project) in giorni
 * lavorativi: l'attività parte dal primo giorno lavorativo dopo "inizio senza ritardo +
 * giorni di calendario". L'inizio senza ritardo dipende dai predecessori già spostati, per
 * questo si ricalcola finché le date non cambiano più.
 */
function applyElapsedDelays(project: Project, elapsedDays: Map<number, number>): void {
  const cal = new WorkCalendar(project.calendar, project.start);
  const minStart = new Map<number, number>();
  for (let i = 0; i <= elapsedDays.size + 1; i++) {
    const s = schedule(project, { minStart });
    let changed = false;
    for (const [id, days] of elapsedDays) {
      const st = s.tasks.get(id);
      if (!st) continue;
      const target = cal.indexOnOrAfter(addDays(cal.dateOf(st.earlyStart - st.levelingDelay), days));
      if (minStart.get(id) !== target) {
        minStart.set(id, target);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const s = schedule(project, { minStart });
  for (const t of project.tasks) {
    const d = s.tasks.get(t.id)?.levelingDelay ?? 0;
    if (d > 0) t.levelingDelay = d;
  }
}
