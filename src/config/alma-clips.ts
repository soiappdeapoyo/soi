/**
 * Microvideos de Alma (clips con IA procesados con Remotion: `npm run alma:clips`).
 * Cada clip es un MP4 con el color arriba y la transparencia abajo (alpha apilado: se ve en cualquier
 * navegador, también en iPhone) y cubre esta zona cuadrada del render (las mismas coordenadas que el muñeco),
 * así que su primer y último cuadro caen exactamente sobre Alma en reposo.
 * `scripts/alma-clip-frame.cjs` usa los mismos números para el cuadro que se manda al modelo.
 */
export const CLIP_FRAME = { x: -164, y: -90, size: 760 } as const;

export type AlmaClip = { id: string; src: string; ms: number };

/** Los clips listos (lo escribe `npm run alma:clips`). Vacío = la app usa solo el muñeco en vivo. */
export { ALMA_CLIP_FILES } from './alma-clips.generated';
