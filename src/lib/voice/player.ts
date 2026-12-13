'use client';

/**
 * Reproductor único de la voz guía (módulo mínimo, se puede importar de forma estática).
 * iOS solo deja reproducir audio si el primer play() ocurre dentro de un toque: unlockAudio() se llama
 * de forma síncrona en ese toque y el mismo elemento se reutiliza después para toda la guía.
 */
let player: HTMLAudioElement | null = null;
let unlocked = false;

const SILENCE = 'data:audio/mpeg;base64,//NAxAAAAANIAAAAAExBTUUDAAkIAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/80LEAAAAA0gAAAAATEFNRQMACQgABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/80DEAAAAA0gAAAAATEFNRQMACQgABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/zQsQAAAADSAAAAABMQU1FAwAJCAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/zQMQAAAADSAAAAABMQU1FAwAJCAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//NCxAAAAANIAAAAAExBTUUDAAkIAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

/* ---------- ¿Está sonando la voz de SOI? (para que Alma hable al mismo tiempo) ---------- */
const voiceListeners = new Set<(on: boolean) => void>();
let voiceOn = false;
let voiceOff: ReturnType<typeof setTimeout> | undefined;
/** Entre fragmentos hay silencios cortos: se espera un poco antes de decir que ya no habla. */
export function setVoiceActive(on: boolean) {
  clearTimeout(voiceOff);
  if (on) { if (!voiceOn) { voiceOn = true; voiceListeners.forEach((fn) => fn(true)); } return; }
  voiceOff = setTimeout(() => { if (voiceOn) { voiceOn = false; voiceListeners.forEach((fn) => fn(false)); } }, 450);
}
export function onVoiceActivity(fn: (on: boolean) => void) {
  voiceListeners.add(fn); fn(voiceOn);
  return () => { voiceListeners.delete(fn); };
}

export function getPlayer(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!player) {
    const p = new Audio(); p.preload = 'auto'; player = p;
    p.addEventListener('playing', () => { if (!p.src.startsWith('data:')) setVoiceActive(true); });
    for (const ev of ['pause', 'ended', 'error', 'emptied']) p.addEventListener(ev, () => setVoiceActive(false));
  }
  return player;
}

export function isUnlocked() {
  return unlocked;
}

export function unlockAudio() {
  const p = getPlayer();
  if (!p || unlocked) return;
  p.src = SILENCE;
  void p.play().then(() => { p.pause(); unlocked = true; }).catch(() => {});
}
