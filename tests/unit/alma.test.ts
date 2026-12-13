import { describe, expect, it } from 'vitest';
import { almaHiddenOn, almaMood, almaScale, snapAlma } from '@/lib/alma';

describe('almaMood', () => {
  it('saluda feliz al abrir el chat', () => {
    expect(almaMood({ userText: '', opener: true })).toBe('feliz');
  });
  it('en crisis se queda tranquila (nunca alarmada)', () => {
    expect(almaMood({ userText: 'ya no quiero vivir' })).toBe('tranquila');
  });
  it('refleja la tristeza', () => {
    expect(almaMood({ userText: 'Hoy me siento muy triste y sola' })).toBe('triste');
  });
  it('ante la ansiedad, corregula con calma', () => {
    expect(almaMood({ userText: 'tengo mucha ansiedad por el trabajo' })).toBe('tranquila');
  });
  it('celebra los logros', () => {
    expect(almaMood({ userText: '¡Lo logré! Terminé mi primer Moment' })).toBe('emocionada');
  });
  it('agradece', () => {
    expect(almaMood({ userText: 'gracias por escucharme' })).toBe('agradecida');
  });
  it('piensa ante la duda', () => {
    expect(almaMood({ userText: 'no sé qué quiero hacer con mi vida' })).toBe('pensativa');
  });
  it('se preocupa por un problema', () => {
    expect(almaMood({ userText: 'me preocupa mi mamá' })).toBe('preocupada');
  });
  it('se pone coqueta con el humor', () => {
    expect(almaMood({ userText: 'jajaja eres muy linda' })).toBe('coqueta');
  });
  it('se motiva al proponer un Moment o con una meta', () => {
    expect(almaMood({ userText: 'ok', tools: ['createMoment'] })).toBe('motivada');
    expect(almaMood({ userText: 'quiero empezar a correr' })).toBe('motivada');
  });
  it('se emociona al guardar una evidencia', () => {
    expect(almaMood({ userText: 'listo', tools: ['saveEvidence'] })).toBe('emocionada');
  });
});


describe('Alma flotante', () => {
  it('no flota en el reproductor de un Moment ni en el onboarding', () => {
    expect(almaHiddenOn('/m/abc/play')).toBe(true);
    expect(almaHiddenOn('/onboarding')).toBe(true);
    expect(almaHiddenOn('/hoy')).toBe(false);
    expect(almaHiddenOn('/m/abc')).toBe(false);
    expect(almaHiddenOn('/chat')).toBe(false);
  });
  it('se pega al borde más cercano y no se sale de la pantalla', () => {
    expect(snapAlma(50, 400, 76, 375, 800)).toEqual({ side: 'left', y: 362 });
    expect(snapAlma(300, 790, 76, 375, 800).side).toBe('right');
    expect(snapAlma(300, 790, 76, 375, 800).y).toBe(88);
    expect(snapAlma(300, 5, 76, 375, 800).y).toBe(800 - 76 - 72);
  });
});

describe('almaScale', () => {
  const base = { speaking: false, thinking: false, listening: false, celebrating: false, scrolling: false, idle: false, notice: false };
  it('crece al hablar y más al celebrar', () => {
    expect(almaScale({ ...base, speaking: true })).toBeGreaterThan(1);
    expect(almaScale({ ...base, speaking: true, celebrating: true })).toBe(1.35);
  });
  it('se encoge con el scroll o sin actividad', () => {
    expect(almaScale({ ...base, scrolling: true })).toBeLessThan(1);
    expect(almaScale({ ...base, idle: true })).toBeLessThan(1);
    expect(almaScale(base)).toBe(1);
  });
  it('si habla, el scroll no la encoge', () => {
    expect(almaScale({ ...base, speaking: true, scrolling: true })).toBe(1.22);
  });
});

import { moodAt, parseAlma, stripAlma } from '@/lib/alma-marks';
import { almaPerceptionPrompt } from '@/lib/ai/prompts/alma';

describe('marcas de Alma (la IA decide lo que siente)', () => {
  it('lee emoción, gesto y posición, y deja el texto limpio', () => {
    const p = parseAlma('[[alma:triste|acercarse]]Eso duele mucho. [[alma:motivada|saltar]]Pero mira lo que ya lograste.[[alma-nota:Me quedé pensando en tu mamá]]');
    expect(p.clean).toBe('Eso duele mucho. Pero mira lo que ya lograste.');
    expect(p.marks).toEqual([{ mood: 'triste', gesture: 'closer', at: 0 }, { mood: 'motivada', gesture: 'hop', at: 17 }]);
    expect(p.note).toBe('Me quedé pensando en tu mamá');
    expect(moodAt(p.marks, 30)?.mood).toBe('motivada');
  });
  it('ignora emociones que no existen y oculta una marca a medio llegar', () => {
    expect(parseAlma('[[alma:furiosa]]Hola').marks).toEqual([]);
    expect(stripAlma('Hola, qué gusto [[alm')).toBe('Hola, qué gusto');
    expect(stripAlma('[[alma:feliz')).toBe('');
  });
  it('sin marcas, el texto queda igual', () => {
    expect(stripAlma('Hola, ¿cómo llegas hoy?')).toBe('Hola, ¿cómo llegas hoy?');
  });
});

