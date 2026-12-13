import { useCallback, useRef } from 'react';
import { AbsoluteFill, OffthreadVideo, staticFile } from 'remotion';

export const CLIP_SIZE = 512;
export const CLIP_FPS = 24;
export type AlmaClipProps = { src: string };

/**
 * Quita el verde croma de cada cuadro y lo escribe como transparencia apilada: arriba el color (con el verde
 * de las orillas quitado), abajo la transparencia en grises. La app junta las dos mitades con WebGL.
 */
export function key(px: Uint8ClampedArray, out: Uint8ClampedArray, n: number) {
  for (let i = 0; i < n; i++) {
    const o = i * 4, r = px[o]!, g = px[o + 1]!, b = px[o + 2]!;
    const m = Math.max(r, b), dom = g - m;
    // cuánto domina el verde: < 18 es Alma (nunca es verde), > 70 es fondo
    const a = 1 - Math.max(0, Math.min(1, (dom - 18) / 52));
    const A = Math.round(a * 255);
    // sin derrame verde en las orillas (Alma no tiene verde: el verde de más es reflejo del fondo)
    const gg = g > m ? m : g;
    out[o] = a > 0.02 ? r : 0; out[o + 1] = a > 0.02 ? gg : 0; out[o + 2] = a > 0.02 ? b : 0; out[o + 3] = 255;
    const q = (n + i) * 4;
    out[q] = A; out[q + 1] = A; out[q + 2] = A; out[q + 3] = 255;
  }
}

export function AlmaClip({ src }: AlmaClipProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const work = useRef<CanvasRenderingContext2D | null>(null);
  const onVideoFrame = useCallback((frame: CanvasImageSource) => {
    const c = canvas.current; if (!c) return;
    if (!work.current) { const w = document.createElement('canvas'); w.width = CLIP_SIZE; w.height = CLIP_SIZE; work.current = w.getContext('2d', { willReadFrequently: true }); }
    const w = work.current!, ctx = c.getContext('2d')!;
    w.drawImage(frame, 0, 0, CLIP_SIZE, CLIP_SIZE);
    const px = w.getImageData(0, 0, CLIP_SIZE, CLIP_SIZE).data;
    const out = ctx.createImageData(CLIP_SIZE, CLIP_SIZE * 2);
    key(px, out.data, CLIP_SIZE * CLIP_SIZE);
    ctx.putImageData(out, 0, 0);
  }, []);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ opacity: 0 }}>
        <OffthreadVideo src={staticFile(src)} muted onVideoFrame={onVideoFrame} style={{ width: CLIP_SIZE, height: CLIP_SIZE }} />
      </AbsoluteFill>
      <canvas ref={canvas} width={CLIP_SIZE} height={CLIP_SIZE * 2} />
    </AbsoluteFill>
  );
}
