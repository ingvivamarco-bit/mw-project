import { parseISO } from './calendar';

const DAYS_IT = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
const MONTHS_IT = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

/** "lun 14/12/26", come nelle colonne Inizio/Fine di Project. */
export function formatDateIT(iso: string): string {
  const d = parseISO(iso);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yy = String(d.getUTCFullYear()).slice(2);
  return `${DAYS_IT[d.getUTCDay()]} ${dd}/${mm}/${yy}`;
}

export function dayLetterIT(iso: string): string {
  return ['D', 'L', 'M', 'M', 'G', 'V', 'S'][parseISO(iso).getUTCDay()];
}

export function monthLabelIT(iso: string): string {
  const d = parseISO(iso);
  return `${MONTHS_IT[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
}

export function weekLabelIT(iso: string): string {
  const d = parseISO(iso);
  return `${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS_IT[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
}

/** Accetta "14/12/26", "14/12/2026" o "2026-12-14". */
export function parseDateIT(text: string): string | null {
  const t = text.trim().replace(/^[a-zà]+\s+/i, '');
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return t;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (!m) return null;
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const mo = Number(m[2]);
  const d = Number(m[1]);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

export function formatCurrency(v: number): string {
  return v.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
}

export function formatHours(h: number): string {
  return `${Math.round(h * 100) / 100} h`;
}
