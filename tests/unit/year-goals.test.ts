import { describe, it, expect } from 'vitest';
import {
  MAX_GOALS, breakdown, breakdownLabel, checkpoints, daysInYear, daysLeftInYear,
  expectedSoFar, fmt, goalsByRules, metricLabel, readGoals, targetYear, type Metric,
} from '@/lib/year-goals';

const ahorrar: Metric = { kind: 'amount', target: 24_000, unit: 'pesos', period: 'year' };
const leer: Metric = { kind: 'count', target: 12, unit: 'libros', period: 'year' };
const ejercicio: Metric = { kind: 'count', target: 3, unit: 'sesiones', period: 'week' };

describe('el año que toca planear', () => {
  it('en noviembre y diciembre ya es el que entra: ahí está el momentum', () => {
    expect(targetYear('2026-12-23')).toBe(2027);
    expect(targetYear('2026-11-01')).toBe(2027);
  });
  it('el resto del año es el año en curso', () => {
    expect(targetYear('2027-01-02')).toBe(2027);
    expect(targetYear('2027-10-31')).toBe(2027);
  });
  it('días que quedan del año', () => {
    expect(daysLeftInYear('2026-12-23')).toBe(8);
    expect(daysLeftInYear('2026-12-31')).toBe(0);
  });
  it('años bisiestos', () => {
    expect(daysInYear(2027)).toBe(365);
    expect(daysInYear(2028)).toBe(366);
    expect(daysInYear(2100)).toBe(365);
    expect(daysInYear(2000)).toBe(366);
  });
});

describe('el reparto: lo que vuelve accionable una meta', () => {
  it('ahorrar 24,000 al año son 2,000 al mes', () => {
    const b = breakdown(ahorrar);
    expect(b.perMonth).toBe(2000);
    expect(Math.round(b.perWeek)).toBe(460);
    expect(Math.round(b.perDay)).toBe(66);
  });
  it('12 libros al año es 1 al mes', () => {
    expect(breakdown(leer).perMonth).toBe(1);
  });
  it('una meta semanal se proyecta al año', () => {
    const b = breakdown(ejercicio);
    expect(b.perWeek).toBe(3);
    expect(Math.round(b.perYear)).toBe(157);
    expect(Math.round(b.perMonth)).toBe(13);
  });
  it('la etiqueta de una meta semanal habla en semanas, no en meses', () => {
    expect(breakdownLabel(ejercicio)).toBe('3 sesiones a la semana · 157 en el año');
    expect(breakdownLabel(ahorrar)).toBe('2,000 pesos al mes · 460 a la semana');
  });
  it('la meta completa en una línea', () => {
    expect(metricLabel(ahorrar)).toBe('24,000 pesos en el año');
    expect(metricLabel(ejercicio)).toBe('3 sesiones a la semana');
  });
  it('los números se leen como en México', () => {
    expect(fmt(24_000)).toBe('24,000');
    expect(fmt(3)).toBe('3');
    expect(fmt(0.5)).toBe('0.5');
  });
});

describe('puntos de control: el número que deberías llevar', () => {
  it('cuatro, uno por trimestre, acumulados por días transcurridos', () => {
    const cp = checkpoints(ahorrar, 2027);
    expect(cp).toHaveLength(4);
    expect(cp.map((c) => c.on)).toEqual(['2027-03-31', '2027-06-30', '2027-09-30', '2027-12-31']);
    // 90 de 365 días del año → no es un cuarto exacto, y por eso se reparte por días.
    expect(Math.round(cp[0]!.cumulative)).toBe(5918);
    expect(Math.round(cp[3]!.cumulative)).toBe(24_000);
  });
  it('el último punto de control siempre cierra en la meta completa', () => {
    for (const m of [ahorrar, leer, ejercicio]) {
      const cp = checkpoints(m, 2027);
      expect(Math.round(cp[3]!.cumulative)).toBe(Math.round(breakdown(m).perYear));
    }
  });
  it('la etiqueta dice cuándo y cuánto', () => {
    expect(checkpoints(leer, 2027)[0]!.label).toBe('Al terminar marzo: 3 libros');
  });
  it('a mitad de año debería llevar la mitad', () => {
    // El 2 de julio es el día 183 de 365: la mitad exacta del año, no la mitad del dinero redondeada.
    const mitad = expectedSoFar(ahorrar, 2027, '2027-07-02');
    expect(Math.round(mitad)).toBe(12_033);
  });
  it('antes de empezar el año, nada; al terminarlo, todo', () => {
    expect(expectedSoFar(ahorrar, 2027, '2026-12-31')).toBe(0);
    expect(Math.round(expectedSoFar(ahorrar, 2027, '2027-12-31'))).toBe(24_000);
  });
});

describe('respaldo por reglas: nunca deja a la persona sin nada', () => {
  it('arma metas medibles y completas sin IA', () => {
    const [dinero, salud] = goalsByRules([
      { area: 'dinero', title: 'Ahorrar para mi depa' },
      { area: 'salud', title: 'Moverme' },
    ], 2027);
    expect(dinero!.metric).toMatchObject({ kind: 'amount', unit: 'pesos', period: 'year' });
    expect(dinero!.weekly).toMatch(/^Esta semana: /);
    expect(salud!.metric.period).toBe('week');
    expect(salud!.tiny).toMatch(/2 minutos/);
  });
  it('nunca más de tres: más metas a la vez es la causa de no cumplir ninguna', () => {
    const many = goalsByRules(
      Array.from({ length: 6 }, () => ({ area: 'salud' as const, title: 'Entrenar' })), 2027);
    expect(many).toHaveLength(MAX_GOALS);
  });
  it('un título vacío no rompe la meta', () => {
    expect(goalsByRules([{ area: 'proposito', title: '   ' }], 2027)[0]!.title).toContain('2027');
  });
});

describe('leer lo guardado', () => {
  it('lo válido vuelve tal cual', () => {
    const goals = goalsByRules([{ area: 'dinero', title: 'Ahorrar' }], 2027);
    expect(readGoals(goals)).toHaveLength(1);
  });
  it('lo roto o de otra versión es como si no hubiera', () => {
    expect(readGoals(null)).toBeNull();
    expect(readGoals([])).toBeNull();
    expect(readGoals([{ area: 'inventada', title: 'x' }])).toBeNull();
    const valida = goalsByRules([{ area: 'dinero', title: 'Ahorrar' }], 2027)[0]!;
    expect(readGoals([{ ...valida, metric: { kind: 'amount', target: -5, unit: 'pesos', period: 'year' } }])).toBeNull();
  });
});
