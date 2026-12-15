/**
 * Modelli di progetto per la schermata "Nuovo".
 * Ogni attività è una riga "nome | durata | predecessori": il rientro (2 spazi) dà il livello,
 * le righe senza durata sono riepiloghi, i predecessori sono numeri di riga come in Project.
 */
import type { Project, ViewSettings } from './types';
import { defaultCalendar } from './calendar';
import { makeTask } from './operations';
import { parsePredecessorText } from './links';
import { sampleProject } from './sample';
import { schedule } from './scheduler';
import { setBaseline } from './baseline';
import { WorkCalendar } from './calendar';
import type { Resource } from './types';

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  /** Crea il progetto a partire dalla data di inizio (ISO). */
  create: (start: string) => Project;
}

/** Costruisce le attività da righe di testo. Lancia un errore se una riga non è valida. */
export function tasksFromOutline(outline: string): Project['tasks'] {
  const lines = outline.split('\n').filter((l) => l.trim());
  const tasks = lines.map((line, i) => {
    const level = Math.floor((line.length - line.trimStart().length) / 2) + 1;
    const [name, dur = '', preds = ''] = line.trim().split('|').map((s) => s.trim());
    const task = makeTask(i + 1, name, dur === '' ? 0 : Number(dur), level);
    const parsed = parsePredecessorText(preds);
    if (!parsed || Number.isNaN(task.duration)) throw new Error(`Riga ${i + 1} del modello non valida: ${line}`);
    task.predecessors = parsed.map((l) => {
      if (l.row < 1 || l.row > lines.length || l.row === i + 1) throw new Error(`Riga ${i + 1}: predecessore ${l.row} non valido`);
      return { predecessorId: l.row, type: l.type, lag: l.lag };
    });
    return task;
  });
  return tasks;
}

function fromOutline(name: string, outline: string, view?: ViewSettings) {
  return (start: string): Project => ({
    name,
    start,
    calendar: defaultCalendar(Number(start.slice(0, 4)) - 1, 7),
    tasks: tasksFromOutline(outline),
    resources: [],
    ...(view ? { view } : {}),
  });
}

const NUOVA_COSTRUZIONE = `
Allestimento cantiere
  Recinzione, accessi e cartellonistica | 3
  Baraccamenti e servizi igienico-assistenziali | 2 | 2II+1g
  Impianti di cantiere (elettrico, idrico, messa a terra) | 3 | 3
  Montaggio gru a torre | 2 | 4
Scavi e fondazioni
  Scotico e scavo di sbancamento | 6 | 2
  Scavi a sezione per fondazioni | 4 | 7
  Magrone e casseri | 3 | 8
  Armature e getto delle fondazioni | 6 | 9;5
  Maturazione dei getti | 7 | 10
Strutture in elevazione
  Pilastri e setti piano terra | 8 | 11
  Solaio piano primo | 8 | 13
  Pilastri e setti piano primo | 8 | 14
  Solaio di copertura | 8 | 15
  Disarmo | 5 | 16+10g
Involucro
  Murature di tamponamento | 15 | 16II+3g
  Impermeabilizzazione e manto di copertura | 8 | 16+5g
  Serramenti esterni | 10 | 19
  Isolamento a cappotto | 15 | 19
Impianti
  Impianto idrico-sanitario e scarichi | 15 | 19II+5g
  Impianto elettrico e dati | 15 | 19II+5g
  Impianto di climatizzazione | 15 | 19II+10g
Finiture
  Intonaci interni | 15 | 24;25
  Massetti e pavimenti | 15 | 28
  Tinteggiature | 10 | 29II+5g
  Porte interne e sanitari | 8 | 29
  Collaudi degli impianti | 5 | 26;31
Smobilizzo
  Smontaggio gru, pulizia e smobilizzo | 4 | 30;32;22;21
  Fine lavori | 0 | 34
`;

