import { describe, expect, it } from 'vitest';
import { RIG_EYES, RIG_MOUTH, RIG_PIVOTS } from '@/config/alma-rig';
import { NEUTRAL } from '@/lib/alma-rig';
import { BONES, almaMeshes, apply, armWeights, baseWeights, boneMatrices, mul, rotAbout, signedDistance } from '@/lib/alma-mesh';

const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-6);

describe('alma-mesh', () => {
  it('en reposo todos los huesos son la identidad', () => {
    const m = boneMatrices({ ...NEUTRAL });
    for (const b of BONES) { const [x, y] = apply(m[b], 123, 456); close(x, 123); close(y, 456); }
  });

  it('girar alrededor de un pivote deja el pivote quieto', () => {
    const r = rotAbout(37, [10, 20]);
    const [x, y] = apply(r, 10, 20); close(x, 10); close(y, 20);
    const [x2, y2] = apply(mul(rotAbout(90, [0, 0]), [1, 0, 0, 1, 0, 0]), 1, 0); close(x2, 0); close(y2, 1);
  });

  it('la cabeza sigue al cuerpo y luego gira sobre el cuello', () => {
    const m = boneMatrices({ ...NEUTRAL, y: -10, headRot: 5 });
    const [hx, hy] = apply(m.head, RIG_PIVOTS.head[0], RIG_PIVOTS.head[1]);
    close(hx, RIG_PIVOTS.head[0]); close(hy, RIG_PIVOTS.head[1] - 10);
  });

  it('los pesos siempre suman 1 y la cara es solo cabeza (los ojos y la boca encima no se despegan)', () => {
    for (let x = -20; x < 460; x += 37) for (let y = -20; y < 660; y += 41) {
      close(baseWeights(x, y).reduce((a, b) => a + b, 0), 1);
      close(armWeights(x, y).reduce((a, b) => a + b, 0), 1);
    }
    const head = BONES.indexOf('head');
    for (const [x, y] of [RIG_EYES.L.rim, RIG_EYES.R.rim, [RIG_MOUTH.cx, RIG_MOUTH.cy]] as const) expect(baseWeights(x, y)[head]).toBeGreaterThan(0.999);
  });

  it('el brazo izquierdo: en el hombro se mueve como lo de abajo, el puño con el brazo', () => {
    const arm = BONES.indexOf('armL');
    const [px, py] = RIG_PIVOTS.armL;
    expect(armWeights(px + 10, py)).toEqual(baseWeights(px + 10, py));
    expect(armWeights(125, 410)[arm]).toBeGreaterThan(0.99);
  });

  it('distancia con signo: positiva dentro, negativa fuera', () => {
    const sq = [[0, 0], [10, 0], [10, 10], [0, 10]] as const;
    close(signedDistance(sq, 5, 5), 5); close(signedDistance(sq, 15, 5), -5);
  });

  it('las mallas caben en índices de 16 bits y cada vértice tiene pesos válidos', () => {
    const { base, arm } = almaMeshes();
    for (const m of [base, arm]) {
      const n = m.pos.length / 2;
      expect(n).toBeLessThan(65536);
      expect(Math.max(...m.index)).toBeLessThan(n);
      for (let v = 0; v < n; v++) {
        let s = 0; for (let k = 0; k < 4; k++) { s += m.weights[v * 4 + k]!; expect(m.bones[v * 4 + k]!).toBeLessThan(BONES.length); }
        close(s, 1);
      }
    }
  });
});

describe('alma-clips', async () => {
  const { clipFor, clipBlocked, stepClip, CLIP_FADE_S } = await import('@/lib/alma-clips');
  const files = { feliz: { id: 'feliz', src: '/alma/clips/feliz.mp4', ms: 3000 }, wave: { id: 'wave', src: '/alma/clips/wave.mp4', ms: 3000 } };

  it('elige el clip de la emoción o del gesto; sin archivo, ninguno', () => {
    expect(clipFor({ kind: 'mood', mood: 'feliz' }, files)?.id).toBe('feliz');
    expect(clipFor({ kind: 'event', event: 'wave' }, files)?.id).toBe('wave');
    expect(clipFor({ kind: 'mood', mood: 'triste' }, files)).toBeNull();
    expect(clipFor({ kind: 'event', event: 'type' }, files)).toBeNull();
  });

  it('nunca mientras habla, escucha o piensa, ni con «reducir movimiento»', () => {
    expect(clipBlocked({})).toBe(false);
    for (const k of ['speaking', 'talking', 'listening', 'thinking', 'still'] as const) expect(clipBlocked({ [k]: true })).toBe(true);
  });

  it('entra, se queda y sale al acabar o si lo interrumpen', () => {
    let c = stepClip({ phase: 'in', mix: 0 }, CLIP_FADE_S / 2, 3, false)!;
    expect(c.mix).toBeCloseTo(0.5); expect(c.phase).toBe('in');
    c = stepClip(c, CLIP_FADE_S, 3, false)!; expect(c).toEqual({ phase: 'play', mix: 1 });
    c = stepClip(c, 0.016, CLIP_FADE_S / 2, false)!; expect(c.phase).toBe('out');
    expect(stepClip({ phase: 'play', mix: 1 }, 1, 2, true)).toBeNull();
  });

  it('se ve desde el primer cuadro: el cambio con el muñeco es un corte, no una mezcla', () => {
    // El renderizador dibuja el video O el muñeco, nunca los dos: en cuanto mix pasa de 0 el muñeco se va.
    const c = stepClip({ phase: 'in', mix: 0 }, 0.016, 3, false)!;
    expect(c.mix).toBeGreaterThan(0.001);
  });
});
