import type { AlmaMood } from '@/config/alma';
import type { AlmaEvent } from '@/lib/alma';

/**
 * El movimiento de Alma, cuadro por cuadro (puro: sin DOM, testeable).
 * Cada emoción es una POSE (cómo pone cejas, ojos, boca, brazos, cabeza, orejas y cola) más un MOVIMIENTO
 * propio en el tiempo (respira, flota, mueve los pies colgando, la cola, las orejas). Encima se suman lo que
 * está pasando ahora (habla, te escucha, piensa) y los gestos (saltar, celebrar, reír, saludar…).
 * El componente suaviza de un cuadro al siguiente (resortes), así que nada salta.
 */
export type Pose = {
  y: number; rot: number; sx: number; sy: number;
  headRot: number; headX: number; headY: number;
  armL: number; armR: number; footL: number; footR: number; tail: number; earL: number; earR: number;
  /** Mirada: -1 … 1. */
  gazeX: number; gazeY: number;
  /** Ojos abiertos 0 … 1; arch = 1 → cerrados sonriendo (^^); low = el párpado de abajo sube (sonrisa). */
  openL: number; openR: number; arch: number; low: number;
  /** Cejas: cuánto suben (px) y cuánto sube el extremo de adentro (+ triste / preocupada, − decidida). */
  browL: number; browR: number; browIn: number;
  mouthOpen: number; mouthSmile: number; mouthW: number;
  blush: number; heart: number; sparkle: number;
};

export const NEUTRAL: Pose = {
  y: 0, rot: 0, sx: 1, sy: 1, headRot: 0, headX: 0, headY: 0,
  armL: 0, armR: 0, footL: 0, footR: 0, tail: 0, earL: 0, earR: 0,
  gazeX: 0, gazeY: 0, openL: 1, openR: 1, arch: 0, low: 0,
  browL: 0, browR: 0, browIn: 0, mouthOpen: 0.3, mouthSmile: 0.6, mouthW: 1,
  blush: 0, heart: 0.25, sparkle: 0,
};

type Motion = { bob: number; bobHz: number; sway: number; tempo: number };
type MoodDef = { pose: Partial<Pose>; motion: Motion };

/** Rotación positiva: el puño (brazo izquierdo) sube; la mano derecha va hacia el cuerpo; la cabeza se ladea a la derecha. */
export const MOOD_POSES: Record<AlmaMood, MoodDef> = {
  feliz: { pose: { mouthOpen: 0.35, mouthSmile: 0.85, low: 0.18, browL: 1, browR: 1, armL: 8, armR: 4, blush: 0.15 }, motion: { bob: 4, bobHz: 0.55, sway: 3, tempo: 1 } },
  tranquila: { pose: { openL: 0.55, openR: 0.55, mouthOpen: 0, mouthSmile: 0.5, armL: -6, armR: 3, headRot: 4, heart: 0.45 }, motion: { bob: 2, bobHz: 0.22, sway: 2, tempo: 0.55 } },
  coqueta: { pose: { mouthOpen: 0.22, mouthSmile: 0.95, headRot: 8, blush: 0.55, armL: 16, low: 0.22, browL: 2 }, motion: { bob: 3, bobHz: 0.7, sway: 5, tempo: 1.1 } },
  emocionada: { pose: { mouthOpen: 0.9, mouthSmile: 1, armL: 26, armR: 18, low: 0.3, browL: 4, browR: 4, earL: 6, earR: -6, blush: 0.4, heart: 1, sparkle: 1 }, motion: { bob: 10, bobHz: 1.9, sway: 4, tempo: 1.8 } },
  pensativa: { pose: { gazeX: -0.6, gazeY: -0.8, browL: 5, browR: -1, mouthOpen: 0, mouthSmile: 0.08, mouthW: 0.6, headRot: -7, armR: 18, armL: -8 }, motion: { bob: 2, bobHz: 0.25, sway: 1.5, tempo: 0.6 } },
  triste: { pose: { browIn: 6, openL: 0.68, openR: 0.68, gazeY: 0.6, mouthOpen: 0.04, mouthSmile: -0.8, mouthW: 0.8, headRot: -6, headY: 4, armL: -14, armR: 6, earL: -10, earR: 10, tail: -6, heart: 0.15 }, motion: { bob: 1.5, bobHz: 0.18, sway: 1, tempo: 0.45 } },
  motivada: { pose: { browIn: -4, mouthOpen: 0.2, mouthSmile: 0.75, armL: 22, armR: 8, headY: -2, earL: 4, earR: -4, heart: 0.7 }, motion: { bob: 6, bobHz: 1.4, sway: 2, tempo: 1.5 } },
  agradecida: { pose: { openL: 0, openR: 0, arch: 1, mouthOpen: 0.1, mouthSmile: 0.75, armL: 6, armR: 12, blush: 0.3, heart: 0.85 }, motion: { bob: 2.5, bobHz: 0.45, sway: 2, tempo: 0.8 } },
  preocupada: { pose: { browIn: 5, gazeX: 0.4, mouthOpen: 0.25, mouthSmile: -0.3, mouthW: 0.5, armL: -2, armR: 16, earL: -6, earR: 6, sx: 0.98, sy: 0.98 }, motion: { bob: 1.5, bobHz: 0.3, sway: 1, tempo: 0.9 } },
};

