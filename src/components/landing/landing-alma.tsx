'use client';

import { useEffect, useState } from 'react';
import { Alma } from '@/components/alma/alma';
import { MOOD_ENTRY, type AlmaEvent } from '@/lib/alma';
import type { AlmaMood } from '@/config/alma';

/**
 * Alma se presenta en la landing, junto al chat: quien llega ve a la IA que le va a hablar.
 * Saluda con la mano al llegar; su cara la decide la IA en cada respuesta (`mood` del servidor); piensa
 * mientras responde, te mira y se inclina a escuchar mientras escribes y mueve la boca al responder.
 */
export function LandingAlma({ mood, thinking, listening, speech, replyAt, typedAt }: {
  mood: AlmaMood; thinking: boolean; listening: boolean; speech: string | null;
  /** Cuándo llegó la última respuesta (mueve la boca un momento, como si la dijera). */
  replyAt?: number;
  /** Cuándo escribiste la última letra (asiente). */
  typedAt?: number;
}) {
  const [event, setEvent] = useState<{ kind: AlmaEvent; at: number } | null>(null);
  const [talking, setTalking] = useState(false);
  useEffect(() => { const t = setTimeout(() => setEvent({ kind: 'wave', at: Date.now() }), 600); return () => clearTimeout(t); }, []);
  useEffect(() => { setEvent((e) => (e ? { kind: MOOD_ENTRY[mood], at: Date.now() } : e)); }, [mood]);
  useEffect(() => {
    if (!replyAt) return;
    setTalking(true);
    const t = setTimeout(() => setTalking(false), 2200);
    return () => clearTimeout(t);
  }, [replyAt]);
  useEffect(() => { if (typedAt) setEvent({ kind: 'type', at: typedAt }); }, [typedAt]);

  return (
    <div className="mb-3 flex items-end gap-2 sm:mb-4 sm:gap-3">
      <Alma mood={mood} size={104} talking={talking} thinking={thinking} listening={listening} listenSide={1} event={event} priority
        className="sm:!h-[124px] sm:!w-[124px]" />
      {speech && (
        <p key={speech} className="alma-note relative mb-7 max-w-[15rem] rounded-[18px] rounded-bl-md bg-white px-3.5 py-2.5 text-left text-[14px] leading-snug text-soi-ink shadow-raised sm:max-w-sm sm:text-[15px]">
          {speech}
        </p>
      )}
    </div>
  );
}
