'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { AlmaMood } from '@/config/alma';
import { RIG_BOXES, RIG_BROWS, RIG_CHEEKS, RIG_EYES, RIG_HEART, RIG_MOUTH, RIG_PIVOTS, RIG_W, type RigLayer } from '@/config/alma-rig';
import type { AlmaEvent } from '@/lib/alma';
import { voiceLevel } from '@/lib/voice/player';
import { almaMeshes, boneMatrices, boneUniform, clampArmL, clampArmR } from '@/lib/alma-mesh';
import { createMeshRenderer, type ClipDraw, type MeshRenderer } from './alma-mesh-gl';
import { CLIP_FRAME } from '@/config/alma-clips';
import { clipBlocked, clipFor, stepClip, type ClipPhase, type ClipTrigger } from '@/lib/alma-clips';
import {
  GESTURE_MS, NEUTRAL, blinkAmount, browPath, frame, lidPaths, lowLidPath, mouthShape, nextBlink, type Pose,
} from '@/lib/alma-rig';

type Props = {
  mood: AlmaMood; talking?: boolean; speaking?: boolean; listening?: boolean; thinking?: boolean;
  listenSide?: number; event?: { kind: AlmaEvent; at: number } | null; priority?: boolean;
};

/** Qué tan rápido sigue cada parte a su objetivo (más alto = más rápido). */
const FAST = new Set<keyof Pose>(['openL', 'openR', 'mouthOpen', 'mouthW', 'arch']);
const MID = new Set<keyof Pose>(['y', 'rot', 'sx', 'sy', 'gazeX', 'gazeY', 'armL', 'footL', 'footR']);
const KEYS = Object.keys(NEUTRAL) as (keyof Pose)[];
const PAD = (640 - RIG_W) / 2; // la caja es cuadrada: Alma queda centrada

const img = (k: RigLayer) => `/alma/rig/${k}.webp`;
const LAYERS: RigLayer[] = ['tail', 'body', 'footL', 'footR', 'armR', 'head', 'eyeL', 'eyeR', 'lidL', 'lidR', 'earL', 'earR', 'armL', 'sparkle'];
/** Con malla: una sola imagen deformable + el brazo encima; los ojos, párpados y destellos siguen siendo capas. */
const MESH_BASE = '/alma/mesh-base.webp';
const MESH_OVERLAYS: RigLayer[] = ['eyeL', 'eyeR', 'lidL', 'lidR', 'sparkle'];
/** La zona del render que cubre el lienzo: más grande que la caja, para que saltar o crecer no se corte. */
const VIEW = { x: -PAD - 80, y: -140, w: 800, h: 840 } as const;
let meshCache: ReturnType<typeof almaMeshes> | null = null;
const loadImage = (src: string, priority?: boolean) => new Promise<HTMLImageElement | null>((done) => {
  const i = new Image(); if (priority) i.fetchPriority = 'high';
  i.onload = () => done(i); i.onerror = () => done(null); i.src = src;
});
const webglOk = () => { try { return Boolean(document.createElement('canvas').getContext('webgl')); } catch { return false; } };
const rot = (a: number, [x, y]: readonly [number, number] | readonly number[]) => `rotate(${a.toFixed(2)} ${x} ${y})`;

/**
 * El muñeco: cada capa en su grupo con su pivote; un solo requestAnimationFrame escribe los transforms
 * (y los trazos de párpados, cejas y boca) directamente en el SVG, sin renders de React por cuadro.
 * Se detiene si no se ve (pestaña oculta o fuera de pantalla).
 */
type Playing = ClipPhase & { video: HTMLVideoElement };

/** Hay un microvideo en pantalla: el muñeco vectorial no se dibuja ni se anima (nunca los dos a la vez). */
const showsClip = (c: Playing | null) => Boolean(c && c.mix > 0.001 && c.video.readyState >= 2);

