'use client';

import { useSyncExternalStore } from 'react';
import { ALMA_MOODS, type AlmaMood } from '@/config/alma';
import type { AlmaEvent } from '@/lib/alma';

/**
 * Estado de Alma compartido por toda la app: su emoción (la de la conversación), si SOI piensa,
 * habla o te escucha, y el último gesto pedido. La emoción sobrevive al cambiar de pantalla
 * (sessionStorage) y se suaviza a «feliz» tras un rato sin conversar.
 */
export type AlmaState = {
  mood: AlmaMood;
  thinking: boolean;
  talking: boolean;
  listening: boolean;
  event: { kind: AlmaEvent; at: number } | null;
};

const MOOD_KEY = 'soi:alma-mood';
const MOOD_TTL_MS = 20 * 60_000;

function initialMood(): AlmaMood {
  if (typeof window === 'undefined') return 'feliz';
  try {
    const raw = sessionStorage.getItem(MOOD_KEY);
    if (!raw) return 'feliz';
    const { mood, at } = JSON.parse(raw) as { mood: string; at: number };
    return mood in ALMA_MOODS && Date.now() - at < MOOD_TTL_MS ? (mood as AlmaMood) : 'feliz';
  } catch { return 'feliz'; }
}

const SERVER: AlmaState = { mood: 'feliz', thinking: false, talking: false, listening: false, event: null };
let state: AlmaState | null = null;
const listeners = new Set<() => void>();
const get = () => (state ??= { ...SERVER, mood: initialMood() });

function emit() { listeners.forEach((fn) => fn()); }

export function almaSet(patch: Partial<Omit<AlmaState, 'event'>>) {
  const cur = get();
  const next = { ...cur, ...patch };
  if (Object.keys(patch).every((k) => cur[k as keyof AlmaState] === next[k as keyof AlmaState])) return;
  state = next;
  if (patch.mood && patch.mood !== cur.mood) {
    try { sessionStorage.setItem(MOOD_KEY, JSON.stringify({ mood: patch.mood, at: Date.now() })); } catch { /* modo privado */ }
  }
  emit();
}

/** Pide un gesto (saltar, celebrar, reírse…). */
export function almaReact(kind: AlmaEvent) {
  state = { ...get(), event: { kind, at: Date.now() } };
  emit();
}

export function useAlmaState(): AlmaState {
  return useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    get,
    () => SERVER,
  );
}
