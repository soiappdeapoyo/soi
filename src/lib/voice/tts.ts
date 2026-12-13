'use client';

import { DEFAULT_GUIDE_VOICE, guideVoice, type VoiceStyle } from '@/config/voices';
import { cueIdFor, cueUrl } from '@/config/voice-cues';
import { getPlayer, isUnlocked, registerEnvelope, setVoiceActive, unlockAudio } from './player';

export { unlockAudio };

/**
 * Voz guía de SOI.
 * - Principal: voz neuronal (Gemini TTS vía /api/tts, MP3 en caché): humana, con estilo de guía.
 * - Respaldo: Web Speech API del navegador (si no hay acceso, clave, conexión o se alcanzó el tope diario).
 * Un solo <audio> reutilizado: se "desbloquea" con el primer toque (requisito de iOS para reproducir sin gesto).
 */

type Opts = { style?: VoiceStyle; rate?: number; pauseMs?: number };

let generation = 0;
let speaking = false;
let neuralOff = false; // si el servidor dice que no hay voz neuronal, no insistimos en esta sesión
let neuralErrors = 0; // fallos seguidos del proveedor: con 2, la sesión sigue con la voz del navegador sin esperar
let cuesOff = false; // si una indicación fija no llega, las siguientes van directo a la voz del navegador (a tiempo)
const audioCache = new Map<string, Promise<string | null>>();
let currentVoice: string = DEFAULT_GUIDE_VOICE;

/** La voz de la persona (perfil): las indicaciones fijas se piden ya con ella, sin pasar por la sesión. */
export function setGuideVoice(voice: string | null | undefined) {
  currentVoice = guideVoice(voice);
}

function supported() {
  return typeof window !== 'undefined';
}

export function isSpeaking() {
  return speaking;
}

/**
 * Frases agrupadas para la voz neuronal. La primera muy corta (empieza rápido) y las demás de ~260 caracteres:
 * con fragmentos de 600 la generación tardaba casi lo que dura el audio, se agotaba el tiempo y la voz "se acababa".
 */
export function chunkForVoice(text: string, first = 90, rest = 260): string[] {
  const parts = splitForSpeech(text, rest);
  const out: string[] = [];
  let cur = '';
  for (const p of parts) {
    const limit = out.length === 0 ? first : rest;
    if (cur && (cur + ' ' + p).length > limit) { out.push(cur); cur = p; } else cur = cur ? `${cur} ${p}` : p;
  }
  if (cur) out.push(cur);
  return out;
}

