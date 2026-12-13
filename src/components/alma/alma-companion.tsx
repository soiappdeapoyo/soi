'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Alma, useAlmaVisible } from './alma';
import { sparkle } from './sparkle';
import { almaNote, almaPerceive, useAlmaState } from '@/lib/alma-store';
import { ALMA_LINES, MOOD_ENTRY, almaHiddenOn, almaScale, snapAlma, type AlmaEvent, type AlmaPos } from '@/lib/alma';
import { edgeXY, roamTarget, springStep, type Vec } from '@/lib/alma-flight';
import { pickFidget } from '@/lib/alma-rig';
import { onVoiceActivity } from '@/lib/voice/player';
import { useUnread } from '@/lib/coach/unread-store';
import { track } from '@/components/providers/analytics';
import { cn } from '@/lib/utils';

const POS_KEY = 'soi:alma-pos';
const DEFAULT_POS: AlmaPos = { side: 'left', y: 96 };
/** Cada cuánto hace un gesto por su cuenta y cada cuánto vuela a otro lugar (ms, al azar dentro del rango). */
const FIDGET_MS: [number, number] = [5000, 10000];
const ROAM_MS: [number, number] = [15000, 30000];
/** Después de que la muevas tú, se queda donde la dejaste un rato. */
const KEEP_AFTER_DRAG_MS = 90_000;
const between = ([a, b]: [number, number]) => a + Math.random() * (b - a);

