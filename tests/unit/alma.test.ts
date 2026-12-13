import { describe, expect, it } from 'vitest';
import { almaMood } from '@/lib/alma';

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