const ADEGUAMENTO_SCUOLA = `
Allestimento cantiere
  Sfalcio e pulizia delle aree | 2
  Recinzione, accessi e delimitazioni | 3 | 2
  Servizi igienico-assistenziali e depositi | 3 | 3II+1g
  Impianti di cantiere | 3 | 4
  Montaggio ponteggi | 5 | 5
Blocco A - Opere strutturali
  Svuotamento locali e rimozioni | 5 | 5
  Demolizioni e spicconature | 10 | 8;6
  Rinforzi strutturali (incamiciature, FRP) | 25 | 9
  Consolidamento dei solai | 15 | 10II+10g
Blocco A - Impianti e finiture
  Impianti elettrici e speciali | 15 | 10
  Impianti meccanici | 15 | 10
  Intonaci, massetti e pavimenti | 20 | 11;13II+10g
  Serramenti e tinteggiature | 15 | 15II+10g
Blocco B - Opere strutturali
  Svuotamento locali e rimozioni | 5 | 8
  Demolizioni e spicconature | 10 | 18;9
  Rinforzi strutturali (incamiciature, FRP) | 25 | 19;10
Blocco B - Impianti e finiture
  Impianti | 20 | 20
  Finiture | 25 | 22II+10g;15
Smobilizzo
  Smontaggio ponteggi | 5 | 16;23
  Pulizia e smobilizzo del cantiere | 3 | 25
  Fine lavori | 0 | 26
`;

const CRONO_PFTE = `
Fase 1 - Allestimento cantiere
  Allestimento area di cantiere | 5
  Ponteggi e opere provvisionali | 5 | 2
Fase 2 - Rimozioni e demolizioni
  Rimozioni e smontaggi | 10 | 3
  Demolizioni | 15 | 5II+5g
Fase 3 - Opere strutturali
  Opere strutturali | 40 | 6
Fase 4 - Impianti
  Impianti elettrici e speciali | 25 | 8II+20g
  Impianti meccanici | 25 | 8II+20g
Fase 5 - Finiture
  Opere di finitura | 30 | 10II+10g;11II+10g
Fase 6 - Smobilizzo e collaudi
  Smobilizzo del cantiere | 5 | 13
  Collaudi e certificazioni | 10 | 15II
  Ultimazione dei lavori | 0 | 16
`;

const PROGETTAZIONE_PFTE = `
Avvio
  Riunione di avvio e acquisizione documenti | 2
  Piano di gestione informativa (pGI) | 5 | 2
Stato di fatto
  Rilievo geometrico e laser scanner | 10 | 2
  Indagini strutturali e diagnostiche | 15 | 2+5g
  Indagini geologiche e geotecniche | 15 | 2+5g
  Modello BIM dello stato di fatto | 15 | 5
Progetto
  Analisi di vulnerabilità sismica | 15 | 6;8
  Progetto architettonico | 20 | 8
  Progetto strutturale | 20 | 10
  Progetto impiantistico | 20 | 11II+5g
  Modelli BIM di progetto e coordinamento | 15 | 11II+10g;12II+10g;13II+10g
Elaborati
  Relazioni (generale, tecnica, CAM, DNSH) | 15 | 14II+5g
  Computo metrico estimativo e quadro economico | 10 | 14
  PSC e cronoprogramma | 10 | 14II+5g
  Elenco elaborati e consegna intermedia | 2 | 16;17;18
Verifica e consegna
  Verifica del progetto | 15 | 19
  Recepimento delle osservazioni | 10 | 21
  Consegna finale | 0 | 22
`;

