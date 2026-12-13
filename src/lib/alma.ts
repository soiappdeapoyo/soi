import type { AlmaMood } from '@/config/alma';
import { detectCrisis } from '@/lib/ai/crisis';

export type AlmaInput = {
  /** Lo último que escribió la persona. */
  userText: string;
  /** Herramientas que usó SOI en su respuesta (createMoment, saveEvidence…). */
  tools?: string[];
  /** El saludo de SOI al abrir el chat. */
  opener?: boolean;
};

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const SAD = /\b(triste|tristeza|llor|deprim|duele|dolor|sola|solo|extran|perdi|vacio|desanim|me siento mal|no puedo mas|rompi|termin(e|amos) con)/;
const ANXIOUS = /\b(ansi|estres|nervios|miedo|panico|angusti|agobi|abrum|tension|me late|acelerad)/;
const WORRIED = /\b(preocup|problema|me da pena|no se que hacer|que hago|insegur)/;
const WIN = /\b(lo logre|lo hice|logre|consegui|termine|me fue (muy )?bien|lo consegui|gane|aprobe|me ascendieron|estoy feliz|celebr|por fin)/;
const THANKS = /\b(gracias|te agradezco|agradecid)/;
const PLAYFUL = /(jaja|jeje|jiji|😂|🤣|😜|😉|eres (muy )?(linda|bonita|tierna)|te quiero)/;
const UNSURE = /\b(no se|duda|decidir|confundid|no entiendo|que opinas|como saber)/;
const DRIVE = /\b(quiero (lograr|empezar|cambiar|ser|crear)|meta|objetivo|habito|disciplina|plan|empezar|motiv|proposito)/;
const HELLO = /^(hola|buen(os|as) (dias|tardes|noches)|hey|que tal)\b/;

/**
 * Qué cara pone Alma ante lo que contó la persona (reglas, sin IA ni tokens).
 * Sintonía (Daniel Stern): refleja el estado más suave y acompaña hacia lo que ayuda;
 * con ansiedad o crisis no se asusta: se muestra tranquila (corregulación).
 */
export function almaMood({ userText, tools = [], opener }: AlmaInput): AlmaMood {
  if (opener) return 'feliz';
  const t = norm(userText);
  if (detectCrisis(userText)) return 'tranquila';
  if (tools.includes('saveEvidence')) return 'emocionada';
  if (tools.some((n) => n === 'createMoment' || n === 'offerMoment' || n === 'createGuidedContent' || n === 'suggestPractice')) return 'motivada';
  if (SAD.test(t)) return 'triste';
  if (ANXIOUS.test(t)) return 'tranquila';
  if (WIN.test(t)) return 'emocionada';
  if (THANKS.test(t)) return 'agradecida';
  if (WORRIED.test(t)) return 'preocupada';
  if (PLAYFUL.test(t)) return 'coqueta';
  if (UNSURE.test(t)) return 'pensativa';
  if (DRIVE.test(t)) return 'motivada';
  if (HELLO.test(t.trim())) return 'feliz';
  return 'feliz';
}

/**
 * Mientras escribes, Alma ya siente lo que vas contando (sin IA ni tokens): solo si hay una señal clara.
 * Ante ansiedad se preocupa contigo; la respuesta de la IA decide después cómo se queda.
 */
export function almaEmpathy(text: string): AlmaMood | null {
  const t = norm(text);
  if (t.trim().length < 3) return null;
  if (detectCrisis(text)) return 'tranquila';
  if (SAD.test(t)) return 'triste';
  if (ANXIOUS.test(t)) return 'preocupada';
  if (WIN.test(t)) return 'emocionada';
  if (THANKS.test(t)) return 'agradecida';
  if (WORRIED.test(t)) return 'preocupada';
  if (PLAYFUL.test(t)) return 'coqueta';
  if (UNSURE.test(t)) return 'pensativa';
  if (DRIVE.test(t)) return 'motivada';
  return null;
}

/* ---------- Alma flotante ---------- */

export type AlmaEvent = 'hop' | 'celebrate' | 'giggle' | 'glance-left' | 'glance-right' | 'lean-up' | 'lean-down' | 'mood' | 'type' | 'sent' | 'closer' | 'breathe' | 'wave'
  // gestos espontáneos (los hace sola, sin que pase nada)
  | 'stretch' | 'look-around' | 'ear-flick' | 'swing' | 'tilt' | 'spin';

/** Gesto con el que Alma entra a cada emoción (su movimiento continuo vive en `frame`, src/lib/alma-rig.ts). */
export const MOOD_ENTRY: Record<AlmaMood, AlmaEvent> = {
  feliz: 'hop', tranquila: 'mood', coqueta: 'giggle', emocionada: 'celebrate', pensativa: 'mood',
  triste: 'mood', motivada: 'hop', agradecida: 'mood', preocupada: 'mood',
};

/** Lo que dice al tocarla, según cómo se siente. */
export const ALMA_LINES: Record<AlmaMood, string> = {
  feliz: '¡Aquí estoy! ¿Hablamos?',
  tranquila: 'Respira. Aquí estoy contigo.',
  coqueta: '¡Jiji! Me encontraste.',
  emocionada: '¡Qué orgullo me das!',
  pensativa: 'Sigo pensando en lo que me contaste.',
  triste: 'Sigo aquí contigo.',
  motivada: '¿Vamos por tu siguiente paso?',
  agradecida: 'Gracias por estar aquí.',
  preocupada: '¿Cómo sigues?',
};

/** Pantallas donde Alma no flota: el reproductor de un Moment (ahí manda la práctica) y los flujos de entrada. */
export function almaHiddenOn(path: string): boolean {
  if (/^\/m\/[^/]+\/play/.test(path)) return true;
  return ['/onboarding', '/consentimiento'].some((p) => path === p || path.startsWith(`${p}/`));
}

export type AlmaPos = { side: 'left' | 'right'; y: number };

/** Al soltarla: se pega al borde más cercano, sin salirse de la pantalla ni tapar la barra. */
export function snapAlma(centerX: number, centerY: number, size: number, vw: number, vh: number, minY = 88): AlmaPos {
  const side = centerX < vw / 2 ? 'left' : 'right';
  const y = Math.round(vh - centerY - size / 2);
  return { side, y: Math.max(minY, Math.min(y, vh - size - 72)) };
}

export type AlmaScaleInput = {
  speaking: boolean; thinking: boolean; listening: boolean;
  celebrating: boolean; scrolling: boolean; idle: boolean; notice: boolean;
};

/**
 * Tamaño dinámico (multiplica el tamaño base): crece cuando habla o celebra, un poco cuando piensa,
 * te escucha o tiene algo que decirte; se encoge mientras haces scroll o si llevas rato sin tocar nada
 * (para no estorbar). Lo más importante manda.
 */
export function almaScale(s: AlmaScaleInput): number {
  if (s.celebrating) return 1.35;
  if (s.speaking) return 1.22;
  if (s.scrolling) return 0.84;
  if (s.thinking || s.notice) return 1.1;
  if (s.listening) return 1.08;
  if (s.idle) return 0.82;
  return 1;
}
