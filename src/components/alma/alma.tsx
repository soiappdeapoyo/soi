'use client';

import { useSyncExternalStore } from 'react';
import { ALMA_PREF_KEY, almaSrc, type AlmaMood } from '@/config/alma';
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
  /** Alto en px. */
  size: number;
  /** Mientras SOI escribe o habla: un rebote suave. */
  talking?: boolean;
  /** Flota en su lugar (presencia). */
  float?: boolean;
  priority?: boolean;
  className?: string;
  /** Lo que se muestra si la persona ocultó a Alma. */
  fallback?: React.ReactNode;
};

/**
 * Alma, la cara de SOI (imágenes de `public/alma/`). Decorativa: el texto de SOI ya dice lo que siente,
 * así que el lector de pantalla no la anuncia. Con «reducir movimiento» no flota ni rebota.
 */
export function Alma({ mood, size, talking, float, priority, className, fallback = null }: Props) {
  const visible = useAlmaVisible();
  if (!visible) return <>{fallback}</>;
  return (
    <span
      className={cn('alma inline-flex shrink-0 items-end justify-center', float && 'alma-float', talking && 'alma-talk', className)}
      style={{ height: size, width: size }}
      data-mood={mood}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={mood}
        src={almaSrc(mood)}
        alt=""
        aria-hidden="true"
        data-bare
        draggable={false}
        decoding="async"
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        className="alma-img h-full w-full select-none object-contain"
      />
    </span>
  );
}
