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