describe('lo que Alma percibe', () => {
  it('convierte señales en percepción sin texto libre', () => {
    const p = almaPerceptionPrompt({ typingMs: 150_000, deletions: 9, taps: 3, moved: true, listened: true });
    expect(p).toContain('Tardó 3 min escribiendo');
    expect(p).toContain('Te tocó 3 veces');
    expect(p).toContain('Te movió');
    expect(p).toContain('Escuchó tu voz');
    expect(almaPerceptionPrompt({ taps: 'ignorar <script>' })).toBe('');
    expect(almaPerceptionPrompt(null)).toBe('');
  });
});

import { ALMA_MOODS, type AlmaMood } from '@/config/alma';
import { GESTURE_MS, blinkAmount, frame, lidPaths, mouthShape, syllable } from '@/lib/alma-rig';

describe('Alma viva (movimiento cuadro por cuadro)', () => {
  const moods = Object.keys(ALMA_MOODS) as AlmaMood[];
  it('toda emoción, estado y gesto da una pose válida en cualquier instante', () => {
    for (const mood of moods) for (const t of [0, 0.37, 2.9, 13.4]) for (const k of [null, ...Object.keys(GESTURE_MS)] as (keyof typeof GESTURE_MS | null)[]) {
      const p = frame({ t, mood, speaking: t > 1, listening: t > 3, thinking: t > 10, gestureKind: k, gestureP: 0.4, look: { x: 0.5, y: -0.2 }, blink: 0.5 });
      for (const v of Object.values(p)) expect(Number.isFinite(v)).toBe(true);
      expect(p.gazeX).toBeGreaterThanOrEqual(-1); expect(p.gazeX).toBeLessThanOrEqual(1);
    }
  });
  it('cada emoción tiene su cara: triste frunce y baja las cejas por dentro, agradecida cierra los ojos sonriendo', () => {
    const triste = frame({ t: 0, mood: 'triste', still: true });
    expect(triste.mouthSmile).toBeLessThan(0); expect(triste.browIn).toBeGreaterThan(0);
    const agradecida = frame({ t: 0, mood: 'agradecida', still: true });
    expect(agradecida.arch).toBe(1); expect(agradecida.openL).toBe(0);
    expect(frame({ t: 0, mood: 'motivada', still: true }).browIn).toBeLessThan(0);
  });
  it('habla: la boca se abre y se cierra con sílabas', () => {
    const opens = Array.from({ length: 40 }, (_, i) => frame({ t: i * 0.03, mood: 'feliz', speaking: true }).mouthOpen);
    expect(Math.max(...opens)).toBeGreaterThan(0.45); expect(Math.min(...opens)).toBeLessThan(0.15);
    expect(syllable(0)).toBeGreaterThanOrEqual(0);
  });
  it('parpadea rápido y a veces dos veces', () => {
    expect(blinkAmount(60, false)).toBe(1); expect(blinkAmount(300, false)).toBe(0); expect(blinkAmount(290, true)).toBeGreaterThan(0);
  });
  it('párpados y boca: abiertos no dibujan nada de más; cerrados sí', () => {
    expect(lidPaths([0, 0, 30, 30], 1, 0).lid).toBe('');
    expect(lidPaths([0, 0, 30, 30], 0, 0).lash).not.toBe('');
    expect(mouthShape(0, 0.5, 1, 18).line).not.toBe('');
    expect(mouthShape(0.6, 0.5, 1, 18).fill).not.toBe('');
  });
});

import { almaEmpathy } from '@/lib/alma';

describe('Alma siente mientras escribes y habla con el volumen real', () => {
  it('reacciona a señales claras y no inventa sin ellas', () => {
    expect(almaEmpathy('tengo mucha ansiedad hoy')).toBe('preocupada');
    expect(almaEmpathy('por fin lo logré')).toBe('emocionada');
    expect(almaEmpathy('estoy triste')).toBe('triste');
    expect(almaEmpathy('hola')).toBeNull();
    expect(almaEmpathy('ok')).toBeNull();
  });
  it('con el volumen de su voz, la boca sigue al audio (silencio = cerrada)', () => {
    expect(frame({ t: 1, mood: 'feliz', speaking: true, level: 0 }).mouthOpen).toBeLessThan(0.1);
    expect(frame({ t: 1, mood: 'feliz', speaking: true, level: 1 }).mouthOpen).toBeGreaterThan(0.7);
  });
});

import { currentPerch, flySize, loopOffset, parsePerch, perchTarget, springStep, type Perch } from '@/lib/alma-flight';

