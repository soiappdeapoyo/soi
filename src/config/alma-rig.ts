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
  tail: [0, 325, 203, 258], footL: [138, 514, 126, 97], footR: [228, 554, 123, 86], armR: [363, 339, 69, 161],
  earL: [19, 81, 129, 145], earR: [246, 0, 149, 114], armL: [109, 348, 165, 120], sparkle: [26, 45, 52, 50],
  body: [2, 297, 429, 343], head: [26, 0, 406, 372], eyeL: [175, 229, 86, 80], eyeR: [308, 179, 84, 78],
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

/**
 * Alma deformable (malla): las zonas de cada hueso en el render, las mismas que separa `scripts/alma-rig.cjs`.
 * Cada punto de la malla sigue a la zona donde está, con una transición suave en la orilla (`soft`, px):
 * la imagen se dobla en lugar de cortarse, así que nunca hay pedazos ni costuras.
 */
export const MESH_ZONES: { bone: 'earL' | 'earR' | 'head' | 'armR' | 'footL' | 'footR' | 'tail'; soft: number; poly: readonly (readonly [number, number])[] }[] = [
  { bone: 'earL', soft: 10, poly: [[12, 214], [12, 150], [26, 106], [58, 86], [106, 82], [140, 92], [146, 130], [130, 170], [100, 196], [62, 222], [28, 228]] },
  { bone: 'earR', soft: 10, poly: [[248, 106], [250, 60], [274, 20], [310, 2], [362, 0], [386, 22], [400, 68], [402, 110], [352, 110], [300, 112]] },
  { bone: 'head', soft: 14, poly: [[-60, -60], [500, -60], [500, 318], [432, 318], [410, 328], [385, 342], [358, 353], [330, 360], [300, 365], [262, 367], [228, 366], [190, 364], [160, 361], [140, 362], [112, 363], [98, 348], [60, 324], [-60, 320]] },
  { bone: 'armR', soft: 12, poly: [[368, 344], [392, 332], [418, 340], [500, 352], [500, 478], [424, 500], [404, 508], [382, 502], [376, 480], [380, 440], [372, 400]] },
  { bone: 'footL', soft: 12, poly: [[140, 548], [150, 520], [200, 516], [256, 540], [262, 580], [240, 606], [196, 612], [160, 600], [142, 578]] },
  { bone: 'footR', soft: 12, poly: [[232, 588], [252, 566], [300, 556], [346, 562], [352, 600], [330, 632], [290, 680], [250, 680], [234, 620]] },
  { bone: 'tail', soft: 16, poly: [[-60, 330], [96, 326], [99, 348], [93, 380], [86, 420], [96, 470], [130, 505], [178, 520], [182, 580], [120, 572], [60, 530], [30, 470], [10, 420], [-60, 400]] },
];
/** El brazo izquierdo va en su propia malla encima (con su capa `armL`): se dobla desde el hombro. */
export const MESH_ARM = { from: 30, to: 82 } as const;