const STRADALE = `
Allestimento
  Installazione cantiere e segnaletica temporanea | 2
  Tracciamenti e sondaggi | 3 | 2
Tratto 1
  Fresatura della pavimentazione | 4 | 3
  Risanamenti profondi localizzati | 5 | 5
  Strato di binder | 3 | 6
  Cunette e caditoie | 5 | 5II+2g
Tratto 2
  Fresatura della pavimentazione | 4 | 5
  Risanamenti profondi localizzati | 5 | 10;6
  Strato di binder | 3 | 11;7
  Cunette e caditoie | 5 | 10II+2g;8
Finiture
  Tappeto di usura sull'intero tracciato | 4 | 7;12
  Segnaletica orizzontale e verticale | 4 | 15
  Barriere di sicurezza | 6 | 13
Smobilizzo
  Rimozione cantiere e riapertura al traffico | 1 | 16;17
  Fine lavori | 0 | 19
`;

const ENERGETICA = `
Allestimento cantiere
  Installazione del cantiere | 3
  Ponteggio di facciata | 8 | 2
Involucro
  Isolamento a cappotto | 30 | 3
  Sostituzione dei serramenti | 20 | 3II+5g
  Isolamento della copertura | 12 | 3
Impianti
  Generatore a pompa di calore | 8 | 2
  Distribuzione e terminali | 15 | 9II+3g
  Impianto fotovoltaico | 6 | 7
  Ventilazione meccanica controllata | 12 | 6II+5g
Collaudi e chiusura
  Smontaggio del ponteggio | 5 | 5;6
  Collaudi e APE post intervento | 5 | 10;11;12;14
  Fine lavori | 0 | 15
`;

const GARA = `
Analisi del bando
  Lettura del disciplinare e dei criteri | 2
  Sopralluogo | 1 | 2
  Richieste di chiarimento | 1 | 3
Offerta tecnica
  Impostazione delle relazioni per criterio | 3 | 2
  Proposte migliorative ed elaborati grafici | 8 | 6;3
  Redazione delle relazioni | 8 | 6
  Impaginazione e verifica dei limiti di pagine | 2 | 7;8
Documentazione amministrativa ed economica
  DGUE, dichiarazioni e garanzia provvisoria | 4 | 2
  Offerta economica e tempi | 2 | 9
  Firma digitale e caricamento sul portale | 1 | 11;12
  Scadenza di presentazione | 0 | 13
`;

const BUDGET = `
A - Lavori
  Allestimento cantiere e opere provvisionali | 10
  Demolizioni e rimozioni | 15 | 2
  Opere strutturali | 40 | 3
  Impianti | 30 | 4II+20g
  Finiture | 30 | 4II+30g
B - Oneri della sicurezza
  Apprestamenti, DPI collettivi e coordinamento | 95 | 2II
C - Somme a disposizione
  Direzione lavori e coordinamento in esecuzione | 95 | 2II
  Collaudi | 10 | 6
  Imprevisti | 1 | 6
  Fine lavori | 0 | 11;12
`;

const costRes = (id: number, name: string, group: string): Resource => ({ id, name, type: 'cost', initials: '', group, maxUnits: 1, standardRate: 0, costPerUse: 0 });

/** Budget per voci del quadro economico, con importi a corpo assegnati come risorse di costo. */
function budgetProject(start: string): Project {
  const p = fromOutline('Budget di commessa', BUDGET)(start);
  p.resources = [
    costRes(1, 'Opere edili', 'Lavori'),
    costRes(2, 'Opere strutturali', 'Lavori'),
    costRes(3, 'Impianti', 'Lavori'),
    costRes(4, 'Oneri della sicurezza', 'Sicurezza'),
    costRes(5, 'Spese tecniche', 'Somme a disposizione'),
    costRes(6, 'Imprevisti', 'Somme a disposizione'),
  ];
  const amounts: Record<number, [number, number]> = {
    2: [1, 35000],
    3: [1, 48000],
    4: [2, 210000],
    5: [3, 125000],
    6: [1, 95000],
    8: [4, 18000],
    10: [5, 52000],
    11: [5, 8000],
    12: [6, 20000],
  };
  const budgets: Record<number, number> = { 1: 520000, 7: 18000, 9: 95000 };
  p.tasks = p.tasks.map((t) => ({
    ...t,
    ...(amounts[t.id] ? { assignments: [{ resourceId: amounts[t.id][0], units: amounts[t.id][1] }] } : {}),
    ...(budgets[t.id] !== undefined ? { budget: budgets[t.id] } : {}),
  }));
  return p;
}

