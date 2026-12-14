/** Analisi e formattazione delle durate in stile Project ("5 g", "2 s", "0 g"). */

const UNITS: Record<string, number> = {
  g: 1, gg: 1, giorno: 1, giorni: 1, d: 1, day: 1, days: 1,
  s: 5, sett: 5, settimana: 5, settimane: 5, w: 5, wk: 5,
  me: 20, mese: 20, mesi: 20, mo: 20,
};

/** Restituisce la durata in giorni lavorativi, oppure null se il testo non è valido. */
export function parseDuration(text: string): number | null {
  const m = text.trim().toLowerCase().replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*([a-z]*)\??$/);
  if (!m) return null;
  const value = Number(m[1]);
  const unit = m[2] || 'g';
  const factor = UNITS[unit];
  if (factor === undefined) return null;
  return Math.round(value * factor);
}

export function formatDuration(days: number): string {
  return `${days} g`;
}

/** Formatta un ritardo per la colonna Predecessori: "+2g", "-1g". */
export function formatLag(days: number): string {
  if (days === 0) return '';
  return `${days > 0 ? '+' : ''}${days}g`;
}