export function AlmaRig({ mood, talking, speaking, listening, thinking, listenSide, event, priority }: Props) {
  const uid = useId().replace(/:/g, '');
  const svg = useRef<SVGSVGElement>(null);
  const g = useRef<Record<string, SVGElement | null>>({});
  const set = (k: string) => (el: SVGElement | null) => { g.current[k] = el; };
  const [loaded, setLoaded] = useState(false);
  /** mesh = deformable (WebGL); layers = el muñeco por capas (sin WebGL o si se pierde el contexto). */
  const [mode, setMode] = useState<'mesh' | 'layers' | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const gl = useRef<{ r: MeshRenderer; u: Float32Array<ArrayBuffer> } | null>(null);
  const lastPose = useRef<Pose>({ ...NEUTRAL });
  /** El microvideo que se está viendo (o null): sus momentos expresivos; mientras habla, el muñeco. */
  const clip = useRef<Playing | null>(null);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const playClip = useRef<(t: ClipTrigger) => void>(() => {});
  const props = useRef({ mood, talking, speaking, listening, thinking, listenSide });
  props.current = { mood, talking, speaking, listening, thinking, listenSide };
  const gest = useRef<{ kind: AlmaEvent; start: number } | null>(null);
  const poke = useRef<() => void>(() => {});

  useEffect(() => { setMode(webglOk() ? 'mesh' : 'layers'); }, []);

  // Aparece cuando todas sus partes están listas (nunca a pedazos).
  useEffect(() => {
    if (!mode) return;
    let alive = true;
    if (mode === 'layers') {
      void Promise.all(LAYERS.map((k) => loadImage(img(k), priority))).then(() => { if (alive) setLoaded(true); });
      return () => { alive = false; };
    }
    const cv = canvas.current; if (!cv) return;
    void Promise.all([loadImage(MESH_BASE, priority), loadImage(img('armL'), priority), ...MESH_OVERLAYS.map((k) => loadImage(img(k), priority))]).then(([base, arm]) => {
      if (!alive) return;
      meshCache ??= almaMeshes();
      const r = base && arm ? createMeshRenderer(cv, [{ mesh: meshCache.base, image: base }, { mesh: meshCache.arm, image: arm }]) : null;
      if (!r) { setMode('layers'); return; }
      gl.current = { r, u: new Float32Array(81) };
      layout();
      setLoaded(true);
    });
    const onLost = (e: Event) => { e.preventDefault(); gl.current = null; setLoaded(false); setMode('layers'); };
    cv.addEventListener('webglcontextlost', onLost);
    // el lienzo sigue a la caja (la misma proporción que el viewBox del SVG, centrado)
    function layout() {
      const b = box.current, c = canvas.current, g0 = gl.current; if (!b || !c || !g0) return;
      const cw = b.clientWidth, ch = b.clientHeight; if (!cw || !ch) return;
      const s = Math.min(cw / 640, ch / 660), ox = (cw - 640 * s) / 2, oy = (ch - 660 * s) / 2;
      const left = ox + (VIEW.x + PAD) * s, top = oy + (VIEW.y + 20) * s, w = VIEW.w * s, h = VIEW.h * s;
      Object.assign(c.style, { left: `${left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px` });
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      g0.r.resize(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr)));
      drawMesh(lastPose.current);
    }
    const ro = new ResizeObserver(() => layout());
    if (box.current) ro.observe(box.current);
    return () => {
      alive = false; ro.disconnect(); cv.removeEventListener('webglcontextlost', onLost);
      gl.current?.r.dispose(); gl.current = null;
    };
  }, [mode, priority]);

  function drawMesh(p: Pose) {
    const g0 = gl.current; if (!g0) return;
    const c = clip.current;
    const draw: ClipDraw | null = c ? { video: c.video, rect: [CLIP_FRAME.x, CLIP_FRAME.y, CLIP_FRAME.size], mix: c.mix } : null;
    g0.r.draw(boneUniform(boneMatrices(p), g0.u), [VIEW.x, VIEW.y, VIEW.w, VIEW.h], draw);
    // La cara viva (SVG) se va en cuanto hay video, no cuando el fundido termina: si no, se veían las dos.
    if (svg.current) svg.current.style.opacity = showsClip(clip.current) ? '0' : '1';
  }

  // Un gesto nuevo empieza ahora.
  useEffect(() => {
    if (!event) return;
    gest.current = { kind: event.kind, start: performance.now() };
    playClip.current({ kind: 'event', event: event.kind });
    poke.current();
  }, [event]);
  // al cambiar de emoción (no al aparecer), su clip
  const firstMood = useRef(true);
  useEffect(() => {
    if (firstMood.current) { firstMood.current = false; return; }
    playClip.current({ kind: 'mood', mood });
  }, [mood]);
  useEffect(() => { poke.current(); }, [mood, talking, speaking, listening, thinking]);

  useEffect(() => {
    const el = svg.current; if (!el) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cur: Pose = { ...NEUTRAL };
    let raf = 0, last = performance.now(), running = false, onScreen = true;
    const t0 = performance.now() - Math.random() * 20_000; // cada Alma con su propio tiempo
    let blink = nextBlink(performance.now());
    let look: { x: number; y: number; at: number } | null = null;

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height * 0.38;
      const dx = (e.clientX - cx) / 260, dy = (e.clientY - cy) / 260;
      look = { x: Math.max(-1, Math.min(1, dx)), y: Math.max(-1, Math.min(1, dy)), at: performance.now() };
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });

    const apply = (p: Pose) => {
      lastPose.current = p;
      drawMesh(p);
      const G = g.current;
      const [rx, ry] = RIG_PIVOTS.root;
      G.root?.setAttribute('transform', `translate(0 ${p.y.toFixed(2)}) translate(${rx} ${ry}) rotate(${p.rot.toFixed(2)}) scale(${p.sx.toFixed(4)} ${p.sy.toFixed(4)}) translate(${-rx} ${-ry})`);
      G.head?.setAttribute('transform', `translate(${p.headX.toFixed(2)} ${p.headY.toFixed(2)}) ${rot(p.headRot, RIG_PIVOTS.head)}`);
      // El brazo viene hacia ti (escorzo): más de ~40° taparía la cara.
      G.armL?.setAttribute('transform', rot(clampArmL(p.armL), RIG_PIVOTS.armL));
      G.armR?.setAttribute('transform', rot(clampArmR(p.armR), RIG_PIVOTS.armR));
      G.footL?.setAttribute('transform', rot(p.footL, RIG_PIVOTS.footL));
      G.footR?.setAttribute('transform', rot(p.footR, RIG_PIVOTS.footR));
      G.tail?.setAttribute('transform', rot(p.tail, RIG_PIVOTS.tail));
      G.earL?.setAttribute('transform', rot(p.earL, RIG_PIVOTS.earL));
      G.earR?.setAttribute('transform', rot(p.earR, RIG_PIVOTS.earR));
      const gaze = `translate(${(p.gazeX * 7).toFixed(2)} ${(p.gazeY * 5).toFixed(2)})`;
      G.gazeL?.setAttribute('transform', gaze); G.gazeR?.setAttribute('transform', gaze);
      for (const side of ['L', 'R'] as const) {
        const e = RIG_EYES[side];
        const lid = lidPaths(e.rim, side === 'L' ? p.openL : p.openR, p.arch, e.outer);
        const low = lowLidPath(e.rim, p.low);
        G[`lid${side}`]?.setAttribute('d', [lid.lid, low].filter(Boolean).join(' ') || 'M0 0');
        G[`lash${side}`]?.setAttribute('d', lid.lash);
        G[`lashS${side}`]?.setAttribute('d', lid.lash);
        G[`flick${side}`]?.setAttribute('d', lid.flick);
      }
      G.browL?.setAttribute('d', browPath(RIG_BROWS.L, p.browL, p.browIn));
      G.browR?.setAttribute('d', browPath(RIG_BROWS.R, p.browR, p.browIn));
      const m = mouthShape(p.mouthOpen, p.mouthSmile, p.mouthW, RIG_MOUTH.w);
      G.mouthLine?.setAttribute('d', m.line);
      G.mouthFill?.setAttribute('d', m.fill);
      G.mouthClip?.setAttribute('d', m.fill || 'M0 0');
      if (G.tongue) { G.tongue.setAttribute('cx', (m.w * 0.12).toFixed(1)); G.tongue.setAttribute('cy', (m.cy0 + m.depth * 0.9).toFixed(1)); G.tongue.setAttribute('rx', (m.w * 0.6).toFixed(1)); G.tongue.setAttribute('ry', (m.depth * 0.42).toFixed(1)); }
      if (G.teeth) { G.teeth.setAttribute('y', (m.cy0 - 3).toFixed(1)); G.teeth.setAttribute('height', (p.mouthOpen > 0.25 && p.mouthSmile > 0.2 ? 4.2 : 0).toFixed(1)); }
      G.blush?.setAttribute('opacity', Math.max(0, Math.min(1, p.blush)).toFixed(3));
      G.heart?.setAttribute('opacity', Math.max(0, Math.min(1, p.heart)).toFixed(3));
      const sp = Math.max(0, Math.min(1, p.sparkle));
      G.sparkle?.setAttribute('opacity', (0.35 + 0.65 * sp).toFixed(3));
      G.sparkle?.setAttribute('transform', `translate(${RIG_PIVOTS.sparkle[0]} ${RIG_PIVOTS.sparkle[1]}) scale(${(0.9 + 0.2 * sp).toFixed(3)}) translate(${-RIG_PIVOTS.sparkle[0]} ${-RIG_PIVOTS.sparkle[1]})`);
    };

    const cache = videos.current;
    playClip.current = (t) => {
      const P = props.current;
      if (!gl.current || clip.current || clipBlocked({ ...P, still }) || document.hidden) return;
      const f = clipFor(t); if (!f) return;
      let v = videos.current.get(f.id);
      if (!v) {
        v = document.createElement('video');
        v.muted = true; v.defaultMuted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v.src = f.src;
        videos.current.set(f.id, v);
      }
      const video = v;
      video.currentTime = 0;
      // empieza a verse cuando de verdad está corriendo (si el teléfono no deja reproducir, sigue el muñeco)
      video.play().then(() => { if (!clip.current) { clip.current = { phase: 'in', mix: 0, video }; start(); } }).catch(() => {});
    };

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const P = props.current;
      if (clip.current) {
        const c = clip.current, v = c.video;
        const remaining = Number.isFinite(v.duration) ? v.duration - v.currentTime : 1;
        const next = stepClip(c, dt, v.ended ? 0 : remaining, clipBlocked(P));
        if (next) clip.current = { ...next, video: v }; else { clip.current = null; v.pause(); }
      }
      if (now >= blink.at + 400) blink = nextBlink(now);
      let gk: AlmaEvent | null = null, gp: number | undefined;
      if (gest.current) { gp = (now - gest.current.start) / GESTURE_MS[gest.current.kind]; gk = gest.current.kind; if (gp >= 1) gest.current = null; }
      const lookNow = look && now - look.at < 2500 ? look : null;
      // Mientras se ve el video, los vectores se congelan en su pose (ni respira, ni flota, ni hace el gesto
      // por debajo): el movimiento lo lleva el clip y nada se mueve detrás de él.
      const onClip = showsClip(clip.current);
      const quiet = still || onClip;
      const target = frame({
        t: (now - t0) / 1000, mood: P.mood, speaking: P.speaking, level: P.speaking && !onClip ? voiceLevel() : null, talking: P.talking, listening: P.listening, thinking: P.thinking,
        listenSide: P.listenSide, gestureKind: onClip ? null : gk, gestureP: onClip ? undefined : gp, look: onClip ? null : lookNow,
        blink: quiet ? 0 : blinkAmount(now - blink.at, blink.double), still: quiet,
      });
      // una vuelta completa (spin) no se desenrolla al terminar: el giro se toma por el camino corto
      while (target.rot - cur.rot > 180) cur.rot += 360;
      while (cur.rot - target.rot > 180) cur.rot -= 360;
      for (const k of KEYS) {
        const kk = FAST.has(k) ? 32 : MID.has(k) ? 16 : 9;
        cur[k] += (target[k] - cur[k]) * (quiet ? 1 : 1 - Math.exp(-dt * kk));
      }
      apply(cur);
      if (still) { running = false; return; }
      raf = requestAnimationFrame(step);
    };
    const start = () => { if (running || !onScreen || document.hidden) return; running = true; last = performance.now(); raf = requestAnimationFrame(step); };
    const stop = () => { running = false; cancelAnimationFrame(raf); };
    poke.current = () => { if (still) { running = false; start(); } };
    const io = new IntersectionObserver(([en]) => { onScreen = Boolean(en?.isIntersecting); if (onScreen) start(); else stop(); });
    io.observe(el);
    const vis = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', vis);
    start();
    return () => { stop(); playClip.current = () => {}; clip.current = null; for (const v of cache.values()) { v.pause(); v.removeAttribute('src'); v.load(); } cache.clear(); io.disconnect(); document.removeEventListener('visibilitychange', vis); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerdown', onMove); poke.current = () => {}; };
  }, []);

  const im = (k: RigLayer) => {
    const [x, y, w, h] = RIG_BOXES[k];
    return <image href={img(k)} x={x} y={y} width={w} height={h} preserveAspectRatio="none" />;
  };
  const eye = (side: 'L' | 'R') => {
    const e = RIG_EYES[side];
    const [ox, oy, orx, ory] = e.open, [cx, cy, rx, ry] = e.rim;
    return (
      <g>
        <clipPath id={`${uid}o${side}`}><ellipse cx={ox} cy={oy} rx={orx} ry={ory} /></clipPath>
        <clipPath id={`${uid}r${side}`}><ellipse cx={cx} cy={cy} rx={rx + 2} ry={ry + 2} /></clipPath>
        {/* El párpado es piel de verdad (del render), recortada por su borde: arriba al parpadear, abajo al sonreír. */}
        <clipPath id={`${uid}l${side}`}><path ref={set(`lid${side}`)} d="M0 0" /></clipPath>
        <g clipPath={`url(#${uid}o${side})`}><g ref={set(`gaze${side}`)}>{im(side === 'L' ? 'eyeL' : 'eyeR')}</g></g>
        <g clipPath={`url(#${uid}l${side})`}>{im(side === 'L' ? 'lidL' : 'lidR')}</g>
        <g clipPath={`url(#${uid}r${side})`}>
          {/* sombra suave del párpado sobre el ojo y la línea de pestañas */}
          <path ref={set(`lashS${side}`)} fill="none" stroke="#5a2e2a" strokeOpacity="0.18" strokeWidth="9" strokeLinecap="round" />
          <path ref={set(`lash${side}`)} fill="none" stroke="#2f1c19" strokeWidth="3.4" strokeLinecap="round" />
        </g>
        <path ref={set(`flick${side}`)} fill="none" stroke="#2f1c19" strokeWidth="2.4" strokeLinecap="round" />
      </g>
    );
  };

  // con malla, el cuerpo lo dibuja el lienzo; el SVG solo pone encima la cara viva (ojos, cejas, boca, rubor) y los destellos
  const part = (k: RigLayer) => (mode === 'layers' ? im(k) : null);
  return (
    <div ref={box} aria-hidden="true" className="relative h-full w-full select-none"
      style={{ opacity: loaded ? 1 : 0, transition: 'opacity 240ms var(--ease-out-strong, ease-out)' }}>
    {mode === 'mesh' && <canvas ref={canvas} className="absolute" />}
    <svg ref={svg} viewBox={`${-PAD} -20 640 660`} width="100%" height="100%" overflow="visible" focusable="false" className="absolute inset-0">
      <defs>
        <radialGradient id={`${uid}blush`}><stop offset="0" stopColor="#ff6f86" stopOpacity="0.55" /><stop offset="1" stopColor="#ff6f86" stopOpacity="0" /></radialGradient>
        <radialGradient id={`${uid}heart`}><stop offset="0" stopColor="#c9a6ff" stopOpacity="0.95" /><stop offset="0.45" stopColor="#9b6bff" stopOpacity="0.45" /><stop offset="1" stopColor="#9b6bff" stopOpacity="0" /></radialGradient>
        <clipPath id={`${uid}mouth`}><path ref={set('mouthClip')} /></clipPath>
      </defs>
      <g ref={set('root')}>
        <g ref={set('tail')}>{part('tail')}</g>
        {part('body')}
        <ellipse ref={set('heart')} cx={RIG_HEART[0]} cy={RIG_HEART[1]} rx="38" ry="34" fill={`url(#${uid}heart)`} style={{ mixBlendMode: 'screen' }} />
        <g ref={set('footL')}>{part('footL')}</g>
        <g ref={set('footR')}>{part('footR')}</g>
        <g ref={set('armR')}>{part('armR')}</g>
        <g ref={set('head')}>
          {part('head')}
          <g ref={set('blush')} opacity="0">
            {RIG_CHEEKS.map(([x, y, w, h], i) => <ellipse key={i} cx={x} cy={y} rx={w} ry={h} fill={`url(#${uid}blush)`} />)}
          </g>
          {eye('L')}{eye('R')}
          <path ref={set('browL')} fill="none" stroke="#5b382a" strokeWidth="6.5" strokeLinecap="round" />
          <path ref={set('browR')} fill="none" stroke="#5b382a" strokeWidth="6" strokeLinecap="round" />
          <g transform={`translate(${RIG_MOUTH.cx} ${RIG_MOUTH.cy}) rotate(${RIG_MOUTH.rot})`}>
            <path ref={set('mouthFill')} fill="#7c1f2c" stroke="#6a1a25" strokeWidth="1.2" strokeLinejoin="round" />
            <g clipPath={`url(#${uid}mouth)`}>
              <ellipse ref={set('tongue')} fill="#e5717f" />
              <rect ref={set('teeth')} x="-30" width="60" height="0" fill="#fff4f0" />
            </g>
            <path ref={set('mouthLine')} fill="none" stroke="#7a2e33" strokeWidth="2.6" strokeLinecap="round" />
          </g>
          <g ref={set('earL')}>{part('earL')}</g>
          <g ref={set('earR')}>{part('earR')}</g>
        </g>
        <g ref={set('armL')}>{part('armL')}</g>
        <g ref={set('sparkle')}>{im('sparkle')}</g>
      </g>
    </svg>
    </div>
  );
}