/** Duración de cada gesto (ms). */
export const GESTURE_MS: Record<AlmaEvent, number> = {
  hop: 620, celebrate: 1300, giggle: 750, 'glance-left': 900, 'glance-right': 900, 'lean-up': 650, 'lean-down': 650,
  mood: 420, type: 280, sent: 520, closer: 1400, breathe: 4200, wave: 1700,
  stretch: 1700, 'look-around': 1900, 'ear-flick': 520, swing: 1700, tilt: 1500, spin: 950,
};

/** Gestos que hace sola, por emoción (los más tranquilos para las emociones bajas). Sin 'spin': gira sobre los pies y sale de su caja. */
const FIDGETS: Record<AlmaMood, AlmaEvent[]> = {
  feliz: ['look-around', 'swing', 'tilt', 'ear-flick', 'wave', 'stretch', 'hop'],
  tranquila: ['stretch', 'ear-flick', 'tilt', 'breathe', 'look-around'],
  coqueta: ['tilt', 'giggle', 'swing', 'ear-flick', 'wave'],
  emocionada: ['hop', 'celebrate', 'swing', 'wave'],
  pensativa: ['look-around', 'tilt', 'ear-flick', 'stretch'],
  triste: ['ear-flick', 'tilt', 'breathe'],
  motivada: ['hop', 'swing', 'stretch', 'look-around'],
  agradecida: ['tilt', 'swing', 'ear-flick', 'wave'],
  preocupada: ['look-around', 'ear-flick', 'tilt'],
};

/** Un gesto espontáneo para esta emoción (nunca el mismo dos veces seguidas). */
export function pickFidget(mood: AlmaMood, last: AlmaEvent | null = null, rnd = Math.random): AlmaEvent {
  const all = FIDGETS[mood];
  const options = all.length > 1 ? all.filter((g) => g !== last) : all;
  return options[Math.floor(rnd() * options.length) % options.length]!;
}

const S = Math.sin, PI = Math.PI;
const env = (p: number) => S(PI * Math.min(1, Math.max(0, p))); // sube y baja
const hold = (p: number, a = 0.15) => Math.min(1, p / a, (1 - p) / a); // entra, se queda, sale

