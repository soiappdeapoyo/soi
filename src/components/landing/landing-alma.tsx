'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Alma } from '@/components/alma/alma';
import { MOOD_ENTRY, type AlmaEvent } from '@/lib/alma';
import type { AlmaMood } from '@/config/alma';
import { currentPerch, LOOP_MS, loopOffset, parsePerch, perchTarget, springStep, type Perch, type Vec } from '@/lib/alma-flight';
import { trackFunnel } from '@/lib/analytics/funnel-client';
import { track } from '@/components/providers/analytics';

/** Tamaño en el que se dibuja (se escala con transform). */
const BASE = 124;
/** Cuánto espera quieta antes de dar una vuelta para llamar la atención, y cuántas veces como máximo. */
const IDLE_MS = 9000;
const MAX_LOOPS = 3;
const NUDGE = '¿Me cuentas qué te pasa? Tócame y te diseño tu práctica.';

/**
 * Alma vive en la landing: llega volando a su lugar junto al chat y saluda; su cara la decide la IA en cada
 * respuesta (`mood`), piensa mientras responde, se inclina a escucharte y mueve la boca al responder.
 * Al bajar por la página se despega y te acompaña volando: se posa junto a cada sección (`data-alma="frase|lado"`)
 * con una frase corta, deja una estela de destellos al volar rápido y, si pasa un rato sin que hagas nada, da una
 * vuelta para llamar la atención. Tocarla te lleva al chat. Con «reducir movimiento» no vuela: aparece en su lugar.
 * Un solo requestAnimationFrame escribe el transform (sin renders de React por cuadro).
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
  const [mounted, setMounted] = useState(false);
  const [docked, setDocked] = useState(true);
  const [line, setLine] = useState<string | null>(null);
  const [lineLeft, setLineLeft] = useState(true);
  const slot = useRef<HTMLDivElement>(null);
  const flyer = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const trail = useRef<HTMLDivElement>(null);
  const play = (kind: AlmaEvent) => setEvent({ kind, at: Date.now() + Math.random() });
  // Lo que el bucle necesita leer sin reiniciarse.
  const live = useRef({ speech, loopAt: 0, loops: 0, lastMove: 0, interacted: false });
  live.current.speech = speech;

  useEffect(() => setMounted(true), []);
  useEffect(() => { setEvent((e) => (e ? { kind: MOOD_ENTRY[mood], at: Date.now() } : e)); }, [mood]);
  useEffect(() => {
    if (!replyAt) return;
    live.current.interacted = true;
    setTalking(true);
    const t = setTimeout(() => setTalking(false), 2200);
    return () => clearTimeout(t);
  }, [replyAt]);
  useEffect(() => { if (typedAt) { live.current.interacted = true; setEvent({ kind: 'type', at: typedAt }); } }, [typedAt]);

  // El vuelo.
  useEffect(() => {
    if (!mounted) return;
    const el = flyer.current, inner = body.current, slotEl = slot.current;
    if (!el || !inner || !slotEl) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const L = live.current;
    // Entra volando desde arriba a la derecha (o aparece en su lugar).
    const first = slotEl.getBoundingClientRect();
    let pos: Vec = reduced ? { x: first.left, y: first.top, s: first.width } : { x: window.innerWidth + 40, y: -160, s: first.width * 0.7 };
    let vel: Vec = { x: 0, y: 0, s: 0 };
    let wasDocked = true, stuck = reduced, arrived = reduced, waved = reduced, perchLine = '', lastSpark = 0, raf = 0, prev = performance.now();
    L.lastMove = Date.now();

    const perches = (): Perch[] => [...document.querySelectorAll<HTMLElement>('[data-alma]')].flatMap((n) => {
      const p = parsePerch(n.getAttribute('data-alma'));
      if (!p) return [];
      const r = n.getBoundingClientRect();
      return [{ rect: { top: r.top, bottom: r.bottom, left: r.left, width: r.width }, ...p }];
    });

    const spark = (x: number, y: number) => {
      const box = trail.current;
      if (!box || box.childElementCount > 14) return;
      const d = document.createElement('span');
      const size = 4 + Math.random() * 5;
      d.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${size}px;height:${size}px;border-radius:9999px;background:#fff;box-shadow:0 0 8px 2px rgba(182,155,255,.9);pointer-events:none`;
      box.appendChild(d);
      const a = d.animate(
        [{ opacity: 0.95, transform: 'translate(-50%,-50%) scale(1)' }, { opacity: 0, transform: `translate(-50%,-50%) translate(${(Math.random() - 0.5) * 18}px, ${10 + Math.random() * 16}px) scale(0.3)` }],
        { duration: 700, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
      );
      a.onfinish = () => d.remove();
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) { prev = now; return; }
      const dt = (now - prev) / 1000; prev = now;
      const vw = window.innerWidth, vh = window.innerHeight;
      const r = slotEl.getBoundingClientRect();
      const slotVisible = r.bottom > 64 && r.top < vh - 48;
      let target: Vec;
      if (slotVisible) {
        target = { x: r.left, y: r.top, s: r.width };
      } else {
        const p = currentPerch(perches(), vh);
        target = perchTarget(p, vw, vh);
        const pl = p?.line ?? '';
        if (pl !== perchLine) {
          perchLine = pl;
          L.lastMove = Date.now();
          if (pl) { setLine(pl); setLineLeft(target.x > vw / 2); play('glance-left'); } else setLine(null);
        }
      }
      if (slotVisible !== wasDocked) {
        wasDocked = slotVisible; stuck = false; L.lastMove = Date.now();
        setDocked(slotVisible);
        if (!slotVisible) { perchLine = ''; play('hop'); } else { setLine(null); play('wave'); }
      }

      // La vuelta para llamar la atención (solo si aún no ha usado el chat).
      const idle = Date.now() - L.lastMove;
      if (!reduced && arrived && !L.interacted && L.loops < MAX_LOOPS && !L.loopAt && idle > IDLE_MS && (!slotVisible || L.speech)) {
        L.loopAt = now; L.loops++; L.lastMove = Date.now();
        play(slotVisible ? 'wave' : 'celebrate');
        if (!slotVisible) { setLine(NUDGE); setLineLeft(target.x > vw / 2); }
      }
      let off = { x: 0, y: 0 };
      if (L.loopAt) {
        const p = (now - L.loopAt) / LOOP_MS;
        if (p >= 1) L.loopAt = 0; else { off = loopOffset(p); stuck = false; }
      }
      const goal = { x: target.x + off.x, y: target.y + off.y, s: target.s };

      if (reduced || stuck) {
        pos = goal; vel = { x: 0, y: 0, s: 0 };
      } else {
        ({ pos, vel } = springStep(pos, vel, goal, dt));
        const dist = Math.hypot(goal.x - pos.x, goal.y - pos.y), speed = Math.hypot(vel.x, vel.y);
        if (dist < 1.5 && speed < 25) {
          if (!arrived) { arrived = true; L.lastMove = Date.now(); }
          if (!waved) { waved = true; play('wave'); }
          if (slotVisible && !L.loopAt) stuck = true; // en su lugar se queda pegada al hacer scroll
        }
        if (speed > 520 && now - lastSpark > 45) { lastSpark = now; spark(pos.x + pos.s * 0.3, pos.y + pos.s * 0.75); }
      }
      // Volando: se inclina hacia donde va y flota; en su lugar, quieta (el cuerpo ya respira).
      const tilt = reduced ? 0 : Math.max(-16, Math.min(16, vel.x * 0.025));
      const bob = reduced || slotVisible ? 0 : Math.sin(now / 420) * 5;
      el.style.transform = `translate3d(${pos.x.toFixed(1)}px, ${(pos.y + bob).toFixed(1)}px, 0)`;
      el.style.setProperty('--s', `${pos.s.toFixed(1)}px`);
      inner.style.transform = `rotate(${tilt.toFixed(2)}deg) scale(${(pos.s / BASE).toFixed(4)})`;
      el.style.opacity = '1';
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mounted]);

  // La frase de cada sección se va sola.
  useEffect(() => {
    if (!line) return;
    const t = setTimeout(() => setLine(null), line === NUDGE ? 5000 : 4200);
    return () => clearTimeout(t);
  }, [line]);

  function goChat() {
    live.current.interacted = true;
    const input = document.getElementById('landing-chat-input') as HTMLTextAreaElement | null;
    trackFunnel('cta_click', docked ? 'alma:tocar' : 'alma:volar');
    track('alma_tapped', { where: 'landing', docked });
    if (docked) { play('giggle'); input?.focus({ preventScroll: true }); return; }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('crea')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    setTimeout(() => input?.focus({ preventScroll: true }), reduced ? 0 : 650);
  }

  return (
    <div className="mb-3 flex items-end gap-2 sm:mb-4 sm:gap-3">
      {/* Su lugar en el héroe: reserva el espacio; Alma (fija, encima) vuela hasta aquí. */}
      <div ref={slot} aria-hidden="true" className="h-[104px] w-[104px] shrink-0 sm:h-[124px] sm:w-[124px]" />
      {speech && (
        <p key={speech} className="alma-note relative mb-7 max-w-[15rem] rounded-[18px] rounded-bl-md bg-white px-3.5 py-2.5 text-left text-[14px] leading-snug text-soi-ink shadow-raised sm:max-w-sm sm:text-[15px]">
          {speech}
        </p>
      )}
      {mounted && createPortal(
        <>
          <div ref={trail} aria-hidden="true" className="pointer-events-none fixed inset-0 z-30" />
          <div ref={flyer} className="fixed left-0 top-0 z-30 opacity-0" style={{ willChange: 'transform' }}>
            <button type="button" onClick={goChat} aria-label={docked ? 'Alma: escríbele en el chat' : 'Alma: volver al chat para contarle qué te pasa'}
              className="block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-soi-accent" style={{ width: 'var(--s)', height: 'var(--s)' }}>
              <div ref={body} style={{ width: BASE, height: BASE, transformOrigin: '0 0' }}>
                <Alma mood={mood} size={BASE} talking={talking} thinking={thinking} listening={listening} listenSide={1} event={event} priority />
              </div>
            </button>
            {!docked && line && (
              <p key={line} aria-hidden="true"
                className={`alma-note pointer-events-none absolute w-max max-w-[13rem] rounded-[16px] bg-white px-3 py-2 text-[13px] leading-snug text-soi-ink shadow-raised sm:max-w-[15rem] sm:text-[14px] ${lineLeft ? 'right-full mr-1 rounded-br-md' : 'rounded-bl-md'}`}
                style={{ top: 'calc(var(--s) * 0.05)', ...(lineLeft ? {} : { left: 'calc(var(--s) + 4px)' }) }}>
                {line}
              </p>
            )}
          </div>
        </>,
        document.body,
      )}
    </div>
  );
}
