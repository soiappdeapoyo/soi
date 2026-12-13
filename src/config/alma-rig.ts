/**
 * Alma articulada: las capas que salen de su render (`scripts/alma-rig.cjs` → `public/alma/rig/*.webp`),
 * en coordenadas del render original (432 × 640), y el pivote de cada parte.
 * Para regenerarlas: `node scripts/alma-rig.cjs` y copiar aquí las cajas que imprime.
 */
export const RIG_W = 432;
export const RIG_H = 640;

export type RigLayer = 'tail' | 'body' | 'footL' | 'footR' | 'armR' | 'head' | 'eyeL' | 'eyeR' | 'lidL' | 'lidR' | 'earL' | 'earR' | 'armL' | 'sparkle';

/** [x, y, ancho, alto] de cada capa. */
export const RIG_BOXES: Record<RigLayer, [number, number, number, number]> = {
  tail: [0, 328, 203, 255], footL: [138, 514, 126, 97], footR: [231, 554, 120, 86], armR: [366, 343, 66, 157],
  earL: [19, 90, 129, 136], earR: [246, 0, 149, 114], armL: [109, 348, 165, 120], sparkle: [26, 45, 56, 73],
  body: [57, 297, 356, 343], head: [48, 0, 384, 369], eyeL: [175, 229, 86, 80], eyeR: [308, 179, 84, 78],
  // párpados: la piel de alrededor del ojo, rellenada del render (borde difuminado)
  lidL: [159, 223, 105, 90], lidR: [302, 169, 103, 91],
};

/** Dónde gira cada parte (hombro, cuello, tobillo, base de la cola y de cada oreja). */
export const RIG_PIVOTS = {
  root: [216, 630], head: [262, 352], armL: [252, 398], armR: [392, 362],
  footL: [205, 535], footR: [290, 575], tail: [158, 535], earL: [118, 178], earR: [318, 100], sparkle: [45, 80],
} as const;

/** Los ojos: la abertura (por donde se mueve la mirada), el contorno (lo que tapa el párpado) y hacia dónde salen las pestañas. */
export const RIG_EYES = {
  L: { open: [218, 269, 32, 29], rim: [216, 268, 39, 36], outer: -1 },
  R: { open: [350, 218, 31, 28], rim: [349, 216, 38, 35], outer: 1 },
} as const;

/** Cejas: extremo de afuera, de adentro y el punto de control del arco. */
export const RIG_BROWS = {
  L: { outer: [176, 215], inner: [214, 188], ctrl: [188, 191] },
  R: { inner: [304, 156], outer: [344, 151], ctrl: [323, 140] },
} as const;

/** La boca (centro, giro por la vista de tres cuartos y medio ancho) y las mejillas. */
export const RIG_MOUTH = { cx: 297, cy: 280, rot: -22, w: 18 } as const;
export const RIG_CHEEKS = [[214, 312, 24, 12], [378, 252, 16, 10]] as const;
export const RIG_HEART = [334, 388] as const;
