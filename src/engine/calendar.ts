import type { ProjectCalendar } from './types';

/** Date "di calendario" senza ora, in UTC per evitare problemi di fuso e ora legale. */
export function parseISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toISO(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const d = parseISO(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toISO(d);
}

export function weekday(iso: string): number {
  return parseISO(iso).getUTCDay();
}

/** Domenica di Pasqua (algoritmo di Meeus/Jones/Butcher). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Festività nazionali italiane di un anno (incluso Lunedì dell'Angelo). */
export function italianHolidays(year: number): string[] {
  const fixed = ['01-01', '01-06', '04-25', '05-01', '06-02', '08-15', '11-01', '12-08', '12-25', '12-26'];
  return [...fixed.map((md) => `${year}-${md}`), addDays(easterSunday(year), 1)].sort();
}

export function defaultCalendar(fromYear: number, years = 5): ProjectCalendar {
  const holidays: string[] = [];
  for (let y = fromYear; y < fromYear + years; y++) holidays.push(...italianHolidays(y));
  return { name: 'Standard (lun-ven, festività italiane)', workingWeekdays: [1, 2, 3, 4, 5], holidays, hoursPerDay: 8 };
}

/**
 * Converte tra date di calendario e indici di giorno lavorativo.
 * L'indice 0 è il primo giorno lavorativo a partire dalla data di inizio progetto.
 * Gli indici negativi vanno all'indietro.
 */
export class WorkCalendar {
  private readonly holidaySet: Set<string>;
  private readonly weekdays: Set<number>;
  private readonly forward: string[] = [];
  private readonly backward: string[] = [];
  readonly origin: string;

  constructor(readonly calendar: ProjectCalendar, projectStart: string) {
    if (calendar.workingWeekdays.length === 0) throw new Error('Il calendario non ha giorni lavorativi');
    this.holidaySet = new Set(calendar.holidays);
    this.weekdays = new Set(calendar.workingWeekdays);
    let d = projectStart;
    while (!this.isWorkingDay(d)) d = addDays(d, 1);
    this.origin = d;
    this.forward.push(d);
  }

  isWorkingDay(iso: string): boolean {
    return this.weekdays.has(weekday(iso)) && !this.holidaySet.has(iso);
  }

  /** Data del giorno lavorativo con l'indice dato. */
  dateOf(index: number): string {
    if (index >= 0) {
      while (this.forward.length <= index) {
        let d = addDays(this.forward[this.forward.length - 1], 1);
        while (!this.isWorkingDay(d)) d = addDays(d, 1);
        this.forward.push(d);
      }
      return this.forward[index];
    }
    const k = -index - 1;
    while (this.backward.length <= k) {
      let d = addDays(this.backward.length ? this.backward[this.backward.length - 1] : this.origin, -1);
      while (!this.isWorkingDay(d)) d = addDays(d, -1);
      this.backward.push(d);
    }
    return this.backward[k];
  }

  /**
   * Indice del primo giorno lavorativo uguale o successivo alla data.
   * Utile per i vincoli "non prima del".
   */
  indexOnOrAfter(iso: string): number {
    if (iso <= this.origin) {
      let i = 0;
      while (this.dateOf(i - 1) >= iso) i--;
      return i;
    }
    let i = 0;
    while (this.dateOf(i) < iso) i++;
    return i;
  }
}