function readPos(): AlmaPos {
  try { const p = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null') as AlmaPos | null; return p && (p.side === 'left' || p.side === 'right') && typeof p.y === 'number' ? p : DEFAULT_POS; }
  catch { return DEFAULT_POS; }
}

/**
 * Alma flotante: vive en toda la app (menos el reproductor de un Moment). Su emoción es la de la conversación
 * del chat (`almaSet` desde ChatView) y se mueve según lo que haces: scroll, toques, cambiar de pantalla,
 * escribir, esperar a SOI. **Tiene vida propia:** cada pocos segundos hace un gesto por su cuenta (se estira,
 * mira alrededor, mueve las orejas, columpia los pies, ladea la cabeza, da una vuelta) y cada 15–30 s vuela sola
 * a otro lugar de los bordes (nunca encima del contenido), inclinándose hacia donde va y dejando una estela.
 * Se arrastra (te sigue el dedo) y al soltarla rebota hasta el borde; al tocarla se ríe y te dice algo.
 * Un solo requestAnimationFrame escribe su posición (resorte), sin renders de React por cuadro.
 */
export function AlmaCompanion() {
  const visible = useAlmaVisible();
  const path = usePathname();
  const router = useRouter();
  const { mood, thinking, talking, listening, event } = useAlmaState();
  const unread = useUnread();
  const [pos, setPos] = useState<AlmaPos>(DEFAULT_POS);
  const [roam, setRoam] = useState<AlmaPos | null>(null);
  const [size, setSize] = useState(76);
  const [bubble, setBubble] = useState<string | null>(null);
  const flyerRef = useRef<HTMLDivElement>(null);
  const fabRef = useRef<HTMLButtonElement>(null);
  const trailRef = useRef<HTMLDivElement>(null);
  const [gesture, setGesture] = useState<{ kind: AlmaEvent; at: number } | null>(null);
  const [voice, setVoice] = useState(false);
  const [scrolling, setScrolling] = useState(false);
  const [idle, setIdle] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const lastActive = useRef(Date.now());
  const lastGesture = useRef(0);
  const lastFidget = useRef<AlmaEvent | null>(null);
  const draggedAt = useRef(0);
  const reduce = useRef(false);
  const hidden = !visible || almaHiddenOn(path);
  const inChat = path === '/chat' || path.startsWith('/chat/');
  const shown = thinking ? 'pensativa' : mood;
  const where = roam ?? pos;
  const lift = inChat ? 84 : 0; // en el chat, arriba del cuadro de escribir

  useEffect(() => {
    setPos(readPos());
    const mq = window.matchMedia('(min-width: 768px)');
    const fit = () => setSize(mq.matches ? 92 : 76);
    fit(); mq.addEventListener('change', fit);
    reduce.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return () => mq.removeEventListener('change', fit);
  }, []);

  // Los gestos los hace su cuerpo (cabeza, brazos, pies…), no una imagen que se mueve.
  const play = (kind: AlmaEvent) => { lastGesture.current = Date.now(); setGesture({ kind, at: Date.now() + Math.random() }); };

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
  // En el chat se queda en su lugar (arriba del cuadro de escribir).
  useEffect(() => { if (inChat) setRoam(null); }, [inChat]);

  const note = unread > 0 && !inChat ? 'Te escribí algo 💬' : bubble;
  const busy = speaking || thinking || listening || celebrating || scrolling || Boolean(note);

  // Vida propia: gestos por su cuenta y, de vez en cuando, vuela a otro lugar.
  const live = useRef({ busy, mood, inChat, where, size });
  live.current = { busy, mood, inChat, where, size };
  useEffect(() => {
    if (hidden || reduce.current) return;
    let nextFidget = Date.now() + between(FIDGET_MS);
    let nextRoam = Date.now() + between(ROAM_MS);
    const t = setInterval(() => {
      if (document.hidden) return;
      const L = live.current, now = Date.now();
      if (L.busy || now - lastGesture.current < 1500) { nextFidget = Math.max(nextFidget, now + 2500); return; }
      if (now >= nextRoam) {
        nextRoam = now + between(ROAM_MS);
        if (!L.inChat && now - draggedAt.current > KEEP_AFTER_DRAG_MS) {
          setRoam(roamTarget(L.where, L.size, window.innerWidth, window.innerHeight));
          play('hop');
          // al llegar, a veces saluda o hace algo suyo
          setTimeout(() => play(Math.random() < 0.4 ? 'wave' : pickFidget(live.current.mood, lastFidget.current)), 1100);
          nextFidget = now + between(FIDGET_MS);
          return;
        }
      }
      if (now >= nextFidget) {
        nextFidget = now + between(FIDGET_MS);
        const g = pickFidget(L.mood, lastFidget.current);
        lastFidget.current = g;
        play(g);
      }
    }, 800);
    return () => clearInterval(t);
  }, [hidden]);

  // El vuelo: un resorte lleva su posición a donde toca (o la pega a tu dedo mientras la arrastras).
  const drag = useRef<{ id: number; dx: number; dy: number; x0: number; y0: number; moved: boolean; x: number; y: number } | null>(null);
  const flight = useRef({ where, size, lift });
  flight.current = { where, size, lift };
  const cur = useRef<{ pos: Vec; vel: Vec } | null>(null);
  useEffect(() => {
    if (hidden) return;
    const el = flyerRef.current; if (!el) return;
    let raf = 0, prev = performance.now(), lastSpark = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) { prev = now; return; }
      const dt = (now - prev) / 1000; prev = now;
      const F = flight.current, vw = window.innerWidth, vh = window.innerHeight;
      const home = edgeXY(F.where, F.size, vw, vh, F.lift);
      const d = drag.current;
      const goal: Vec = d?.moved ? { x: d.x, y: d.y, s: F.size } : { x: home.x, y: home.y, s: F.size };
      if (!cur.current) cur.current = { pos: goal, vel: { x: 0, y: 0, s: 0 } };
      const c = cur.current;
      if (reduce.current || d?.moved) {
        c.vel = { x: (goal.x - c.pos.x) / Math.max(dt, 1 / 120), y: (goal.y - c.pos.y) / Math.max(dt, 1 / 120), s: 0 };
        c.pos = goal;
      } else {
        const n = springStep(c.pos, c.vel, goal, dt, 34, 10);
        c.pos = n.pos; c.vel = n.vel;
      }
      const speed = Math.hypot(c.vel.x, c.vel.y);
      const moving = speed > 30;
      const tilt = reduce.current ? 0 : Math.max(-18, Math.min(18, c.vel.x * 0.03));
      const bob = moving && !d?.moved && !reduce.current ? Math.sin(now / 160) * 3 : 0;
      el.style.transform = `translate3d(${c.pos.x.toFixed(1)}px, ${(c.pos.y + bob).toFixed(1)}px, 0) rotate(${tilt.toFixed(2)}deg)`;
      if (!reduce.current && speed > 420 && now - lastSpark > 50) { lastSpark = now; sparkle(trailRef.current, c.pos.x + F.size * 0.5, c.pos.y + F.size * 0.8); }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [hidden]);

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
  function onPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    const p = cur.current?.pos ?? { x: 0, y: 0 };
    drag.current = { id: e.pointerId, dx: e.clientX - p.x, dy: e.clientY - p.y, x0: e.clientX, y0: e.clientY, moved: false, x: p.x, y: p.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
    d.moved = true;
    d.x = e.clientX - d.dx; d.y = e.clientY - d.dy;
  }
  function onPointerUp() {
    const d = drag.current; drag.current = null; if (!d) return;
    if (!d.moved) { onTap(); return; }
    // Se pega al borde más cercano: el resorte la lleva con un rebote.
    const next = snapAlma(d.x + size / 2, d.y + size / 2, size, window.innerWidth, window.innerHeight);
    draggedAt.current = Date.now();
    setRoam(null);
    setPos(next);
    try { localStorage.setItem(POS_KEY, JSON.stringify(next)); } catch { /* modo privado */ }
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
  const scale = almaScale({ speaking, thinking, listening, celebrating, scrolling, idle, notice: Boolean(note) });

  return (
    <>
      <div ref={trailRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-20" />
      <div ref={flyerRef} className="pointer-events-none fixed left-0 top-0 z-20" style={{ width: size, height: size, willChange: 'transform' }}>
        {note && (
          <p role="status" style={{ marginBottom: 4 + size * (scale - 1) }} className={cn('alma-note pointer-events-auto absolute bottom-full w-max max-w-[220px] rounded-[16px] bg-white px-3 py-2 text-[13px] leading-snug text-soi-ink shadow-raised', where.side === 'left' ? 'left-1' : 'right-1')}>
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
          onPointerCancel={() => { drag.current = null; }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(); } }}
          className="pointer-events-auto relative block touch-none select-none rounded-full outline-offset-4 [-webkit-tap-highlight-color:transparent]"
          style={{ width: size, height: size }}
        >
          {/* Sombra en el piso: la sensación de que flota. */}
          <span aria-hidden="true" className="alma-shadow absolute -bottom-1 left-1/2 h-2.5 w-3/5 -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(110_70_160/0.28),transparent)]" />
          {/* Tamaño dinámico: crece desde su esquina (solo transform, con un rebote suave). */}
          <span className="alma-size block h-full w-full" style={{ transform: `scale(${scale})`, transformOrigin: where.side === 'left' ? '0% 100%' : '100% 100%' }}>
            <Alma mood={mood} size={size} talking={talking && !voice} speaking={voice} listening={listening} thinking={thinking}
              listenSide={where.side === 'left' ? 1 : -1} event={gesture} priority />
          </span>
          {unread > 0 && !inChat && <span aria-hidden="true" className="absolute right-1 top-1 h-3 w-3 rounded-full bg-[#E5484D] ring-2 ring-white" />}
        </button>
      </div>
    </>
  );
}