/** Lo que un gesto suma (o fija) en el instante p (0 … 1). */
export function gesture(kind: AlmaEvent, p: number, o: Pose): void {
  const e = env(p);
  switch (kind) {
    case 'hop':
      o.y -= 34 * e; o.footL += 14 * e; o.footR -= 12 * e; o.armL += 14 * e; o.armR += 8 * e;
      if (p < 0.15) { o.sy *= 1 - 0.07 * (p / 0.15); o.sx *= 1 + 0.05 * (p / 0.15); }
      break;
    case 'celebrate': {
      const h = Math.abs(S(2 * PI * p)) * hold(p, 0.1);
      o.y -= 40 * h; o.armL += 32 * hold(p); o.armR += 22 * hold(p); o.rot += 5 * S(4 * PI * p) * hold(p);
      o.footL += 16 * h; o.footR -= 14 * h; o.mouthOpen = Math.max(o.mouthOpen, 0.95 * hold(p)); o.mouthSmile = 1;
      if (p > 0.12 && p < 0.88) { o.openL = 0; o.openR = 0; o.arch = 1; }
      o.sparkle = Math.max(o.sparkle, hold(p)); o.heart = Math.max(o.heart, hold(p)); o.blush = Math.max(o.blush, 0.4 * hold(p));
      break;
    }
    case 'giggle':
      if (p > 0.08 && p < 0.92) { o.openL = 0; o.openR = 0; o.arch = 1; }
      o.mouthOpen = Math.max(o.mouthOpen, 0.6 * hold(p)); o.mouthSmile = 1;
      o.rot += 3.5 * S(6 * PI * p) * e; o.headRot += 5 * S(6 * PI * p) * e; o.blush = Math.max(o.blush, 0.35 * e);
      break;
    case 'glance-left': case 'glance-right': {
      const d = kind === 'glance-left' ? -1 : 1;
      o.gazeX = d * hold(p, 0.2) + o.gazeX * (1 - hold(p, 0.2)); o.headRot += 5 * d * e; o.browL += 1.5 * e; o.browR += 1.5 * e;
      break;
    }
    case 'lean-up': o.gazeY = -hold(p, 0.25); o.headY -= 3 * e; o.rot -= 2 * e; break;
    case 'lean-down': o.gazeY = hold(p, 0.25); o.headY += 3 * e; o.rot += 2 * e; break;
    case 'mood': o.sy *= 1 + 0.06 * S(2 * PI * p) * (1 - p); o.sx *= 1 - 0.04 * S(2 * PI * p) * (1 - p); break;
    case 'type': o.headY += 3 * e; o.headRot += 2 * e; o.earL += 4 * e; o.earR -= 4 * e; break;
    case 'sent': o.y -= 14 * e; o.armL += 20 * e; o.mouthSmile = Math.max(o.mouthSmile, 0.8); break;
    case 'closer': o.sx *= 1 + 0.12 * hold(p, 0.25); o.sy *= 1 + 0.12 * hold(p, 0.25); o.headY -= 3 * hold(p, 0.25); o.browIn += 2 * hold(p, 0.25); break;
    case 'breathe': {
      const b = S(PI * p);
      o.sx *= 1 + 0.05 * b; o.sy *= 1 + 0.06 * b; o.armL += 10 * b; o.armR -= 4 * b;
      o.openL = Math.min(o.openL, 1 - 0.6 * hold(p, 0.2)); o.openR = Math.min(o.openR, 1 - 0.6 * hold(p, 0.2)); o.mouthOpen *= 1 - hold(p, 0.2);
      break;
    }
    case 'wave': o.armL += (24 + 14 * S(6 * PI * p)) * hold(p, 0.18); o.headRot += 5 * hold(p, 0.2); o.mouthOpen = Math.max(o.mouthOpen, 0.45 * hold(p)); break;
    case 'stretch': {
      // se estira: brazos arriba, se alarga, ojos cerrados y un bostezo
      const h = hold(p, 0.25);
      o.armL += 34 * h; o.armR += 16 * h; o.sy *= 1 + 0.06 * h; o.sx *= 1 - 0.03 * h; o.headY -= 4 * h; o.headRot -= 4 * h;
      if (p > 0.2 && p < 0.85) { o.openL = 0; o.openR = 0; o.arch = 0; o.mouthOpen = Math.max(o.mouthOpen, 0.75 * env((p - 0.2) / 0.65)); o.mouthSmile = 0.15; o.mouthW = 0.7; }
      o.earL += 6 * h; o.earR -= 6 * h;
      break;
    }
    case 'look-around': {
      // mira a un lado y al otro, con la cabeza
      const h = hold(p, 0.15), w = S(2 * PI * p);
      o.gazeX = w * h; o.headRot += 10 * w * h; o.headX += 3 * w * h; o.browL += 1.5 * h; o.browR += 1.5 * h; o.earL += 4 * h; o.earR -= 4 * h;
      break;
    }
    case 'ear-flick': o.earL += 22 * S(6 * PI * p) * e; o.earR -= 16 * S(6 * PI * p + 1) * e; o.headRot += 2 * e; break;
    case 'swing': {
      // columpia los pies y la cola, contenta
      const h = hold(p, 0.15), w = S(4 * PI * p);
      o.footL += 24 * w * h; o.footR -= 24 * w * h; o.tail += 14 * w * h; o.rot += 3 * w * h; o.armL += 6 * h; o.mouthSmile = Math.max(o.mouthSmile, 0.85);
      break;
    }
    case 'tilt': {
      // ladea la cabeza, curiosa
      const h = hold(p, 0.2);
      o.headRot += 13 * h; o.rot += 3 * h; o.browL += 3 * h; o.browR -= 1 * h; o.gazeX = 0.4 * h + o.gazeX * (1 - h); o.mouthW *= 1 - 0.3 * h; o.earL += 6 * h; o.earR += 4 * h;
      break;
    }
    case 'spin': {
      // una vuelta completa en el aire
      const q = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      o.rot += 360 * q; o.y -= 26 * e; o.armL += 18 * e; o.armR += 12 * e; o.footL += 12 * e; o.footR -= 12 * e;
      if (p > 0.15 && p < 0.85) { o.openL = 0; o.openR = 0; o.arch = 1; }
      o.mouthOpen = Math.max(o.mouthOpen, 0.6 * e); o.mouthSmile = 1; o.sparkle = Math.max(o.sparkle, e);
      break;
    }
  }
}

