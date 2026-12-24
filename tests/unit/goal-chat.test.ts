import { describe, expect, it } from 'vitest';
import { GOAL_MAX_USER_MESSAGES, goalChatPhase, parseAmount, planByRules, goalDraftLoginHref, type LandingMessage } from '@/lib/goal-chat';

const user = (text: string): LandingMessage => ({ role: 'user', text });
const soi = (text: string): LandingMessage => ({ role: 'assistant', text });

describe('el número que dijo', () => {
  it('entiende cómo escribe la gente de verdad', () => {
    expect(parseAmount('quiero ahorrar 24 mil')).toBe(24000);
    expect(parseAmount('24,000 pesos')).toBe(24000);
    expect(parseAmount('24.000 pesos')).toBe(24000);
    expect(parseAmount('50k')).toBe(50000);
    expect(parseAmount('1 millón')).toBe(1000000);
    expect(parseAmount('leer 12 libros')).toBe(12);
    expect(parseAmount('bajar 7.5 kilos')).toBe(7.5);
  });

  it('sin número no inventa uno', () => {
    // Adivinar la cifra sería ponerle a alguien una meta que no eligió.
    expect(parseAmount('quiero ahorrar')).toBeNull();
    expect(parseAmount('bastante dinero')).toBeNull();
    expect(parseAmount('0 pesos')).toBeNull();
  });
});

describe('cuándo arma el plan', () => {
  it('pregunta mientras no tenga el número', () => {
    expect(goalChatPhase([user('quiero ahorrar')])).toBe('ask');
    expect(goalChatPhase([user('quiero ahorrar'), soi('¿Cuánto?'), user('no sé, bastante')])).toBe('ask');
  });

  it('con el número y algo de contexto, arma', () => {
    expect(goalChatPhase([user('quiero ahorrar'), soi('¿Cuánto?'), user('24 mil en el año')])).toBe('design');
  });

  it('no interroga a quien ya contestó tres veces', () => {
    const many = Array.from({ length: GOAL_MAX_USER_MESSAGES }, (_, i) => user(`respuesta ${i}`));
    expect(goalChatPhase(many)).toBe('design');
  });

  it('si pide que sea ya, obedece', () => {
    expect(goalChatPhase([user('quiero leer más'), soi('¿Cuántos libros?'), user('hazlo ya')])).toBe('design');
  });

  it('sin mensajes, pregunta', () => {
    expect(goalChatPhase([])).toBe('ask');
  });
});

describe('el plan por reglas (cuando la IA no responde)', () => {
  const facts = { want: 'Quiero ahorrar', target: 24000, start: 0, unit: 'pesos', why: 'Para el enganche de mi casa' };

  it('tiene lo que hace que una meta se cumpla: número, fecha y el paso de la semana', () => {
    const p = planByRules(facts, '2026-12-24');
    expect(p.title).toContain('24,000 pesos');
    expect(p.dueOn).toBe('2027-12-31');
    expect(p.weekly).toMatch(/pesos por semana/);
    expect(p.milestones.length).toBeGreaterThan(0);
    expect(p.actions.length).toBeGreaterThan(0);
  });

  it('nunca deja sin «para qué», aunque no lo haya dicho', () => {
    expect(planByRules({ ...facts, why: '' }, '2026-12-24').why).not.toBe('');
  });

  it('sin número usa uno mínimo en vez de romperse', () => {
    const p = planByRules({ ...facts, target: null, unit: '' }, '2026-12-24');
    expect(p.target).toBe(12);
    expect(p.unit).toBe('veces');
  });
});

describe('el borrador lleva a entrar y volver', () => {
  it('el destino después de entrar es su borrador', () => {
    expect(goalDraftLoginHref('abc-123')).toBe('/login?next=%2Fmetas%2Fborrador%2Fabc-123');
  });
});