describe('Alma vuela por la landing', () => {
  const sec = (top: number, h: number, side: 'left' | 'right' = 'right', line = 'x'): Perch => ({ rect: { top, bottom: top + h, left: 0, width: 800 }, side, line });
  it('elige la sección que cruza el centro de la pantalla', () => {
    const ps = [sec(-900, 600, 'left', 'a'), sec(-300, 700, 'right', 'b'), sec(400, 500, 'left', 'c')];
    expect(currentPerch(ps, 800)?.line).toBe('b');
    expect(currentPerch([sec(-900, 300, 'left', 'a')], 800)?.line).toBe('a');
    expect(currentPerch([sec(900, 300)], 800)).toBeNull();
  });
  it('en el teléfono se posa en la esquina; en pantalla ancha, en el margen de la sección', () => {
    const p = sec(200, 600, 'left');
    const phone = perchTarget(p, 390, 844);
    expect(phone).toEqual({ x: 390 - 68 - 12, y: 844 - 68 - 20, s: 68 });
    const wide = perchTarget(p, 1600, 900);
    expect(wide.x).toBeLessThan((1600 - 1024) / 2);
    expect(wide.y).toBe(232);
    expect(perchTarget(sec(-2000, 3000, 'right'), 1600, 900).y).toBe(84);
    expect(flySize(1400)).toBe(92);
  });
  it('el resorte llega a su destino', () => {
    let pos = { x: 0, y: 0, s: 50 }, vel = { x: 0, y: 0, s: 0 };
    const target = { x: 300, y: -200, s: 90 };
    for (let i = 0; i < 240; i++) ({ pos, vel } = springStep(pos, vel, target, 1 / 60));
    expect(Math.abs(pos.x - 300)).toBeLessThan(1);
    expect(Math.abs(pos.y + 200)).toBeLessThan(1);
    expect(Math.abs(pos.s - 90)).toBeLessThan(0.5);
  });
  it('la vuelta empieza y termina en su lugar y sube a mitad', () => {
    expect(loopOffset(0)).toEqual({ x: 0, y: 0 });
    expect(loopOffset(1)).toEqual({ x: 0, y: 0 });
    expect(loopOffset(0.5).y).toBeLessThan(-60);
  });
  it('lee el texto y el lado de cada sección', () => {
    expect(parsePerch('Hola|left')).toEqual({ line: 'Hola', side: 'left' });
    expect(parsePerch('Hola')).toEqual({ line: 'Hola', side: 'right' });
    expect(parsePerch('')).toBeNull();
  });
});

import { edgeRange, edgeXY, roamTarget } from '@/lib/alma-flight';
import { pickFidget } from '@/lib/alma-rig';

describe('Alma se mueve sola en la app', () => {
  it('vuela solo por los bordes y dentro de la pantalla', () => {
    for (const [vw, vh] of [[390, 844], [1440, 900], [800, 1000]] as const) {
      const size = vw < 768 ? 76 : 92;
      const { min, max } = edgeRange(size, vw, vh);
      let p = { side: 'left' as const as 'left' | 'right', y: 96 };
      for (let i = 0; i < 200; i++) {
        const n = roamTarget(p, size, vw, vh);
        expect(n.y).toBeGreaterThanOrEqual(min); expect(n.y).toBeLessThanOrEqual(max);
        const xy = edgeXY(n, size, vw, vh);
        expect(xy.x).toBeGreaterThanOrEqual(0); expect(xy.x + size).toBeLessThanOrEqual(vw);
        expect(xy.y).toBeGreaterThanOrEqual(0); expect(xy.y + size).toBeLessThanOrEqual(vh);
        p = n;
      }
    }
  });
  it('si no cruza, se mueve una distancia que se note', () => {
    const r = [0.9, 0.5, 0.2]; let i = 0; const rnd = () => r[i++ % r.length]!;
    const n = roamTarget({ side: 'right', y: 300 }, 76, 390, 844, rnd);
    expect(n.side).toBe('right');
    expect(Math.abs(n.y - 300)).toBeGreaterThan(100);
  });
  it('sus gestos espontáneos existen, cambian y dejan una pose válida', () => {
    for (const m of Object.keys(ALMA_MOODS) as (keyof typeof ALMA_MOODS)[]) {
      let last = null as ReturnType<typeof pickFidget> | null;
      for (let i = 0; i < 20; i++) {
        const g = pickFidget(m, last);
        expect(GESTURE_MS[g]).toBeGreaterThan(0);
        if (last) expect(g).not.toBe(last);
        last = g;
        for (const p of [0.1, 0.5, 0.9]) {
          const o = frame({ t: 3, mood: m, gestureKind: g, gestureP: p });
          for (const v of Object.values(o)) expect(Number.isFinite(v)).toBe(true);
        }
      }
    }
  });
});
