'use client';

import { useEffect, useRef } from 'react';
import { Alma } from '@/components/alma/alma';
import { GESTURES } from '@/components/alma/gestures';
import { MOOD_ENTRY } from '@/lib/alma';
import type { AlmaMood } from '@/config/alma';
import { cn } from '@/lib/utils';

/**
 * Alma se presenta en la landing, junto al chat: quien llega ve a la IA que le va a hablar.
 * Su cara la decide la IA en cada respuesta (`mood` del servidor); piensa mientras responde y se inclina
 * a escuchar mientras escribes. Sin movimiento con «reducir movimiento».
 */
export function LandingAlma({ mood, thinking, listening, speech }: {
  mood: AlmaMood; thinking: boolean; listening: boolean; speech: string | null;
}) {
  const shown: AlmaMood = thinking ? 'pensativa' : mood;
  const ref = useRef<HTMLSpanElement>(null);
  const first = useRef(true);

  // Cada emoción nueva entra con su gesto (la primera vez, al llegar a la página, un saludo).
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const g = GESTURES[first.current ? 'hop' : MOOD_ENTRY[shown]];
    first.current = false;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate(g.frames, { duration: g.ms, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', delay: 250 });
  }, [shown]);

  return (
    <div className="mb-3 flex items-end gap-2 sm:mb-4 sm:gap-3">
      <span ref={ref} className="block shrink-0" style={{ transformOrigin: '50% 100%' }}>
        <span className={cn('alma-listen block', listening && 'is-listening')}>
          <span className={cn('block', `alma-m-${shown}`)}>
            <Alma mood={shown} size={92} priority className="sm:!h-[108px] sm:!w-[108px]" />
          </span>
        </span>
      </span>
      {speech && (
        <p key={speech} className="alma-note relative mb-6 max-w-[16rem] rounded-[18px] rounded-bl-md bg-white px-3.5 py-2.5 text-left text-[14px] leading-snug text-soi-ink shadow-raised sm:max-w-sm sm:text-[15px]">
          {speech}
        </p>
      )}
    </div>
  );
}
