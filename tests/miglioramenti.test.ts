import { describe, expect, it } from 'vitest';
import { formatRelativeDay, importMSPDI, parseRelativeDay, safeFileName } from '../src/engine';
import { cssString, pageRule, printZoom, printableWidthPx } from '../src/ui/print';
import { stripFileName } from '../src/ui/store';

describe('Giorni relativi (cronoprogrammi senza date)', () => {
  it('formatta e legge gN', () => {
    expect(formatRelativeDay(0)).toBe('g1');
    expect(formatRelativeDay(136)).toBe('g137');
    expect(parseRelativeDay('g12')).toBe(11);
    expect(parseRelativeDay(' G 3 ')).toBe(2);
    expect(parseRelativeDay('12')).toBe(11);
    expect(parseRelativeDay('g0')).toBeNull();
    expect(parseRelativeDay('lun 14/12/26')).toBeNull();
  });
});

describe('Nomi dei file', () => {
  it('toglie caratteri speciali e accenti', () => {
    expect(safeFileName("Cronoprogramma PFTE Colonna – Sicurezza (rev. 01)")).toBe('Cronoprogramma_PFTE_Colonna_Sicurezza_rev._01');
    expect(safeFileName("Attività dell'impresa: 1/2")).toBe('Attivita_dell_impresa_1_2');
    expect(safeFileName('???')).toBe('progetto');
  });
  it('ricava il nome base dal file aperto', () => {
    expect(stripFileName('C:\\Lavori\\LEX0003-PRV-CRONOPROG-XX-PR-H-C00001.xml')).toBe('LEX0003-PRV-CRONOPROG-XX-PR-H-C00001');
    expect(stripFileName('/home/a/prova.mwp.json')).toBe('prova');
    expect(stripFileName('prova.pdf')).toBe('prova');
  });
});

describe('Stampa da tavola', () => {
  it('formati A1-A4 e numeri di pagina', () => {
    expect(printableWidthPx('A1')).toBeGreaterThan(printableWidthPx('A3'));
    const rule = pageRule({ paper: 'A1', fitWidth: true, footer: 'LEX0003 · Titolo "x" · Rev. 01' });
    expect(rule).toContain('size: A1 landscape');
    expect(rule).toContain('counter(page)');
    expect(rule).toContain('counter(pages)');
    expect(rule).toContain('\\"x\\"');
    expect(cssString('a\nb')).toBe('"a b"');
  });
  it('adatta alla larghezza o a un solo foglio, senza ingrandire', () => {
    const w = printableWidthPx('A3');
    expect(printZoom({ paper: 'A3', fitWidth: true }, w * 2, 100)).toBeCloseTo(0.5);
    expect(printZoom({ paper: 'A3', fitWidth: true }, w / 2, 100)).toBe(1);
    expect(printZoom({ paper: 'A3', fitWidth: true, onePage: true }, w / 2, 100000)).toBeLessThan(0.02);
    expect(printZoom({ paper: 'A3', fitWidth: false }, w * 2, 100)).toBe(1);
  });
});

describe('Import: riepilogo dei campi ignorati', () => {
  it('elenca campi personalizzati, date effettive, scadenze e attività disattivate', () => {
    const xml = `<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project"><Name>t</Name><StartDate>2027-01-04T08:00:00</StartDate><CalendarUID>1</CalendarUID>
<Calendars><Calendar><UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar></Calendar></Calendars>
<Tasks>
<Task><UID>1</UID><ID>1</ID><Name>A</Name><OutlineLevel>1</OutlineLevel><Duration>PT16H0M0S</Duration><Deadline>2027-01-10T17:00:00</Deadline><ExtendedAttribute><FieldID>188743731</FieldID><Value>x</Value></ExtendedAttribute></Task>
<Task><UID>2</UID><ID>2</ID><Name>B</Name><OutlineLevel>1</OutlineLevel><Duration>PT8H0M0S</Duration><Active>0</Active><ActualStart>2027-01-04T08:00:00</ActualStart></Task>
</Tasks></Project>`;
    const { project, warnings } = importMSPDI(xml);
    expect(project.tasks).toHaveLength(2);
    expect(warnings.some((w) => w.includes('campi personalizzati') && w.includes('1 attività'))).toBe(true);
    expect(warnings.some((w) => w.includes('date effettive'))).toBe(true);
    expect(warnings.some((w) => w.includes('scadenze'))).toBe(true);
    expect(warnings.some((w) => w.includes('1 attività disattivate'))).toBe(true);
  });
});

describe('Modelli di progetto', () => {
  it('ogni modello si crea e si programma senza errori', async () => {
    const { PROJECT_TEMPLATES, schedule, validateProject } = await import('../src/engine');
    for (const t of PROJECT_TEMPLATES) {
      const p = t.create('2027-03-01');
      expect(validateProject(p), t.id).toBe(true);
      expect(p.tasks.length, t.id).toBeGreaterThan(5);
      const s = schedule(p);
      expect(s.projectDuration, t.id).toBeGreaterThan(10);
      expect(s.projectStart, t.id).toBe('2027-03-01');
    }
  });
  it('legge rientri, durate e predecessori', async () => {
    const { tasksFromOutline } = await import('../src/engine');
    const tasks = tasksFromOutline('Fase\n  A | 3\n  B | 2 | 2II+1g\n');
    expect(tasks.map((t) => t.outlineLevel)).toEqual([1, 2, 2]);
    expect(tasks[2].predecessors).toEqual([{ predecessorId: 2, type: 'SS', lag: 1 }]);
    expect(() => tasksFromOutline('A | 1 | 5')).toThrow();
  });
});