/** Habla: sílabas (~5 por segundo) con pausas entre frases; nunca un metrónomo. */
export function syllable(t: number): number {
  const phrase = S(t * 1.9) + S(t * 0.83 + 1.3) > -0.9 ? 1 : 0.1;
  return Math.max(0, S(t * 2 * PI * 4.6) * 0.7 + S(t * 2 * PI * 7.3 + 0.6) * 0.3) * phrase;
}

export type FrameInput = {
  t: number; mood: AlmaMood;
  /** Su voz suena (Escuchar, nota de voz). */
  speaking?: boolean;
  /** Volumen real de su voz ahora (0 … 1); null = se usa el ritmo de sílabas. */
  level?: number | null;
  /** Escribe la respuesta (texto en camino). */
  talking?: boolean;
  listening?: boolean; thinking?: boolean;
  /** Hacia dónde está lo que escribes (+1 a su derecha). */
  listenSide?: number;
  gestureKind?: AlmaEvent | null; gestureP?: number;
  /** Mirada a algo concreto (el puntero), -1 … 1; null = mira por su cuenta. */
  look?: { x: number; y: number } | null;
  /** Parpadeo 0 … 1 (1 = cerrado). */
  blink?: number;
  still?: boolean;
};

/** La pose objetivo de este instante. */
export function frame(f: FrameInput): Pose {
  const def = MOOD_POSES[f.mood];
  const o: Pose = { ...NEUTRAL, ...def.pose };
  const m = def.motion, t = f.t;
  if (!f.still) {
    const k = m.tempo;
    // respira y flota
    const br = S(2 * PI * t * 0.28 * Math.max(0.6, k));
    o.sy *= 1 + 0.013 * br; o.sx *= 1 - 0.006 * br;
    o.y += m.bob * S(2 * PI * t * m.bobHz);
    o.headRot += m.sway * S(2 * PI * t * 0.23 + 0.7) + 0.8 * S(t * 1.7);
    o.headY += 0.8 * S(2 * PI * t * 0.28 + 0.4);
    // pies colgando, cola, brazos y orejas con vida propia
    // (amplios: Alma se ve pequeña en la app y un movimiento sutil no se notaría)
    o.footL += 10 * S(2 * PI * t * 0.5 * k); o.footR += 10 * S(2 * PI * t * 0.5 * k + 1.7);
    o.tail += 11 * S(2 * PI * t * 0.38 * k) + 3 * S(t * 2.9);
    o.armL += 6 * S(2 * PI * t * 0.3 + 2); o.armR += 4 * S(2 * PI * t * 0.27 + 1);
    o.headRot += 2 * S(2 * PI * t * 0.13 + 2.1);
    const twitch = Math.max(0, S(t * 0.9) * S(t * 2.3) - 0.75) * 40;
    o.earL += twitch * S(t * 30); o.earR -= 1.5 * S(2 * PI * t * 0.2) + Math.max(0, S(t * 0.7 + 2) * S(t * 1.9) - 0.78) * 36 * S(t * 28);
    o.sparkle = Math.max(o.sparkle, 0.35 + 0.25 * S(t * 2.2));
    o.heart += 0.12 * S(2 * PI * t * 0.28);
    // emociones con un gesto propio que se repite
    if (f.mood === 'motivada') o.armL += 12 * Math.max(0, S(2 * PI * t * 1.4));
    if (f.mood === 'emocionada') { o.armL += 9 * S(2 * PI * t * 1.9); o.armR += 6 * S(2 * PI * t * 1.9 + 1); }
    if (f.mood === 'agradecida') { const n = Math.max(0, S(2 * PI * t * 0.45)); o.headY += 4 * n; o.headRot += 3 * n; }
    if (f.mood === 'preocupada') { o.rot += 0.6 * S(t * 23); o.headX += 0.5 * S(t * 19); }
    if (f.mood === 'coqueta' && (t % 3.4) > 2.9) { o.openR = 0; o.arch = 1; } // guiña
    if (f.mood === 'feliz' && (t % 7) > 6.2) { o.openL = 0; o.openR = 0; o.arch = 1; } // sonríe con los ojos
  }

  // lo que está pasando ahora
  if (f.thinking) {
    o.gazeX = -0.55 + 0.15 * S(t * 0.8); o.gazeY = -0.8; o.browL += 4; o.browR -= 1;
    o.mouthOpen = 0; o.mouthW = 0.6; o.mouthSmile = 0.1; o.headRot += -6 + 2 * S(t * 0.9); o.armR += 14;
  } else if (f.listening) {
    const side = f.listenSide ?? 1;
    o.headRot += 7 * side; o.gazeX = 0.55 * side; o.gazeY = 0.25; o.browL += 2; o.browR += 2;
    o.earL += 5; o.earR -= 5; o.mouthOpen = Math.min(o.mouthOpen, 0.08); o.mouthSmile = Math.max(o.mouthSmile, 0.45);
  }
  if (f.speaking || f.talking) {
    const a = f.speaking && f.level != null ? f.level : syllable(t) * (f.speaking ? 1 : 0.55);
    o.mouthOpen = 0.06 + a * 0.72; o.mouthW = Math.max(0.7, o.mouthW) * (0.86 + a * 0.2);
    o.headY -= a * 1.6; o.headRot += 1.4 * S(t * 2.1);
    o.browL += a * 1.4 * (S(t * 0.7) > 0 ? 1 : 0.3); o.browR += a * 1.2 * (S(t * 0.7) > 0 ? 1 : 0.3);
    o.heart = Math.max(o.heart, 0.4 + a * 0.5);
    if (o.arch && f.speaking) { o.arch = 0; o.openL = Math.max(o.openL, 0.75); o.openR = Math.max(o.openR, 0.75); }
  }

  if (f.gestureKind && f.gestureP !== undefined && f.gestureP < 1) gesture(f.gestureKind, f.gestureP, o);

  // mirada: a lo que señalas, o por su cuenta (pequeños saltos de la vista)
  if (f.look && !f.thinking) { o.gazeX = o.gazeX * 0.3 + f.look.x * 0.7; o.gazeY = o.gazeY * 0.3 + f.look.y * 0.7; o.headRot += f.look.x * 3; }
  else if (!f.still && !f.thinking && !f.listening) {
    const step = Math.floor(t / 1.7);
    o.gazeX += 0.25 * S(step * 12.9898) ; o.gazeY += 0.15 * S(step * 78.233);
  }
  o.gazeX = Math.max(-1, Math.min(1, o.gazeX)); o.gazeY = Math.max(-1, Math.min(1, o.gazeY));

  // parpadeo
  const b = f.blink ?? 0;
  if (b > 0 && o.arch < 0.5) { o.openL *= 1 - b; o.openR *= 1 - b; }
  return o;
}

