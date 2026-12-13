import { MESH_ARM, MESH_ZONES, RIG_BOXES, RIG_PIVOTS, RIG_H, RIG_W } from '@/config/alma-rig';
import type { Pose } from '@/lib/alma-rig';

/**
 * Alma deformable (puro: sin DOM, testeable). En lugar de cortar su render en piezas que giran (y dejan
 * costuras), una malla de triángulos cubre la imagen completa y cada vértice sigue a uno o varios huesos
 * con pesos suaves: la imagen se dobla, nunca se separa. Es la técnica de Live2D.
 * Los huesos usan exactamente las mismas transformaciones que el SVG, así que ojos, boca y cejas
 * (dibujados encima) quedan pegados a la cara.
 */
export const BONES = ['root', 'head', 'earL', 'earR', 'armR', 'footL', 'footR', 'tail', 'armL'] as const;
export type Bone = (typeof BONES)[number];
const BI = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<Bone, number>;

/** Transformación afín como la de SVG `matrix(a b c d e f)`: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Affine = [number, number, number, number, number, number];
export const IDENTITY: Affine = [1, 0, 0, 1, 0, 0];

export function mul(m: Affine, n: Affine): Affine {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
const tr = (x: number, y: number): Affine => [1, 0, 0, 1, x, y];
/** `rotate(deg cx cy)` de SVG. */
export function rotAbout(deg: number, [cx = 0, cy = 0]: readonly number[]): Affine {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
}
export const apply = (m: Affine, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** El brazo izquierdo viene hacia ti (escorzo): más de ~40° taparía la cara; el derecho casi no gira. */
export const clampArmL = (a: number) => Math.max(-22, Math.min(40, a));
export const clampArmR = (a: number) => Math.max(-5, a);

/** La transformación de cada hueso para esta pose (la misma jerarquía que los grupos del SVG). */
export function boneMatrices(p: Pose): Record<Bone, Affine> {
  const [rx, ry] = RIG_PIVOTS.root;
  const root = [tr(0, p.y), tr(rx, ry), rotAbout(p.rot, [0, 0]), [p.sx, 0, 0, p.sy, 0, 0] as Affine, tr(-rx, -ry)].reduce(mul);
  const head = mul(root, mul(tr(p.headX, p.headY), rotAbout(p.headRot, RIG_PIVOTS.head)));
  return {
    root, head,
    earL: mul(head, rotAbout(p.earL, RIG_PIVOTS.earL)),
    earR: mul(head, rotAbout(p.earR, RIG_PIVOTS.earR)),
    armR: mul(root, rotAbout(clampArmR(p.armR), RIG_PIVOTS.armR)),
    footL: mul(root, rotAbout(p.footL, RIG_PIVOTS.footL)),
    footR: mul(root, rotAbout(p.footR, RIG_PIVOTS.footR)),
    tail: mul(root, rotAbout(p.tail, RIG_PIVOTS.tail)),
    armL: mul(root, rotAbout(clampArmL(p.armL), RIG_PIVOTS.armL)),
  };
}

/** Distancia con signo al borde de un polígono: positiva dentro. */
export function signedDistance(poly: readonly (readonly [number, number])[], x: number, y: number): number {
  let inside = false, best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    const dx = xj - xi, dy = yj - yi, len = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - xi) * dx + (y - yi) * dy) / len));
    const ex = x - xi - t * dx, ey = y - yi - t * dy, d = ex * ex + ey * ey;
    if (d < best) best = d;
  }
  return inside ? Math.sqrt(best) : -Math.sqrt(best);
}
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Pesos de un punto de la imagen base: de adelante hacia atrás, cada zona toma lo que le queda; el resto, el cuerpo. */
const ZONE_BOX = MESH_ZONES.map((z) => {
  const xs = z.poly.map((p) => p[0]), ys = z.poly.map((p) => p[1]);
  return [Math.min(...xs) - z.soft, Math.min(...ys) - z.soft, Math.max(...xs) + z.soft, Math.max(...ys) + z.soft] as const;
});
export function baseWeights(x: number, y: number): number[] {
  const w = new Array<number>(BONES.length).fill(0);
  let rest = 1;
  for (const [i, z] of MESH_ZONES.entries()) {
    const b = ZONE_BOX[i]!;
    if (x < b[0] || y < b[1] || x > b[2] || y > b[3]) continue; // lejos de la zona: no le toca nada
    const s = smooth(-z.soft, z.soft, signedDistance(z.poly, x, y)) * rest;
    w[BI[z.bone]]! += s; rest -= s;
  }
  w[BI.root]! += rest;
  return w;
}

