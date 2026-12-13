'use client';

import { useSyncExternalStore } from 'react';
import { ALMA_PREF_KEY, type AlmaMood } from '@/config/alma';
import type { AlmaEvent } from '@/lib/alma';
import { AlmaRig } from './alma-rig';
import { cn } from '@/lib/utils';

/* ---------- Preferencia «Mostrar a Alma» (local, por dispositivo) ---------- */
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => { if (e.key === ALMA_PREF_KEY) fn(); };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(fn); window.removeEventListener('storage', onStorage); };
}
const read = () => { try { return localStorage.getItem(ALMA_PREF_KEY) !== 'off'; } catch { return true; } };

export function useAlmaVisible() {
  return useSyncExternalStore(subscribe, read, () => true);
}

export function setAlmaVisible(on: boolean) {
  try { localStorage.setItem(ALMA_PREF_KEY, on ? 'on' : 'off'); } catch { /* modo privado */ }
  listeners.forEach((fn) => fn());
}

type Props = {
  mood: AlmaMood | 'hero';
  /** Alto en px (la caja es cuadrada). */
  size: number;
  /** SOI escribe su respuesta: mueve la boca, más suave que con voz. */
  talking?: boolean;
  /** Suena su voz: habla con ritmo de sílabas. */
  speaking?: boolean;
  listening?: boolean;
  thinking?: boolean;
  /** Hacia dónde está lo que escribes (+1 a su derecha, −1 a su izquierda). */
  listenSide?: number;
  /** Un gesto (saltar, celebrar, reír, saludar…); `at` distinto = otra vez. */
  event?: { kind: AlmaEvent; at: number } | null;
  /** Antes flotaba con CSS; ahora el movimiento es suyo. Se acepta por compatibilidad. */
  float?: boolean;
  priority?: boolean;
  className?: string;
  /** Lo que se muestra si la persona ocultó a Alma. */
  fallback?: React.ReactNode;
};

/**
 * Alma viva: un muñeco articulado (cabeza, brazos, pies, cola, orejas, ojos que parpadean y miran, cejas
 * y boca que habla) animado en tiempo real. Decorativa: el texto de SOI ya dice lo que siente, así que el
 * lector de pantalla no la anuncia. Con «reducir movimiento» queda quieta con la expresión de su emoción.
 */
export function Alma({ mood, size, talking, speaking, listening, thinking, listenSide, event, priority, className, fallback = null }: Props) {
  const visible = useAlmaVisible();
  if (!visible) return <>{fallback}</>;
  return (
    <span className={cn('alma inline-flex shrink-0 items-end justify-center', className)} style={{ height: size, width: size }} data-mood={mood}>
      <AlmaRig mood={mood === 'hero' ? 'feliz' : mood} talking={talking} speaking={speaking} listening={listening} thinking={thinking}
        listenSide={listenSide} event={event} priority={priority} />
    </span>
  );
}