/** Próximo parpadeo: cada 2.5–5.5 s, a veces doble. */
export function nextBlink(now: number, rnd = Math.random): { at: number; double: boolean } {
  return { at: now + 2500 + rnd() * 3000, double: rnd() < 0.2 };
}

/** Cuánto está cerrado el ojo en un parpadeo de 150 ms (0 … 1). */
export function blinkAmount(sinceMs: number, double: boolean): number {
  const one = (ms: number) => (ms < 0 || ms > 150 ? 0 : ms < 60 ? ms / 60 : 1 - (ms - 60) / 90);
  return Math.max(one(sinceMs), double ? one(sinceMs - 230) : 0);
}

/* ---------- Geometría de la cara ---------- */
const f1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Párpado de arriba: `lid` recorta la piel (de arriba hasta su borde), `lash` es la línea del párpado y
 * `flick` las pestañas de la orilla, que bajan con él (las del render quedan tapadas por la piel).
 * `outer`: −1 si las pestañas salen hacia la izquierda, 1 hacia la derecha.
 */
export function lidPaths(rim: readonly [number, number, number, number], open: number, arch: number, outer: number = -1) {
  const [cx, cy, rx, ry] = rim;
  const c = 1 - Math.max(0, Math.min(1, open));
  const top = cy - ry - 30, L = cx - rx - 30, R = cx + rx + 30;
  if (c < 0.02) return { lid: '', lash: '', flick: '' };
  const flicks = (x: number, y: number, k: number) => {
    // dos o tres pestañas cortas en la esquina de afuera, que crecen al cerrar
    const o = outer, s = 4 + 5 * k;
    // dos pestañas que salen hacia afuera y un poco hacia abajo, con una curva suave
    return `M${f1(x)} ${f1(y)} q${f1(o * s * 0.6)} ${f1(s * 0.05)} ${f1(o * s)} ${f1(s * 0.45)} M${f1(x - o * 5)} ${f1(y + 2)} q${f1(o * s * 0.4)} ${f1(s * 0.3)} ${f1(o * s * 0.6)} ${f1(s * 0.8)}`;
  };
  if (arch >= 0.5 && c > 0.6) {
    // cerrado sonriendo: la piel tapa todo el ojo y la línea es una curva ^
    const ay = cy + ry * 0.2, ex = cx + outer * rx * 0.86;
    return {
      lid: `M${L} ${top} H${R} V${cy + ry + 30} H${L} Z`,
      lash: `M${f1(cx - rx * 0.86)} ${f1(ay)} Q${cx} ${f1(cy - ry * 0.75)} ${f1(cx + rx * 0.86)} ${f1(ay)}`,
      flick: flicks(ex, ay, 1),
    };
  }
  const ye = cy - ry - 2 + c * (ry * 1.28 + 2);
  const bulge = ry * 0.42 * (1 - c * 0.35);
  const ctrl = ye + 2 * bulge;
  // puntos del borde (curva cuadrática) en las esquinas del ojo
  const at = (u: number) => { const x0 = cx - rx - 4, x2 = cx + rx + 4; const t = u; return [x0 * (1 - t) ** 2 + 2 * cx * t * (1 - t) + x2 * t * t, ye * (1 - t) ** 2 + 2 * ctrl * t * (1 - t) + ye * t * t] as const; };
  const [fx, fy] = at(outer < 0 ? 0.1 : 0.9);
  return {
    lid: `M${L} ${top} H${R} V${f1(ye)} H${f1(cx + rx + 4)} Q${cx} ${f1(ctrl)} ${f1(cx - rx - 4)} ${f1(ye)} H${L} Z`,
    lash: c > 0.12 ? `M${f1(cx - rx - 4)} ${f1(ye)} Q${cx} ${f1(ctrl)} ${f1(cx + rx + 4)} ${f1(ye)}` : '',
    flick: c > 0.45 ? flicks(fx, fy, (c - 0.45) / 0.55) : '',
  };
}