/** Divide en frases de ≤ max caracteres (también lo usa el respaldo del navegador, que corta locuciones largas). */
export function splitForSpeech(text: string, max = 220): string[] {
  const clean = text.replace(/[*_#>`[\]()]/g, '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…]+[.!?…]*["»”]?\s*/g) ?? [clean];
  const out: string[] = [];
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) continue;
    if (sentence.length <= max) { out.push(sentence); continue; }
    let rest = sentence;
    while (rest.length > max) {
      const cut = rest.lastIndexOf(',', max) > 40 ? rest.lastIndexOf(',', max) + 1 : rest.lastIndexOf(' ', max) > 40 ? rest.lastIndexOf(' ', max) : max;
      out.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

function fetchAudio(text: string, style: VoiceStyle, voice?: string): Promise<string | null> {
  const key = `${voice ?? ''}|${style}|${text}`;
  const cached = audioCache.get(key);
  if (cached) return cached;
  const cueId = cueIdFor(text, style);
  const p = (async () => {
    // Indicación fija (Inhala, Exhala…): audio compartido por todas las personas, en caché del CDN y del navegador.
    // Si no llega, "Inhala…" no puede esperar: esta y las siguientes van con la voz del navegador.
    if (cueId) {
      if (cuesOff) return null;
      try {
        const res = await fetch(cueUrl(voice ?? currentVoice, cueId));
        if (res.ok) { const u = URL.createObjectURL(await res.blob()); void analyzeVoice(u); return u; }
      } catch { /* respaldo: la voz del navegador */ }
      cuesOff = true;
      return null;
    }
    if (neuralOff) return null;
    // Un reintento: un fragmento que falla por tiempo casi siempre sale a la segunda.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, style, ...(voice ? { voice } : {}) }) });
        if (res.status === 204) {
          if (res.headers.get('x-soi-tts') !== 'error') { neuralOff = true; return null; } // sin acceso, sin clave o tope diario
          // El proveedor falla (cuota, saldo): dos fallos seguidos y la sesión deja de esperarlo.
          if (++neuralErrors >= 2) { neuralOff = true; return null; }
          continue;
        }
        if (res.ok) { neuralErrors = 0; const u = URL.createObjectURL(await res.blob()); void analyzeVoice(u); return u; }
      } catch { /* reintento */ }
    }
    return null;
  })();
  audioCache.set(key, p);
  void p.then((u) => { if (!u) audioCache.delete(key); });
  return p;
}

/** Volumen del audio cada 20 ms, en segundo plano (decodifica una copia; la reproducción no se toca). */
export async function analyzeVoice(url: string) {
  try {
    const Off = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    if (!Off) return;
    const buf = await (await fetch(url)).arrayBuffer();
    const audio = await new Promise<AudioBuffer>((ok, bad) => { const r = new Off(1, 2, 24000).decodeAudioData(buf, ok, bad); if (r && 'then' in r) r.then(ok, bad); });
    const ch = audio.getChannelData(0), win = Math.max(1, Math.round(audio.sampleRate * 0.02));
    const n = Math.ceil(ch.length / win), env = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; const a = i * win, b = Math.min(ch.length, a + win); for (let j = a; j < b; j++) s += ch[j]! * ch[j]!; env[i] = Math.sqrt(s / Math.max(1, b - a)); }
    const sorted = Array.from(env).sort((x, y) => x - y), ref = sorted[Math.floor(n * 0.95)] || 1;
    for (let i = 0; i < n; i++) env[i] = Math.min(1, Math.sqrt(env[i]! / ref)) * (env[i]! / ref > 0.06 ? 1 : 0);
    registerEnvelope(url, env);
  } catch { /* sin análisis: la boca usa su ritmo de sílabas */ }
}

/* ---------- Por dónde va la voz (para que Alma cambie de emoción justo en esa parte del texto) ---------- */
let prog: { text: string; total: number; starts: number[]; lens: number[]; idx: number; neural: boolean; part: number; boundary: number } | null = null;
/** Posición aproximada (en caracteres del texto que se pasó a speak) de lo que está sonando ahora. */
export function speechPosition(): { text: string; pos: number } | null {
  if (!prog) return null;
  const { idx, starts, lens, total, text } = prog;
  let inChunk = 0;
  if (prog.neural) { const p = getPlayer(); if (p && p.duration > 0 && Number.isFinite(p.duration)) inChunk = Math.min(1, p.currentTime / p.duration) * (lens[idx] ?? 0); }
  else inChunk = prog.part + prog.boundary;
  return { text, pos: Math.round(((starts[idx] ?? 0) + inChunk) / Math.max(1, total) * text.length) };
}

/** Prepara el audio de un texto (p. ej. el siguiente paso del Moment) para que empiece sin espera. */
export function prefetchSpeech(text: string, style: VoiceStyle = 'guide', count = 2) {
  if (!supported() || neuralOff) return;
  for (const c of chunkForVoice(text.slice(0, 6000)).slice(0, count)) void fetchAudio(c, style);
}

function playUrl(url: string, mine: number): Promise<void> {
  return new Promise((resolve) => {
    if (mine !== generation) return resolve();
    const p = getPlayer();
    if (!p) return resolve();
    const done = () => { p.onended = null; p.onerror = null; resolve(); };
    p.onended = done;
    p.onerror = done;
    p.src = url;
    p.play().catch(done);
  });
}

/**
 * Lee el texto como guía. Una llamada nueva o stopSpeaking() interrumpe la lectura en curso.
 * `pauseMs` deja silencio entre fragmentos (meditaciones).
 */
