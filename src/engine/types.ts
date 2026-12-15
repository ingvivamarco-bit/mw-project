/** Tipi del modello dati. Le durate e i ritardi sono in giorni lavorativi. */

/** Tipo di collegamento (nomenclatura internazionale; in italiano FI, II, FF, IF). */
export type LinkType = 'FS' | 'SS' | 'FF' | 'SF';

export interface Dependency {
  predecessorId: number;
  type: LinkType;
  /** Ritardo (positivo) o anticipo (negativo) in giorni lavorativi. */
  lag: number;
}

export type ConstraintType =
  | 'ASAP' // Il più presto possibile
  | 'SNET' // Iniziare non prima del
  | 'FNET' // Finire non prima del
  | 'MSO'; // Deve iniziare il

export interface Constraint {
  type: ConstraintType;
  /** Data ISO (yyyy-mm-dd), richiesta per tutti i tipi tranne ASAP. */
  date?: string;
}

export interface Assignment {
  resourceId: number;
  /** Unità di assegnazione: 1 = 100%. Per le risorse materiali è la quantità. */
  units: number;
}

export interface Task {
  /** Identificativo stabile (non cambia riordinando le righe). */
  id: number;
  name: string;
  /** Durata in giorni lavorativi. 0 = attività cardine. Ignorata per le attività di riepilogo. */
  duration: number;
  /** Livello di struttura (1 = primo livello). Determina la WBS. */
  outlineLevel: number;
  /** Forza la visualizzazione come attività cardine anche con durata > 0. */
  milestone?: boolean;
  predecessors: Dependency[];
  constraint: Constraint;
  /** Percentuale di completamento 0-100. */
  percentComplete: number;
  assignments: Assignment[];
  notes?: string;
  /** Ritardo di livellamento in giorni lavorativi (come "Ritardo livellamento" di Project). */
  levelingDelay?: number;
  /** Piano di riferimento (baseline) salvato con "Imposta baseline". */
  baseline?: TaskBaseline;
  /** Budget assegnato (€): su un riepilogo vale per tutto il ramo. */
  budget?: number;
}

export interface TaskBaseline {
  /** Date ISO di inizio e fine (inclusiva). */
  start: string;
  finish: string;
  /** Durata in giorni lavorativi. */
  duration: number;
  /** Lavoro (ore) e costo. */
  work: number;
  cost: number;
}

export type ResourceType = 'work' | 'material' | 'cost';

export interface Resource {
  id: number;
  name: string;
  type: ResourceType;
  initials: string;
  group: string;
  /** Disponibilità massima (1 = 100%). */
  maxUnits: number;
  /** Tariffa standard: €/ora per lavoro, €/unità per materiale. */
  standardRate: number;
  /** Costo fisso per ogni uso (assegnazione). */
  costPerUse: number;
  /** Etichetta materiale (es. "m³"), solo per risorse materiali. */
  materialLabel?: string;
}

export interface ProjectCalendar {
  name: string;
  /** Giorni lavorativi della settimana (0 = domenica ... 6 = sabato). */
  workingWeekdays: number[];
  /** Giorni non lavorativi aggiuntivi (date ISO). */
  holidays: string[];
  /** Ore lavorative al giorno, per il calcolo del lavoro e dei costi. */
  hoursPerDay: number;
}

export interface Project {
  name: string;
  /** Data di inizio progetto (ISO). */
  start: string;
  calendar: ProjectCalendar;
  /** Attività nell'ordine di visualizzazione (struttura ad albero tramite outlineLevel). */
  tasks: Task[];
  resources: Resource[];
  /** Data in cui è stata salvata la baseline (ISO). */
  baselineSavedOn?: string;
  /** Data di stato per il costo realizzato (ISO); se assente si usa la data odierna. */
  statusDate?: string;
  /** Opzioni di visualizzazione salvate con il progetto. */
  view?: ViewSettings;
  /** Dati del cartiglio per la stampa come elaborato. */
  titleBlock?: TitleBlock;
}

export interface ViewSettings {
  /** Mostra giorni lavorativi da inizio lavori (g1, g2…) al posto delle date (cronoprogrammi PFTE). */
  relativeDays?: boolean;
  /** Nasconde le frecce dei collegamenti nel Gantt (i predecessori restano). */
  hideLinks?: boolean;
  /** Larghezza della colonna "Nome attività" in px. */
  nameWidth?: number;
  /** Nome attività su due righe. */
  wrapNames?: boolean;
}

export interface TitleBlock {
  /** Codice elaborato, es. LEX0003-PRV-CRONOPROG-XX-PR-H-C00001. */
  code?: string;
  title?: string;
  revision?: string;
  /** Data ISO. */
  date?: string;
  signature?: string;
}

/** Risultato del calcolo per una singola attività. */
export interface ScheduledTask {
  id: number;
  /** Numero di riga 1-based (come l'ID di MS Project). */
  row: number;
  wbs: string;
  isSummary: boolean;
  isMilestone: boolean;
  parentId: number | null;
  /** Durata effettiva in giorni lavorativi (calcolata per i riepiloghi). */
  duration: number;
  /** Inizio/fine anticipati e posticipati come indici di giorno lavorativo; fine esclusiva. */
  earlyStart: number;
  earlyFinish: number;
  lateStart: number;
  lateFinish: number;
  totalSlack: number;
  freeSlack: number;
  critical: boolean;
  /** Date ISO visualizzate (fine inclusiva). */
  startDate: string;
  finishDate: string;
  percentComplete: number;
  /** Ritardo di livellamento applicato (giorni lavorativi). */
  levelingDelay: number;
  /** Lavoro in ore e costo totale (risorse + costi per uso). */
  work: number;
  cost: number;
}

export interface ScheduleIssue {
  taskId: number | null;
  message: string;
}

export interface ScheduleResult {
  tasks: Map<number, ScheduledTask>;
  projectStart: string;
  projectFinish: string;
  /** Durata del progetto in giorni lavorativi. */
  projectDuration: number;
  issues: ScheduleIssue[];
}
