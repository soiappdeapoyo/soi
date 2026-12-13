import { ALMA_MOODS, type AlmaMood } from '@/config/alma';
import type { AlmaEvent } from '@/lib/alma';

/**
 * Alma ES la IA: mientras escribe, marca lo que siente y lo que hace con su cuerpo, invisible para la persona:
 *   [[alma:triste|acercarse]] … [[alma:motivada|saltar]] … [[alma-nota:Me quedé pensando en tu entrevista]]
 * La emoción la decide la IA, no una regla. Aquí se leen las marcas y se quitan del texto.
 */
export type AlmaMark = { mood: AlmaMood; gesture: AlmaEvent | null; at: number };
export type AlmaParsed = { clean: string; marks: AlmaMark[]; note: string | null };

/** Gestos que la IA puede pedir (en español, como piensa ella) → gestos del cuerpo de Alma. */
export const ALMA_GESTURES: Record<string, AlmaEvent> = {
  saltar: 'hop', celebrar: 'celebrate', reir: 'giggle', 'reír': 'giggle', asentir: 'type',
  acercarse: 'closer', respirar: 'breathe', ladear: 'glance-right', saludar: 'wave',
};

const MARK = /\[\[\s*alma\s*:\s*([a-záéíóúñ]+)\s*(?:\|\s*([a-záéíóúñ]+)\s*)?\]\]/gi;
const NOTE = /\[\[\s*alma-nota\s*:\s*([^\]]{1,200})\]\]/gi;
/** Una marca a medio llegar en el stream ("[[alm", "[[alma:tri") no se muestra. */
const PARTIAL = /\[\[[^\]\n]{0,80}\]?$/;

export function parseAlma(raw: string): AlmaParsed {
  const marks: AlmaMark[] = [];
  let note: string | null = null;
  let clean = '';
  let last = 0;
  const all = [...raw.matchAll(new RegExp(`${MARK.source}|${NOTE.source}`, 'gi'))];
  for (const m of all) {
    clean += raw.slice(last, m.index);
    last = (m.index ?? 0) + m[0].length;
    if (m[3] !== undefined) { note = m[3].trim().replace(/\s+/g, ' ').slice(0, 90) || null; continue; }
    const mood = (m[1] ?? '').toLowerCase();
    if (!(mood in ALMA_MOODS)) continue;
    const g = (m[2] ?? '').toLowerCase();
    marks.push({ mood: mood as AlmaMood, gesture: ALMA_GESTURES[g] ?? null, at: clean.length });
  }
  clean += raw.slice(last);
  clean = clean.replace(PARTIAL, '');
  // Sin espacios dobles ni saltos sobrantes donde estaba la marca.
  clean = clean.replace(/^[ \t]+/, '').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trimEnd();
  return { clean, marks, note };
}

/** Solo el texto limpio (para mostrar, leer en voz alta o guardar). */
export const stripAlma = (raw: string) => parseAlma(raw).clean;

/** La emoción que Alma siente en este punto del texto (la última marca antes de `pos`). */
export function moodAt(marks: AlmaMark[], pos: number): AlmaMark | null {
  let cur: AlmaMark | null = null;
  for (const m of marks) if (m.at <= pos) cur = m;
  return cur;
}
