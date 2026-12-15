import { describe, expect, it } from 'vitest';
import { durationToHours, exportMSPDI, importMSPDI, levelResources, sampleProject, schedule, setBaseline } from '../src/engine';

describe('XML di Microsoft Project (MSPDI)', () => {
  it('durate ISO 8601', () => {
    expect(durationToHours('PT40H0M0S')).toBe(40);
    expect(durationToHours('PT7H30M0S')).toBe(7.5);
    expect(durationToHours('P2DT4H')).toBe(52);
  });

  it('esporta e reimporta il progetto senza perdite', () => {
    const p = sampleProject();
    p.tasks[4] = { ...p.tasks[4], constraint: { type: 'SNET', date: '2027-01-20' }, notes: 'Scavo a sezione obbligata & trasporto' };
    const xml = exportMSPDI(p);
    expect(xml).toContain('<Project xmlns="http://schemas.microsoft.com/project">');
    expect(xml).toContain('&amp; trasporto');
    const { project: q, warnings } = importMSPDI(xml);
    expect(warnings).toEqual([]);
    expect(q.name).toBe(p.name);
    expect(q.calendar.workingWeekdays).toEqual([1, 2, 3, 4, 5]);
    expect(q.calendar.holidays).toEqual(p.calendar.holidays);
    expect(q.tasks.map((t) => [t.id, t.name, t.duration, t.outlineLevel])).toEqual(
      p.tasks.map((t) => [t.id, t.name, schedule(p).tasks.get(t.id)!.isSummary ? 0 : t.duration, t.outlineLevel]),
    );
    expect(q.tasks.map((t) => t.predecessors)).toEqual(p.tasks.map((t) => t.predecessors));
    expect(q.tasks[4].constraint).toEqual({ type: 'SNET', date: '2027-01-20' });
    expect(q.tasks[4].notes).toBe('Scavo a sezione obbligata & trasporto');
    expect(q.resources).toEqual(p.resources);
    expect(q.tasks.map((t) => t.assignments)).toEqual(p.tasks.map((t) => t.assignments));
    // Stesso risultato di calcolo
    const a = schedule(p);
    const b = schedule(q);
    expect(b.projectFinish).toBe(a.projectFinish);
    for (const t of p.tasks) expect(b.tasks.get(t.id)!.startDate).toBe(a.tasks.get(t.id)!.startDate);
  });

  it('legge un file in stile Project con riepilogo di progetto, manuali e vincoli non supportati', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <Title>Prova</Title><StartDate>2026-12-14T08:00:00</StartDate><MinutesPerDay>480</MinutesPerDay><CalendarUID>1</CalendarUID>
  <Calendars><Calendar><UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar>
    <WeekDays>
      <WeekDay><DayType>1</DayType><DayWorking>0</DayWorking></WeekDay>
      <WeekDay><DayType>7</DayType><DayWorking>0</DayWorking></WeekDay>
      <WeekDay><DayType>0</DayType><DayWorking>0</DayWorking><TimePeriod><FromDate>2026-12-24T00:00:00</FromDate><ToDate>2026-12-25T23:59:00</ToDate></TimePeriod></WeekDay>
    </WeekDays>
    <Exceptions><Exception><TimePeriod><FromDate>2027-01-06T00:00:00</FromDate><ToDate>2027-01-06T23:59:00</ToDate></TimePeriod><Type>1</Type><DayWorking>0</DayWorking></Exception></Exceptions>
  </Calendar></Calendars>
  <Tasks>
    <Task><UID>0</UID><ID>0</ID><Name>Prova</Name><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task>
    <Task><UID>1</UID><ID>1</ID><Name>Fase</Name><OutlineLevel>1</OutlineLevel><Summary>1</Summary><Duration>PT80H0M0S</Duration></Task>
    <Task><UID>2</UID><ID>2</ID><Name>A</Name><OutlineLevel>2</OutlineLevel><Duration>PT24H0M0S</Duration><Manual>1</Manual></Task>
    <Task><UID>3</UID><ID>3</ID><Name>B</Name><OutlineLevel>2</OutlineLevel><Duration>PT16H0M0S</Duration><ConstraintType>7</ConstraintType>
      <PredecessorLink><PredecessorUID>2</PredecessorUID><Type>3</Type><LinkLag>4800</LinkLag><LagFormat>7</LagFormat></PredecessorLink></Task>
    <Task><UID>4</UID><ID>4</ID><Name>Fine</Name><OutlineLevel>1</OutlineLevel><Duration>PT0H0M0S</Duration><Milestone>1</Milestone>
      <PredecessorLink><PredecessorUID>1</PredecessorUID><Type>1</Type></PredecessorLink></Task>
  </Tasks>
  <Resources><Resource><UID>0</UID><ID>0</ID></Resource><Resource><UID>1</UID><ID>1</ID><Name>Squadra</Name><Type>1</Type><MaxUnits>1.00</MaxUnits><StandardRate>35</StandardRate></Resource></Resources>
  <Assignments><Assignment><UID>1</UID><TaskUID>2</TaskUID><ResourceUID>1</ResourceUID><Units>0.5</Units></Assignment>
    <Assignment><UID>2</UID><TaskUID>3</TaskUID><ResourceUID>-65535</ResourceUID><Units>1</Units></Assignment></Assignments>
</Project>`;
    const { project, warnings } = importMSPDI(xml);
    expect(project.calendar.workingWeekdays).toEqual([1, 2, 3, 4, 5]);
    expect(project.calendar.holidays).toEqual(['2026-12-24', '2026-12-25', '2027-01-06']);
    expect(project.tasks.map((t) => t.name)).toEqual(['Fase', 'A', 'B', 'Fine']);
    expect(project.tasks[2].predecessors).toEqual([{ predecessorId: 2, type: 'SS', lag: 1 }]);
    expect(project.tasks[1].assignments).toEqual([{ resourceId: 1, units: 0.5 }]);
    expect(project.tasks[2].assignments).toEqual([]);
    expect(warnings.some((w) => w.includes('manuale'))).toBe(true);
    expect(warnings.some((w) => w.includes('Finire non oltre il'))).toBe(true);
    const s = schedule(project);
    expect(s.issues).toEqual([]);
    expect(s.tasks.get(4)!.startDate).toBe('2026-12-16');
  });

  it('scrive i dati che servono a Project per non ricalcolare durate e quantità', () => {
    const xml = exportMSPDI(sampleProject());
    // Ogni risorsa ha un proprio calendario basato su quello di progetto.
    expect(xml).toContain('<Calendar><UID>1005</UID><Name>Calcestruzzo C25/30</Name><IsBaseCalendar>0</IsBaseCalendar><BaseCalendarUID>1</BaseCalendarUID></Calendar>');
    expect(xml).toMatch(/<Resource><UID>5<\/UID>.*?<CalendarUID>1005<\/CalendarUID><\/Resource>/);
    // Attività con calendario esplicito, nell'ordine dello schema.
    expect(xml).toMatch(/<Name>Maturazione getto<\/Name>.*?<ConstraintType>0<\/ConstraintType><CalendarUID>1<\/CalendarUID>/);
    // Materiale a consumo fisso: quantità anche come Work, altrimenti Project la legge come consumo orario.
    expect(xml).toContain('<ResourceUID>5</ResourceUID><Finish>2027-02-01T17:00:00</Finish><Start>2027-01-21T08:00:00</Start><Units>40</Units><Work>PT40H0M0S</Work>');
  });

  it('conserva il ritardo di livellamento in giorni trascorsi, come lo legge Project', () => {
    const leveled = levelResources(sampleProject()).project;
    const xml = exportMSPDI(leveled);
    // Baraccamenti: da mar 12/01 a gio 14/01 = 2 giorni trascorsi (2 × 1440 min × 10).
    expect(xml).toContain('<LevelingDelay>28800</LevelingDelay><LevelingDelayFormat>8</LevelingDelayFormat>');
    const back = importMSPDI(xml).project;
    expect(back.tasks.find((t) => t.id === 3)!.levelingDelay).toBe(2);
    expect(schedule(back).projectFinish).toBe(schedule(leveled).projectFinish);
  });

  it('converte i giorni trascorsi attraverso il fine settimana', () => {
    const p = sampleProject();
    // Maturazione getto parte mar 02/02: 4 giorni lavorativi di ritardo portano a lun 08/02 (6 giorni trascorsi).
    p.tasks.find((t) => t.id === 7)!.levelingDelay = 4;
    const xml = exportMSPDI(p);
    expect(xml).toContain('<LevelingDelay>86400</LevelingDelay><LevelingDelayFormat>8</LevelingDelayFormat>');
    const back = importMSPDI(xml).project;
    expect(back.tasks.find((t) => t.id === 7)!.levelingDelay).toBe(4);
    expect(schedule(back).tasks.get(7)!.startDate).toBe('2027-02-08');
  });

  it('conserva la baseline e scrive i costi in centesimi come Project', () => {
    const p = sampleProject();
    p.resources.push({ id: 7, name: 'Oneri sicurezza', type: 'cost', initials: 'OS', group: '', maxUnits: 1, standardRate: 0, costPerUse: 0 });
    p.tasks[1].assignments.push({ resourceId: 7, units: 1500 });
    const withBl = setBaseline(p, schedule(p), '2026-12-14');
    const xml = exportMSPDI(withBl);
    expect(xml).toContain('<ResourceUID>7</ResourceUID><Cost>150000</Cost>');
    expect(xml).toMatch(/<Resource><UID>7<\/UID>.*?<IsCostResource>1<\/IsCostResource><\/Resource>/);
    expect(xml).toContain('<Baseline><Number>0</Number><Start>2027-01-11T08:00:00</Start><Finish>2027-01-13T17:00:00</Finish>');
    const back = importMSPDI(xml).project;
    expect(back.tasks[1].assignments.find((a) => a.resourceId === 7)!.units).toBe(1500);
    expect(back.tasks.map((t) => t.baseline)).toEqual(withBl.tasks.map((t) => t.baseline));
  });

  it('decodifica i riferimenti numerici e non raddoppia l\'escape degli apostrofi', () => {
    const p = sampleProject();
    p.tasks[1].name = "Pulizia dell'area";
    const xml = exportMSPDI(p).replace('Pulizia dell&apos;area', 'Pulizia dell&#x27;area');
    const back = importMSPDI(xml).project;
    expect(back.tasks[1].name).toBe("Pulizia dell'area");
    expect(exportMSPDI(back)).toContain('<Name>Pulizia dell&apos;area</Name>');
    expect(exportMSPDI(back)).not.toContain('&amp;#');
  });

  it("scrive l'assegnazione vuota di Project per le attività senza risorse", () => {
    const xml = exportMSPDI(sampleProject());
    // Maturazione getto (id 7, 5 g) non ha risorse.
    expect(xml).toContain('<TaskUID>7</TaskUID><ResourceUID>-65535</ResourceUID><Finish>2027-02-08T17:00:00</Finish><Start>2027-02-02T08:00:00</Start><Units>1</Units><Work>PT40H0M0S</Work>');
    expect(xml).toContain('<ManualDuration>PT40H0M0S</ManualDuration>');
    // L'assegnazione vuota non diventa una risorsa all'importazione.
    expect(importMSPDI(xml).project.tasks.find((t) => t.id === 7)!.assignments).toEqual([]);
  });

  it('rifiuta file che non sono di Project', () => {
    expect(() => importMSPDI('<html><body/></html>')).toThrow();
  });
});
