/**
 * Alma vuela por la landing (puro y testeado): a dónde va (su lugar junto al chat o la percha de la sección que
 * estás leyendo), cómo llega (un resorte con un poco de rebote) y la vuelta que da para llamar la atención.
 */
export type Vec = { x: number; y: number; s: number };
export type Rect = { top: number; bottom: number; left: number; width: number };
export type Perch = { rect: Rect; side: 'left' | 'right'; line: string };

/** Tamaño de Alma volando (px). */
export const flySize = (vw: number) => (vw < 640 ? 68 : 92);
/** Ancho del contenido de la landing (max-w-5xl). */
const CONTENT = 1024;

/** La sección cuya altura cruza el centro de la pantalla (o la última que ya pasó). */
export function currentPerch(perches: Perch[], vh: number): Perch | null {
  const mid = vh * 0.5;
  let last: Perch | null = null;
  for (const p of perches) {
    if (p.rect.top <= mid && p.rect.bottom >= mid) return p;
    if (p.rect.top <= mid) last = p;
  }
  return last;
}

/**
 * Dónde se posa: en el teléfono, siempre en la esquina de abajo a la derecha (no tapa el texto); en pantallas
 * anchas, en el margen junto a la sección, a la altura de su título, sin salirse de la pantalla.
 */
export function perchTarget(p: Perch | null, vw: number, vh: number): Vec {
  const s = flySize(vw);
  const corner = { x: vw - s - 12, y: vh - s - 20, s };
  if (!p || vw < 768) return corner;
  const margin = (vw - CONTENT) / 2;
  if (margin < s + 24) return { ...corner, x: p.side === 'left' ? 12 : corner.x };
  const x = p.side === 'left' ? Math.max(12, margin - s - 16) : Math.min(vw - s - 12, vw - margin + 16);
  const y = Math.min(vh - s - 24, Math.max(84, p.rect.top + 32));
  return { x, y, s };
}

/** Un paso del resorte (posición y tamaño). `dt` en segundos; con rebote suave al llegar. */
export function springStep(pos: Vec, vel: Vec, target: Vec, dt: number, k = 42, c = 11): { pos: Vec; vel: Vec } {
  const step = Math.min(dt, 1 / 30);
  const v = {
    x: vel.x + (k * (target.x - pos.x) - c * vel.x) * step,
    y: vel.y + (k * (target.y - pos.y) - c * vel.y) * step,
    s: vel.s + (k * (target.s - pos.s) - c * vel.s) * step,
  };
  return { vel: v, pos: { x: pos.x + v.x * step, y: pos.y + v.y * step, s: pos.s + v.s * step } };
}

/** Duración de la vuelta para llamar la atención (ms). */
export const LOOP_MS = 1800;
/** La vuelta: sube, da un giro y regresa a su lugar (desplazamiento en px para el progreso 0–1). */
export function loopOffset(p: number): { x: number; y: number } {
  if (p <= 0 || p >= 1) return { x: 0, y: 0 };
  const a = p * Math.PI * 2;
  return { x: -Math.sin(a) * 56, y: -Math.sin(p * Math.PI) * 70 - (1 - Math.cos(a)) * 18 };
}

/** «Texto|lado» del atributo data-alma de una sección. */
export function parsePerch(attr: string | null): { line: string; side: 'left' | 'right' } | null {
  if (!attr) return null;
  const [line, side] = attr.split('|');
  if (!line?.trim()) return null;
  return { line: line.trim(), side: side?.trim() === 'left' ? 'left' : 'right' };
}
