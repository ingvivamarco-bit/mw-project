import type { Dependency, LinkType } from './types';
import { parseDuration, formatLag } from './duration';

/** Sigle italiane usate da Microsoft Project. */
export const LINK_LABELS_IT: Record<LinkType, string> = { FS: 'FI', SS: 'II', FF: 'FF', SF: 'IF' };
export const LINK_NAMES_IT: Record<LinkType, string> = {
  FS: 'Fine-Inizio (FI)',
  SS: 'Inizio-Inizio (II)',
  FF: 'Fine-Fine (FF)',
  SF: 'Inizio-Fine (IF)',
};

const FROM_LABEL: Record<string, LinkType> = {
  FI: 'FS', FS: 'FS', II: 'SS', SS: 'SS', FF: 'FF', IF: 'SF', SF: 'SF',
};

export interface ParsedLink {
  /** Numero di riga (colonna ID) del predecessore. */
  row: number;
  type: LinkType;
  lag: number;
}

/**
 * Analizza il testo della colonna Predecessori, es. "3;5II+2g;7FF-1g".
 * I numeri sono numeri di riga, come in Project.
 */
export function parsePredecessorText(text: string): ParsedLink[] | null {
  const out: ParsedLink[] = [];
  for (const raw of text.split(/[;,]/)) {
    const part = raw.trim().toUpperCase().replace(/\s+/g, '');
    if (!part) continue;
    const m = part.match(/^(\d+)(FI|FS|II|SS|FF|IF|SF)?(?:([+-])(.+))?$/);
    if (!m) return null;
    let lag = 0;
    if (m[3]) {
      const d = parseDuration(m[4].toLowerCase());
      if (d === null) return null;
      lag = m[3] === '-' ? -d : d;
    }
    out.push({ row: Number(m[1]), type: FROM_LABEL[m[2] ?? 'FI'], lag });
  }
  return out;
}

export function formatPredecessors(deps: Dependency[], rowOf: (id: number) => number | undefined): string {
  return deps
    .map((d) => {
      const row = rowOf(d.predecessorId);
      if (row === undefined) return null;
      const type = d.type === 'FS' && d.lag === 0 ? '' : LINK_LABELS_IT[d.type];
      return `${row}${type}${formatLag(d.lag)}`;
    })
    .filter(Boolean)
    .join(';');
}
