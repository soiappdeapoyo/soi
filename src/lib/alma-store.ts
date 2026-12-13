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
const NOTE_KEY = 'soi:alma-nota';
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

/* ---------- Lo que Alma se queda pensando (su nota, escrita por la IA) ---------- */
export function almaNote(): string | null {
  try { return sessionStorage.getItem(NOTE_KEY); } catch { return null; }
}
export function setAlmaNote(note: string | null) {
  try { if (note) sessionStorage.setItem(NOTE_KEY, note); else sessionStorage.removeItem(NOTE_KEY); } catch { /* modo privado */ }
}

/* ---------- Lo que Alma percibe (se manda con el próximo mensaje y se reinicia) ---------- */
type Signals = { taps: number; moved: boolean; listened: boolean; returned: boolean; typingStart: number; deletions: number; lastReplyAt: number };
const sig: Signals = { taps: 0, moved: false, listened: false, returned: false, typingStart: 0, deletions: 0, lastReplyAt: 0 };
export const almaPerceive = {
  tap() { sig.taps++; },
  moved() { sig.moved = true; },
  listened() { sig.listened = true; },
  returned() { sig.returned = true; },
  typing(len: number, prevLen: number) {
    if (len > 0 && !sig.typingStart) sig.typingStart = Date.now();
    if (len < prevLen) sig.deletions++;
    if (len === 0) { sig.typingStart = 0; }
  },
  replied() { sig.lastReplyAt = Date.now(); },
  /** Lo que viaja con el mensaje (solo números y banderas). */
  take() {
    const now = Date.now();
    const out = {
      typingMs: sig.typingStart ? now - sig.typingStart : 0, deletions: sig.deletions, taps: sig.taps,
      moved: sig.moved, listened: sig.listened, returned: sig.returned,
      awayMin: sig.lastReplyAt ? Math.max(0, Math.round(((sig.typingStart || now) - sig.lastReplyAt) / 60000)) : 0,
    };
    Object.assign(sig, { taps: 0, moved: false, listened: false, returned: false, typingStart: 0, deletions: 0 });
    return out;
  },
};

export function useAlmaState(): AlmaState {
  return useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    get,
    () => SERVER,
  );
}
