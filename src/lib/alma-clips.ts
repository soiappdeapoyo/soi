import { ALMA_CLIP_FILES, type AlmaClip } from '@/config/alma-clips';
import type { AlmaMood } from '@/config/alma';
import type { AlmaEvent } from '@/lib/alma';

/**
 * Cuándo Alma usa un microvideo (puro, testeable). Los clips (con IA, procesados con Remotion) son sus
 * momentos expresivos: al cambiar de emoción y en sus gestos. Empiezan y terminan en su pose de reposo, así que
 * el cambio con el muñeco es un CORTE, no un fundido: mientras se ve el video, el muñeco vectorial no se dibuja
 * ni se mueve (mezclarlos dejaba ver dos Almas superpuestas). Nunca mientras habla, la escuchas o piensa: ahí
 * manda el muñeco, que mueve la boca con el volumen real de la voz.
 */
export const CLIP_FADE_S = 0.08;

/** Gestos que tienen su clip (los nombres de los clips son los mismos que los gestos). */
const GESTURE_CLIPS = new Set<AlmaEvent>(['wave', 'giggle', 'hop', 'celebrate', 'stretch', 'look-around', 'swing', 'tilt', 'breathe']);

export type ClipTrigger = { kind: 'event'; event: AlmaEvent } | { kind: 'mood'; mood: AlmaMood };

export function clipFor(t: ClipTrigger, files: Record<string, AlmaClip> = ALMA_CLIP_FILES): AlmaClip | null {
  const id = t.kind === 'mood' ? t.mood : GESTURE_CLIPS.has(t.event) ? t.event : null;
  return id ? files[id] ?? null : null;
}

export type Busy = { speaking?: boolean; talking?: boolean; listening?: boolean; thinking?: boolean; still?: boolean };

/** Su voz suena, te escucha o piensa (o «reducir movimiento»): sin clips. */
export const clipBlocked = (b: Busy) => Boolean(b.speaking || b.talking || b.listening || b.thinking || b.still);

export type ClipPhase = { phase: 'in' | 'play' | 'out'; mix: number };

/** Un paso del clip: aparece, se ve y se va al acabar el video (o si algo lo interrumpe). */
export function stepClip(c: ClipPhase, dt: number, remaining: number, interrupt: boolean): ClipPhase | null {
  let { phase, mix } = c;
  if (interrupt || remaining <= CLIP_FADE_S) phase = 'out';
  if (phase === 'in') { mix = Math.min(1, mix + dt / CLIP_FADE_S); if (mix >= 1) phase = 'play'; }
  if (phase === 'out') { mix = Math.max(0, mix - dt / CLIP_FADE_S); if (mix <= 0) return null; }
  return { phase, mix };
}