/** Pesos del brazo izquierdo: en el hombro se mueve igual que lo de abajo (sin costura); el puño, con el brazo. */
export function armWeights(x: number, y: number): number[] {
  const a = smooth(MESH_ARM.from, MESH_ARM.to, Math.hypot(x - RIG_PIVOTS.armL[0], y - RIG_PIVOTS.armL[1]));
  const w = baseWeights(x, y).map((v) => v * (1 - a));
  w[BI.armL]! += a;
  return w;
}

export type Mesh = {
  /** Posición en reposo (coordenadas del render), coordenadas de textura, 4 huesos y sus pesos por vértice. */
  pos: Float32Array; uv: Float32Array; bones: Float32Array; weights: Float32Array; index: Uint16Array;
};

/** Una cuadrícula sobre una caja del render; cada vértice con sus 4 huesos de más peso (normalizados). */
export function buildMesh(box: readonly [number, number, number, number], step: number, weightsAt: (x: number, y: number) => number[]): Mesh {
  const [bx, by, bw, bh] = box;
  const cols = Math.max(1, Math.ceil(bw / step)), rows = Math.max(1, Math.ceil(bh / step));
  const n = (cols + 1) * (rows + 1);
  const pos = new Float32Array(n * 2), uv = new Float32Array(n * 2), bones = new Float32Array(n * 4), weights = new Float32Array(n * 4);
  for (let r = 0, v = 0; r <= rows; r++) for (let c = 0; c <= cols; c++, v++) {
    const u = c / cols, t = r / rows, x = bx + u * bw, y = by + t * bh;
    pos[v * 2] = x; pos[v * 2 + 1] = y; uv[v * 2] = u; uv[v * 2 + 1] = t;
    // los 4 huesos de más peso (casi siempre son 1 o 2)
    const all = weightsAt(x, y), ti = [0, 0, 0, 0], tw = [0, 0, 0, 0];
    for (let i = 0; i < all.length; i++) {
      const wi = all[i]!; if (wi <= tw[3]!) continue;
      let k = 3; while (k > 0 && wi > tw[k - 1]!) { tw[k] = tw[k - 1]!; ti[k] = ti[k - 1]!; k--; }
      tw[k] = wi; ti[k] = i;
    }
    const sum = tw[0]! + tw[1]! + tw[2]! + tw[3]! || 1;
    for (let k = 0; k < 4; k++) { bones[v * 4 + k] = ti[k]!; weights[v * 4 + k] = tw[k]! / sum; }
  }
  const index = new Uint16Array(cols * rows * 6);
  for (let r = 0, k = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1;
    index.set([a, b, d, b, e, d], k); k += 6;
  }
  return { pos, uv, bones, weights, index };
}

/** Las dos mallas de Alma: la base (todo menos el brazo izquierdo) y el brazo encima. */
export function almaMeshes(step = 8) {
  return {
    base: buildMesh([0, 0, RIG_W, RIG_H], step, baseWeights),
    arm: buildMesh(RIG_BOXES.armL, Math.max(4, step - 2), armWeights),
  };
}

/** Las matrices de los huesos en el orden de `BONES`, para un uniform mat3[] (por columnas). */
export function boneUniform(m: Record<Bone, Affine>, out: Float32Array<ArrayBuffer> = new Float32Array(BONES.length * 9)): Float32Array<ArrayBuffer> {
  BONES.forEach((b, i) => { const a = m[b]; out.set([a[0], a[1], 0, a[2], a[3], 0, a[4], a[5], 1], i * 9); });
  return out;
}
