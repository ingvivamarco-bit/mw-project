import { describe, expect, it } from 'vitest';
import { formatRelativeDay, importMSPDI, parseRelativeDay, safeFileName } from '../src/engine';
import { cssString, pageRule, pageSizeMm, printZoom, printableWidthPx } from '../src/ui/print';
import { folderOf, pdfBaseName, stripFileName } from '../src/ui/store';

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
    expect(folderOf('Z:\\VTS\\08_Sicurezza_CSP\\LEX.mwp.json')).toBe('Z:\\VTS\\08_Sicurezza_CSP');
    expect(folderOf('prova.json')).toBe('');
  });
  it('il PDF prende il nome dal codice elaborato', async () => {
    const { sampleProject } = await import('../src/engine');
    const p = { ...sampleProject(), titleBlock: { code: 'LEX0003-PRV-CRONOPROG-XX-PR-H-C00001', title: 'Cronoprogramma' } };
    expect(pdfBaseName(p, 'altro')).toBe('LEX0003-PRV-CRONOPROG-XX-PR-H-C00001');
    expect(pdfBaseName(sampleProject(), 'altro')).toBe('altro');
  });
});

describe('Stampa da tavola', () => {
  it('formati A1-A4 e numeri di pagina', () => {
    expect(printableWidthPx('A1')).toBeGreaterThan(printableWidthPx('A3'));
    const rule = pageRule({ paper: 'A1', fitWidth: true, footer: 'LEX0003 · Titolo "x" · Rev. 01' });
    // Formato in mm: Chromium non riconosce "A1" e userebbe Letter.
    expect(rule).toContain('size: 841mm 594mm');
    expect(pageRule({ paper: 'A0', fitWidth: true })).toContain('size: 1189mm 841mm');
    expect(pageRule({ paper: 'A3', orientation: 'portrait', fitWidth: true })).toContain('size: 297mm 420mm');
    expect(pageRule({ paper: 'A1', fitWidth: true, pageNumbers: false })).not.toContain('counter(page)');
    expect(pageSizeMm('A1')).toEqual({ width: 841, height: 594 });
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

describe('Budget e costo realizzato', () => {
  it('valore pianificato, acquisito ed effettivo alla data di stato', async () => {
    const { costAnalysis, defaultCalendar, schedule, setBaseline, parseEuro } = await import('../src/engine');
    const base = {
      name: 'ev',
      start: '2027-03-01',
      calendar: defaultCalendar(2026, 3),
      resources: [{ id: 1, name: 'Squadra', type: 'work' as const, initials: '', group: '', maxUnits: 1, standardRate: 10, costPerUse: 0 }],
      tasks: [
        { id: 1, name: 'Fase', duration: 0, outlineLevel: 1, predecessors: [], constraint: { type: 'ASAP' as const }, percentComplete: 0, assignments: [], budget: 1000 },
        { id: 2, name: 'A', duration: 10, outlineLevel: 2, predecessors: [], constraint: { type: 'ASAP' as const }, percentComplete: 0, assignments: [{ resourceId: 1, units: 1 }] },
      ],
    };
    // 10 g × 8 h × 10 €/h = 800 €
    let p = setBaseline(base, schedule(base), '2027-03-01');
    p = { ...p, statusDate: '2027-03-05', tasks: p.tasks.map((t) => (t.id === 2 ? { ...t, percentComplete: 25 } : t)) };
    let a = costAnalysis(p, schedule(p), '2027-01-01');
    expect(a.total.bac).toBe(800);
    expect(a.total.pv).toBeCloseTo(400); // 5 giorni su 10
    expect(a.total.ev).toBeCloseTo(200);
    expect(a.total.ac).toBeCloseTo(200);
    expect(a.total.spi).toBeCloseTo(0.5);
    expect(a.total.cpi).toBeCloseTo(1);
    expect(a.rows.get(1)!.budget).toBe(1000);
    // La durata raddoppia: il costo previsto sale a 1600, CPI 0,5 e stima a finire 1600.
    p = { ...p, tasks: p.tasks.map((t) => (t.id === 2 ? { ...t, duration: 20 } : t)) };
    a = costAnalysis(p, schedule(p), '2027-01-01');
    expect(a.total.cost).toBe(1600);
    expect(a.total.ac).toBeCloseTo(400);
    expect(a.total.cpi).toBeCloseTo(0.5);
    expect(a.total.eac).toBeCloseTo(1600);
    expect(a.curve[a.curve.length - 1].planned).toBeCloseTo(1600);
    expect(a.curve[a.curve.length - 1].baseline).toBeCloseTo(800);
    expect(parseEuro('12.500,50')).toBe(12500.5);
    expect(parseEuro('€ 1.000')).toBe(1000);
    expect(parseEuro('800')).toBe(800);
    expect(parseEuro('')).toBeNull();
    expect(parseEuro('abc')).toBeNaN();
  });
  it('i modelli di budget e costo realizzato hanno i dati attesi', async () => {
    const { PROJECT_TEMPLATES, costAnalysis, schedule } = await import('../src/engine');
    const b = PROJECT_TEMPLATES.find((t) => t.id === 'budget')!.create('2027-03-01');
    const ab = costAnalysis(b, schedule(b), '2027-03-01');
    expect(ab.total.budget).toBe(633000);
    expect(ab.total.cost).toBe(611000);
    const e = PROJECT_TEMPLATES.find((t) => t.id === 'costo-realizzato')!.create('2027-03-01');
    const ae = costAnalysis(e, schedule(e), '2027-03-01');
    expect(ae.total.spi!).toBeLessThan(1);
    expect(ae.total.cpi!).toBeLessThan(1);
  });
});