/** Cantiere con baseline e avanzamento: fondazioni più lunghe del previsto, data di stato a metà. */
function earnedValueProject(start: string): Project {
  let p: Project = { ...sampleProject(start), name: 'Costo realizzato - cantiere in corso' };
  p = setBaseline(p, schedule(p), start);
  const progress: Record<number, number> = { 2: 100, 3: 100, 5: 100, 6: 70 };
  p.tasks = p.tasks.map((t) => ({
    ...t,
    ...(progress[t.id] !== undefined ? { percentComplete: progress[t.id] } : {}),
    ...(t.id === 6 ? { duration: 11 } : {}),
    ...(t.id === 4 ? { budget: 40000 } : {}),
    ...(t.id === 1 ? { budget: 5000 } : {}),
    ...(t.id === 11 ? { budget: 2500 } : {}),
  }));
  const cal = new WorkCalendar(p.calendar, p.start);
  return { ...p, statusDate: cal.dateOf(15) };
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'nuova-costruzione',
    name: 'Nuova costruzione',
    description: 'Edificio in c.a. su due livelli: cantiere, fondazioni, strutture, involucro, impianti, finiture.',
    create: fromOutline('Nuova costruzione', NUOVA_COSTRUZIONE),
  },
  {
    id: 'adeguamento-scuola',
    name: 'Adeguamento sismico scuola',
    description: 'Ristrutturazione per blocchi successivi con rinforzi strutturali, impianti e finiture.',
    create: fromOutline('Adeguamento sismico edificio scolastico', ADEGUAMENTO_SCUOLA),
  },
  {
    id: 'crono-pfte',
    name: 'Cronoprogramma PFTE',
    description: 'Fasi di lavoro senza date (g1, g2…) per il PFTE e il PSC.',
    create: fromOutline('Cronoprogramma dei lavori (PFTE)', CRONO_PFTE, { relativeDays: true }),
  },
  {
    id: 'progettazione-pfte',
    name: 'Progettazione PFTE',
    description: 'Servizio di progettazione: rilievi, indagini, modelli BIM, elaborati, verifica e consegna.',
    create: fromOutline('Progettazione PFTE', PROGETTAZIONE_PFTE),
  },
  {
    id: 'riqualificazione-energetica',
    name: 'Riqualificazione energetica',
    description: 'Cappotto, serramenti, copertura, pompa di calore, fotovoltaico e VMC.',
    create: fromOutline('Riqualificazione energetica', ENERGETICA),
  },
  {
    id: 'manutenzione-stradale',
    name: 'Manutenzione stradale',
    description: 'Rifacimento della pavimentazione per tratti, cunette, segnaletica e barriere.',
    create: fromOutline('Manutenzione straordinaria stradale', STRADALE),
  },
  {
    id: 'gara',
    name: "Gara d'appalto",
    description: 'Preparazione di offerta tecnica, documenti amministrativi e caricamento sul portale.',
    create: fromOutline("Offerta per gara d'appalto", GARA),
  },
  {
    id: 'budget',
    name: 'Creazione budget',
    description: 'Budget per voci del quadro economico (lavori, sicurezza, somme a disposizione) con importi a corpo.',
    create: budgetProject,
  },
  {
    id: 'costo-realizzato',
    name: 'Costo realizzato',
    description: 'Cantiere in corso con baseline e avanzamento: valore acquisito, SPI, CPI e stima a finire.',
    create: earnedValueProject,
  },
  {
    id: 'esempio',
    name: 'Cantiere con risorse',
    description: 'Piccolo cantiere di esempio con squadre, mezzi, materiali e costi.',
    create: (start) => sampleProject(start),
  },
];
