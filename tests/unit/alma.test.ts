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