/** Párpado de abajo (sube al sonreír). */
export function lowLidPath(rim: readonly [number, number, number, number], low: number) {
  if (low < 0.02) return '';
  const [cx, cy, rx, ry] = rim;
  const bottom = cy + ry + 30, L = cx - rx - 30, R = cx + rx + 30;
  const yl = cy + ry + 3 - low * ry * 0.9;
  return `M${L} ${bottom} H${R} V${f1(yl)} Q${cx} ${f1(yl - ry * 0.5)} ${L} ${f1(yl)} Z`;
}

/** Ceja: curva gruesa del extremo de afuera al de adentro. */
type Pt = readonly [number, number];
export function browPath(b: { outer: Pt; inner: Pt; ctrl: Pt }, raise: number, inner: number) {
  const [ox, oy] = b.outer, [ix, iy] = b.inner, [qx, qy] = b.ctrl;
  return `M${ox} ${f1(oy - raise)} Q${qx} ${f1(qy - raise - inner * 0.4)} ${ix} ${f1(iy - raise - inner)}`;
}

/** Boca en coordenadas locales (centro 0,0): abierta (forma cerrada) o una línea si está cerrada. */
export function mouthShape(open: number, smile: number, wScale: number, baseW: number) {
  const w = baseW * Math.max(0.35, wScale);
  const cy0 = -smile * 4;
  if (open < 0.06) return { line: `M${f1(-w)} ${f1(cy0)} Q0 ${f1(smile * 7)} ${f1(w)} ${f1(cy0)}`, fill: '', depth: 0, w, cy0 };
  const uy = cy0 + smile * 3 - open * 2;
  const depth = 2 + Math.max(0, smile) * 4 + open * 26;
  const ly = cy0 + 2 * depth;
  return { line: '', fill: `M${f1(-w)} ${f1(cy0)} Q0 ${f1(uy)} ${f1(w)} ${f1(cy0)} Q0 ${f1(ly)} ${f1(-w)} ${f1(cy0)} Z`, depth, w, cy0 };
}
