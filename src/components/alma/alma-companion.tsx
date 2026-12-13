'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Alma, useAlmaVisible } from './alma';
import { almaNote, almaPerceive, useAlmaState } from '@/lib/alma-store';
import { ALMA_LINES, MOOD_ENTRY, almaHiddenOn, almaScale, snapAlma, type AlmaEvent, type AlmaPos } from '@/lib/alma';
import { onVoiceActivity } from '@/lib/voice/player';
import { useUnread } from '@/lib/coach/unread-store';
import { track } from '@/components/providers/analytics';
import { cn } from '@/lib/utils';

const POS_KEY = 'soi:alma-pos';
const DEFAULT_POS: AlmaPos = { side: 'left', y: 96 };
const SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)'; // con un pequeño rebote: se siente física

/** Gestos (Web Animations API, solo transform: corren en el compositor y terminan solos). */
const GESTURES: Record<AlmaEvent, { frames: Keyframe[]; ms: number }> = {
  hop: { ms: 620, frames: [
    { transform: 'translateY(0) scale(1, 1)' }, { transform: 'translateY(2px) scale(1.07, 0.92)', offset: 0.15 },
    { transform: 'translateY(-20px) scale(0.95, 1.06)', offset: 0.45 }, { transform: 'translateY(0) scale(1.06, 0.94)', offset: 0.8 },
    { transform: 'translateY(0) scale(1, 1)' }] },
  celebrate: { ms: 1100, frames: [
    { transform: 'translateY(0) rotate(0) scale(1)' }, { transform: 'translateY(3px) scale(1.08, 0.9)', offset: 0.1 },
    { transform: 'translateY(-26px) rotate(-8deg) scale(0.95, 1.07)', offset: 0.3 }, { transform: 'translateY(0) scale(1.07, 0.93)', offset: 0.5 },
    { transform: 'translateY(-16px) rotate(8deg)', offset: 0.7 }, { transform: 'translateY(0) rotate(0) scale(1)' }] },
  giggle: { ms: 560, frames: [
    { transform: 'rotate(0) scale(1)' }, { transform: 'rotate(-9deg) scale(1.06, 0.95)', offset: 0.2 }, { transform: 'rotate(8deg)', offset: 0.45 },
    { transform: 'rotate(-5deg)', offset: 0.7 }, { transform: 'rotate(0) scale(1)' }] },
  'glance-left': { ms: 900, frames: [{ transform: 'rotate(0)' }, { transform: 'rotate(-8deg) translateX(-3px)', offset: 0.3 }, { transform: 'rotate(-8deg) translateX(-3px)', offset: 0.6 }, { transform: 'rotate(0)' }] },
  'glance-right': { ms: 900, frames: [{ transform: 'rotate(0)' }, { transform: 'rotate(8deg) translateX(3px)', offset: 0.3 }, { transform: 'rotate(8deg) translateX(3px)', offset: 0.6 }, { transform: 'rotate(0)' }] },
  'lean-up': { ms: 520, frames: [{ transform: 'translateY(0) rotate(0)' }, { transform: 'translateY(-5px) rotate(-3deg)', offset: 0.35 }, { transform: 'translateY(0) rotate(0)' }] },
  'lean-down': { ms: 520, frames: [{ transform: 'translateY(0) rotate(0)' }, { transform: 'translateY(5px) rotate(3deg)', offset: 0.35 }, { transform: 'translateY(0) rotate(0)' }] },
  mood: { ms: 420, frames: [{ transform: 'scale(1)' }, { transform: 'scale(1.08, 0.93)', offset: 0.35 }, { transform: 'scale(1)' }] },
  // Escribes: asiente cortito, como diciendo «ajá».
  type: { ms: 260, frames: [{ transform: 'translateY(0) rotate(0)' }, { transform: 'translateY(2px) rotate(2deg) scale(1.02, 0.98)', offset: 0.4 }, { transform: 'translateY(0) rotate(0)' }] },
  // Se acerca a ti (la IA lo pide cuando quiere acompañar de cerca).
  closer: { ms: 1400, frames: [{ transform: 'scale(1) translateY(0)' }, { transform: 'scale(1.16) translateY(-4px)', offset: 0.3 }, { transform: 'scale(1.16) translateY(-4px)', offset: 0.7 }, { transform: 'scale(1) translateY(0)' }] },
  // Respira contigo: se infla lento y suelta.
  breathe: { ms: 4200, frames: [{ transform: 'scale(1)' }, { transform: 'scale(1.09, 1.07) translateY(-3px)', offset: 0.4 }, { transform: 'scale(1)' }] },
  // Enviaste: un saltito hacia ti, «¡recibido!».
  sent: { ms: 520, frames: [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(1px) scale(1.06, 0.94)', offset: 0.18 }, { transform: 'translateY(-12px) scale(0.97, 1.04)', offset: 0.5 }, { transform: 'translateY(0) scale(1)' }] },
};

function readPos(): AlmaPos {
  try { const p = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null') as AlmaPos | null; return p && (p.side === 'left' || p.side === 'right') && typeof p.y === 'number' ? p : DEFAULT_POS; }
  catch { return DEFAULT_POS; }
}

/**
 * Alma flotante: vive en toda la app (menos el reproductor de un Moment). Su emoción es la de la conversación
 * del chat (`almaSet` desde ChatView) y se mueve según lo que haces: scroll, toques, cambiar de pantalla,
 * escribir, esperar a SOI. Se arrastra y se pega al borde; al tocarla se ríe y te dice algo.
 */
export function AlmaCompanion() {
  const visible = useAlmaVisible();
  const path = usePathname();
  const router = useRouter();
  const { mood, thinking, talking, listening, event } = useAlmaState();
  const unread = useUnread();
  const [pos, setPos] = useState<AlmaPos>(DEFAULT_POS);
  const [size, setSize] = useState(76);
  const [bubble, setBubble] = useState<string | null>(null);
  const fabRef = useRef<HTMLButtonElement>(null);
  const reactRef = useRef<HTMLSpanElement>(null);
  const voiceRef = useRef<HTMLSpanElement>(null);
  const [voice, setVoice] = useState(false);
  const [scrolling, setScrolling] = useState(false);
  const [idle, setIdle] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const lastActive = useRef(Date.now());
  const reduce = useRef(false);
  const hidden = !visible || almaHiddenOn(path);
  const inChat = path === '/chat' || path.startsWith('/chat/');
  const shown = thinking ? 'pensativa' : mood;

  useEffect(() => {
    setPos(readPos());
    const mq = window.matchMedia('(min-width: 768px)');
    const fit = () => setSize(mq.matches ? 92 : 76);
    fit(); mq.addEventListener('change', fit);
    reduce.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return () => mq.removeEventListener('change', fit);
  }, []);

  function play(kind: AlmaEvent) {
    const el = reactRef.current;
    if (!el || reduce.current) return;
    const g = GESTURES[kind];
    el.getAnimations().forEach((a) => a.cancel());
    el.animate(g.frames, { duration: g.ms, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  }

  // Gestos pedidos desde la app (celebrar al terminar un Moment, enviar un mensaje, escribir).
  useEffect(() => {
    if (!event) return;
    play(event.kind);
    if (event.kind === 'type' || event.kind === 'sent') { lastActive.current = Date.now(); setIdle(false); }
    if (event.kind === 'celebrate') { setCelebrating(true); const t = setTimeout(() => setCelebrating(false), 2600); return () => clearTimeout(t); }
  }, [event]);

  // La voz de SOI suena («Escuchar», notas de voz): Alma habla con ella.
  useEffect(() => onVoiceActivity(setVoice), []);
  const speaking = voice || talking;
  // Habla con ritmo de voz: sílabas (~5 por segundo) con pausas entre frases, no un rebote de metrónomo.
  useEffect(() => {
    const el = voiceRef.current;
    if (!voice || !el || reduce.current) return;
    let raf = 0; const t0 = performance.now();
    const tick = (now: number) => {
      const t = (now - t0) / 1000;
      const phrase = Math.sin(t * 1.9) + Math.sin(t * 0.83 + 1.3) > -0.9 ? 1 : 0.15; // a ratos, una pausa
      const syl = Math.max(0, Math.sin(t * 2 * Math.PI * 4.6) * 0.7 + Math.sin(t * 2 * Math.PI * 7.3 + 0.6) * 0.3);
      const a = syl * phrase;
      el.style.transform = `translateY(${(-a * 4).toFixed(2)}px) scale(${(1 + a * 0.045).toFixed(3)}, ${(1 - a * 0.02).toFixed(3)}) rotate(${(Math.sin(t * 1.3) * 2).toFixed(2)}deg)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); el.style.transform = ''; };
  }, [voice]);

  // Sin tocar nada un rato: se hace pequeña para no estorbar.
  useEffect(() => {
    const t = setInterval(() => setIdle(Date.now() - lastActive.current > 45_000), 5000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { if (mood === 'emocionada') { setCelebrating(true); const t = setTimeout(() => setCelebrating(false), 2600); return () => clearTimeout(t); } }, [mood]);
  // Cada emoción entra con su gesto.
  const firstMood = useRef(true);
  useEffect(() => { if (firstMood.current) { firstMood.current = false; return; } play(MOOD_ENTRY[mood]); }, [mood]);
  // Cambiar de pantalla: un saltito.
  const firstPath = useRef(true);
  useEffect(() => { if (firstPath.current) { firstPath.current = false; return; } play('hop'); setBubble(null); }, [path]);

  // Reacciona a lo que haces: mira hacia donde tocas y se mece con el scroll (con freno, sin ansiedad).
  useEffect(() => {
    if (hidden) return;
    let lastGlance = 0, lastLean = 0;
    const tops = new WeakMap<EventTarget, number>();
    let scrollEnd: ReturnType<typeof setTimeout> | undefined;
    const active = () => { lastActive.current = Date.now(); setIdle(false); };
    const onDown = (e: PointerEvent) => {
      active();
      if (fabRef.current?.contains(e.target as Node)) return;
      const now = Date.now(); if (now - lastGlance < 1400) return; lastGlance = now;
      const r = fabRef.current?.getBoundingClientRect(); if (!r) return;
      play(e.clientX < r.left + r.width / 2 ? 'glance-left' : 'glance-right');
    };
    const onScroll = (e: Event) => {
      const t = e.target === document ? document.scrollingElement : (e.target as Element | null);
      if (!t) return;
      const top = t.scrollTop, prev = tops.get(t) ?? top; tops.set(t, top);
      active(); setScrolling(true); clearTimeout(scrollEnd); scrollEnd = setTimeout(() => setScrolling(false), 900);
      const now = Date.now(); if (now - lastLean < 700 || Math.abs(top - prev) < 4) return; lastLean = now;
      play(top > prev ? 'lean-down' : 'lean-up');
    };
    document.addEventListener('pointerdown', onDown, { passive: true });
    document.addEventListener('scroll', onScroll, { passive: true, capture: true });
    document.addEventListener('keydown', active, { passive: true });
    return () => { clearTimeout(scrollEnd); document.removeEventListener('pointerdown', onDown); document.removeEventListener('scroll', onScroll, { capture: true }); document.removeEventListener('keydown', active); };
  }, [hidden]);

  // Lo que diga se va solo.
  useEffect(() => { if (!bubble) return; const t = setTimeout(() => setBubble(null), 4500); return () => clearTimeout(t); }, [bubble]);

  /* ---------- Arrastrar ---------- */
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean; lastX: number; t: number } | null>(null);
  function onPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, lastX: e.clientX, t: performance.now() };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    d.moved = true;
    const now = performance.now(), vx = (e.clientX - d.lastX) / Math.max(1, now - d.t); d.lastX = e.clientX; d.t = now;
    const tilt = Math.max(-18, Math.min(18, vx * 22));
    e.currentTarget.style.transform = `translate(${dx}px, ${dy}px) rotate(${tilt}deg) scale(1.06)`;
  }
  function onPointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    const d = drag.current; drag.current = null; if (!d) return;
    const el = e.currentTarget;
    if (!d.moved) { onTap(); return; }
    const r = el.getBoundingClientRect();
    const next = snapAlma(r.left + r.width / 2, r.top + r.height / 2, size, window.innerWidth, window.innerHeight);
    // FLIP: del punto donde la soltaste a su lugar en el borde, con un rebote suave.
    const before = r;
    el.style.transform = '';
    setPos(next);
    try { localStorage.setItem(POS_KEY, JSON.stringify(next)); } catch { /* modo privado */ }
    requestAnimationFrame(() => {
      const after = el.getBoundingClientRect();
      if (reduce.current) return;
      el.animate([{ transform: `translate(${before.left - after.left}px, ${before.top - after.top}px) scale(1.06)` }, { transform: 'translate(0, 0) scale(1)' }],
        { duration: 480, easing: SPRING });
    });
    almaPerceive.moved();
    track('alma_moved', { side: next.side });
  }

  function onTap() {
    track('alma_tapped', { mood: shown, path });
    almaPerceive.tap();
    if (unread > 0 && !inChat) { router.push('/chat'); return; }
    if (bubble && !inChat) { router.push('/chat?nueva=1'); return; }
    play('giggle');
    // Lo que se quedó pensando la IA (su nota) o, si aún no tiene, algo de cómo se siente.
    setBubble(almaNote() ?? ALMA_LINES[shown]);
  }

  if (hidden) return null;
  const note = unread > 0 && !inChat ? 'Te escribí algo 💬' : bubble;
  const lift = inChat ? 84 : 0; // en el chat, arriba del cuadro de escribir
  const scale = almaScale({ speaking, thinking, listening, celebrating, scrolling, idle, notice: Boolean(note) });

  return (
    <div
      className={cn('pointer-events-none fixed z-20', pos.side === 'left' ? 'left-2 md:left-[84px] lg:left-[292px]' : 'right-2 md:right-4')}
      style={{ bottom: `calc(${pos.y + lift}px + env(safe-area-inset-bottom))` }}
    >
      {note && (
        <p role="status" style={{ marginBottom: 4 + size * (scale - 1) }} className={cn('alma-note pointer-events-auto absolute bottom-full w-max max-w-[220px] rounded-[16px] bg-white px-3 py-2 text-[13px] leading-snug text-soi-ink shadow-raised', pos.side === 'left' ? 'left-1' : 'right-1')}>
          {note}
        </p>
      )}
      <button
        ref={fabRef}
        type="button"
        aria-label={unread > 0 ? 'Alma: SOI te escribió. Abrir el chat' : 'Alma, tu compañera. Toca para hablar'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { drag.current = null; if (fabRef.current) fabRef.current.style.transform = ''; }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(); } }}
        className="pointer-events-auto relative block touch-none select-none rounded-full outline-offset-4 [-webkit-tap-highlight-color:transparent]"
        style={{ width: size, height: size }}
      >
        {/* Sombra en el piso: la sensación de que flota. */}
        <span aria-hidden="true" className="alma-shadow absolute -bottom-1 left-1/2 h-2.5 w-3/5 -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(110_70_160/0.28),transparent)]" />
        {/* Tamaño dinámico: crece desde su esquina (solo transform, con un rebote suave). */}
        <span className="alma-size block h-full w-full" style={{ transform: `scale(${scale})`, transformOrigin: pos.side === 'left' ? '0% 100%' : '100% 100%' }}>
          <span ref={reactRef} className="block h-full w-full" style={{ transformOrigin: '50% 100%' }}>
            <span className={cn('alma-listen block h-full w-full', listening && 'is-listening', pos.side === 'right' && 'from-right')}>
              <span className={cn('block h-full w-full', `alma-m-${shown}`)}>
                <span ref={voiceRef} className="block h-full w-full" style={{ transformOrigin: '50% 100%' }}>
                  <Alma mood={shown} size={size} talking={talking && !voice} priority />
                </span>
              </span>
            </span>
          </span>
        </span>
        {unread > 0 && !inChat && <span aria-hidden="true" className="absolute right-1 top-1 h-3 w-3 rounded-full bg-[#E5484D] ring-2 ring-white" />}
      </button>
    </div>
  );
}