export async function speak(text: string, opts?: Opts & { voice?: string }) {
  if (!supported()) return;
  // Si se llama desde un toque (Escuchar, Probar voz), esta línea síncrona desbloquea el audio en iOS.
  if (!isUnlocked()) unlockAudio();
  stopCurrent();
  const mine = ++generation;
  const style = opts?.style ?? 'guide';
  const chunks = chunkForVoice(text.slice(0, 6000));
  if (!chunks.length) return;
  speaking = true;
  { const starts: number[] = []; let acc = 0; for (const c of chunks) { starts.push(acc); acc += c.length + 1; }
    prog = { text, total: acc, starts, lens: chunks.map((c) => c.length), idx: 0, neural: true, part: 0, boundary: 0 }; }
  try {
    // Se preparan 2 fragmentos por adelantado mientras suena el actual (la voz no se corta entre párrafos).
    const ahead = (i: number) => (i < chunks.length ? fetchAudio(chunks[i]!, style, opts?.voice) : null);
    let next = ahead(0)!; // el primero se pide primero
    ahead(1); ahead(2);
    for (let i = 0; i < chunks.length; i++) {
      const url = await next;
      if (mine !== generation) return;
      if (i + 1 < chunks.length) { next = ahead(i + 1)!; ahead(i + 3); }
      if (prog) { prog.idx = i; prog.neural = Boolean(url); prog.part = 0; prog.boundary = 0; }
      if (url) await playUrl(url, mine);
      else await browserSpeak(chunks[i]!, mine, opts?.rate ?? (style === 'calm' || style === 'breath' ? 0.85 : 1));
      if (opts?.pauseMs && mine === generation && i + 1 < chunks.length) await new Promise((r) => setTimeout(r, opts.pauseMs));
    }
  } finally {
    if (mine === generation) { speaking = false; prog = null; }
  }
}

/** Indicación breve de cortesía ("Diez segundos más"): no interrumpe una explicación en curso. */
export function cue(text: string, style: VoiceStyle = 'guide') {
  if (speaking) return;
  void speak(text, { style });
}

/** Indicación que SIEMPRE suena (Inhala / Exhala): corta lo que esté sonando y se reproduce de inmediato. */
export function cueNow(text: string, style: VoiceStyle = 'breath') {
  void speak(text, { style });
}

function stopCurrent() {
  const p = getPlayer();
  if (p && !p.paused) p.pause();
  if (supported() && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}

export function stopSpeaking() {
  generation++;
  speaking = false;
  prog = null;
  stopCurrent();
}

// ---------- Respaldo: voz del navegador ----------
function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    const list = window.speechSynthesis.getVoices();
    if (list.length) return resolve(list);
    const done = () => resolve(window.speechSynthesis.getVoices());
    window.speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1500);
  });
}

async function browserSpeak(text: string, mine: number, rate: number) {
  if (!('speechSynthesis' in window)) return;
  const all = await loadVoices();
  const voice = all.find((v) => /natural|neural|online/i.test(v.name) && v.lang.toLowerCase().startsWith('es'))
    ?? all.find((v) => v.lang === 'es-MX') ?? all.find((v) => v.lang.toLowerCase().startsWith('es')) ?? null;
  let offset = 0;
  for (const part of splitForSpeech(text)) {
    if (mine !== generation) return;
    if (prog) { prog.part = offset; prog.boundary = 0; }
    offset += part.length + 1;
    const u = new SpeechSynthesisUtterance(part);
    u.onboundary = (e) => { if (prog) prog.boundary = e.charIndex; };
    u.lang = voice?.lang ?? 'es-MX';
    if (voice) u.voice = voice;
    u.rate = rate;
    u.onstart = () => setVoiceActive(true);
    await new Promise<void>((resolve) => { u.onend = () => { setVoiceActive(false); resolve(); }; u.onerror = () => { setVoiceActive(false); resolve(); }; window.speechSynthesis.speak(u); });
  }
}
