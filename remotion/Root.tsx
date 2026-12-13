import { Composition } from 'remotion';
import { getVideoMetadata } from '@remotion/media-utils';
import { AlmaClip, CLIP_FPS, CLIP_SIZE, type AlmaClipProps } from './AlmaClip';

/** Microvideos de Alma: cada clip con IA (fondo verde) → MP4 con transparencia apilada (color arriba, alpha abajo). */
export function Root() {
  return (
    <Composition
      id="AlmaClip"
      component={AlmaClip}
      width={CLIP_SIZE}
      height={CLIP_SIZE * 2}
      fps={CLIP_FPS}
      durationInFrames={CLIP_FPS * 3}
      defaultProps={{ src: 'raw/feliz.mp4' } satisfies AlmaClipProps}
      calculateMetadata={async ({ props }) => {
        const { staticFile } = await import('remotion');
        const m = await getVideoMetadata(staticFile(props.src));
        return { durationInFrames: Math.max(1, Math.floor(m.durationInSeconds * CLIP_FPS)) };
      }}
    />
  );
}
