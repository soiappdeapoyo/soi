import { describe, it, expect } from 'vitest';
import { NewGoalSchema, applyDelta, dayMonth, daysLate, daysLeft, defaultDueOn, expectedValue, fmt, goalLine, isGoalSeason, mondayOf, monthlyMilestones, nextMilestone, pace, perWeek, progress, progressProof, projection, remaining, remainingLabel, seasonYear, stepsDueToday, weeksKept } from '@/lib/goals';

/** Ahorrar: sube de 0 a 24,000 durante 2027. */
const ahorro = { start_value: 0, current_value: 0, target_value: 24_000, starts_on: '2027-01-01', due_on: '2027-12-31', unit: 'pesos' };
/** Bajar una deuda: va hacia abajo, de 50,000 a 0. */
const deuda = { start_value: 50_000, current_value: 50_000, target_value: 0, starts_on: '2027-01-01', due_on: '2027-12-31', unit: 'pesos' };

describe('avance: direccional, sirve para subir y para bajar', () => {
  it('una meta que sube', () => {
    expect(progress({ ...ahorro, current_value: 6_000 })).toBe(0.25);
    expect(progress({ ...ahorro, current_value: 24_000 })).toBe(1);
  });
  it('una meta que baja cuenta igual de bien', () => {
    expect(progress({ ...deuda, current_value: 20_000 })).toBe(0.6);
    expect(progress({ ...deuda, current_value: 0 })).toBe(1);
  });
  it('nunca sale de 0–1 aunque se pase o retroceda', () => {
    expect(progress({ ...ahorro, current_value: 30_000 })).toBe(1);
    expect(progress({ ...ahorro, current_value: -500 })).toBe(0);
  });
  it('lo que falta siempre es positivo, vaya hacia donde vaya', () => {
    expect(remaining({ ...ahorro, current_value: 6_000 })).toBe(18_000);
    expect(remaining({ ...deuda, current_value: 20_000 })).toBe(20_000);
  });
});

describe('ritmo: si va al día, adelantada o atrasada', () => {
  it('a mitad de año debería llevar la mitad', () => {
    // El 2 de julio es el día 182 de 364 desde el 1 de enero: la mitad del camino.
    expect(Math.round(expectedValue(ahorro, '2027-07-02'))).toBe(12_000);
  });
  it('al día, atrasada y adelantada', () => {
    expect(pace({ ...ahorro, current_value: 12_000 }, '2027-07-02').status).toBe('al dia');
    expect(pace({ ...ahorro, current_value: 4_000 }, '2027-07-02').status).toBe('atrasada');
    expect(pace({ ...ahorro, current_value: 20_000 }, '2027-07-02').status).toBe('adelantada');
  });
  it('en una meta que baja, ir por debajo es ir adelantada', () => {
    expect(pace({ ...deuda, current_value: 10_000 }, '2027-07-02').status).toBe('adelantada');
    expect(pace({ ...deuda, current_value: 45_000 }, '2027-07-02').status).toBe('atrasada');
  });
  it('una diferencia de redondeo no la llama atrasada', () => {
    expect(pace({ ...ahorro, current_value: 11_900 }, '2027-07-02').status).toBe('al dia');
  });
  it('antes de empezar y después de la fecha límite no se sale del rango', () => {
    expect(expectedValue(ahorro, '2026-12-01')).toBe(0);
    expect(expectedValue(ahorro, '2028-05-01')).toBe(24_000);
  });
});

describe('lo que toca esta semana', () => {
  it('reparte lo que falta entre las semanas que quedan', () => {
    expect(Math.round(perWeek({ ...ahorro, current_value: 0 }, '2027-01-01'))).toBe(462);
    // Si va justo al ritmo, lo que toca por semana no cambia: la mitad del dinero entre la mitad del tiempo.
    expect(Math.round(perWeek({ ...ahorro, current_value: 12_000 }, '2027-07-02'))).toBe(462);
    // Atrasada, el paso semanal sube.
    expect(Math.round(perWeek({ ...ahorro, current_value: 4_000 }, '2027-07-02'))).toBe(769);
  });
  it('si ya llegó, nada', () => {
    expect(perWeek({ ...ahorro, current_value: 24_000 }, '2027-07-02')).toBe(0);
  });
  it('la frase junta lo que falta y el paso de la semana', () => {
    expect(remainingLabel({ ...ahorro, current_value: 6_000 }, '2027-01-01')).toBe('Te faltan 18,000 pesos · 346 pesos por semana');
    expect(remainingLabel({ ...ahorro, current_value: 24_000 }, '2027-01-01')).toBe('Ya llegaste a tu objetivo.');
  });
  it('días que faltan, nunca negativos', () => {
    expect(daysLeft(ahorro, '2027-12-01')).toBe(30);
    expect(daysLeft(ahorro, '2028-01-05')).toBe(0);
  });
});

describe('hitos por mes: lo que vuelve revisable una meta de un año', () => {
  const hitos = monthlyMilestones(ahorro, 'pesos');
  it('uno por mes, hasta 12, y cierra en la fecha límite con el objetivo completo', () => {
    expect(hitos).toHaveLength(12);
    expect(hitos.at(-1)).toMatchObject({ on: '2027-12-31', value: 24_000 });
  });
  it('cada corte es el último día de su mes y va subiendo', () => {
    expect(hitos[0]!.on).toBe('2027-01-31');
    expect(hitos[0]!.value).toBeGreaterThan(0);
    expect(hitos[0]!.value).toBeLessThan(hitos[1]!.value);
  });
  it('el siguiente hito es el primero que no ha vencido', () => {
    expect(nextMilestone(hitos, '2027-02-15')!.on).toBe('2027-02-28');
    expect(nextMilestone(hitos, '2028-01-01')).toBeNull();
  });
});

describe('avances y validación', () => {
  it('un avance nunca se pasa del objetivo ni retrocede del inicio', () => {
    expect(applyDelta({ ...ahorro, current_value: 23_500 }, 2_000)).toBe(24_000);
    expect(applyDelta({ ...ahorro, current_value: 100 }, -5_000)).toBe(0);
    expect(applyDelta({ ...deuda, current_value: 1_000 }, -5_000)).toBe(0);
  });
  it('los números se leen como en México', () => {
    expect(fmt(24_000)).toBe('24,000');
    expect(fmt(-1_500)).toBe('-1,500');
  });
  it('el 31 de diciembre del año que toca planear', () => {
    expect(defaultDueOn('2026-12-24')).toBe('2027-12-31');
    expect(defaultDueOn('2027-03-01')).toBe('2027-12-31');
  });
  const base = {
    domain: 'dinero', title: 'Ahorrar 24,000 pesos', metric_kind: 'number' as const,
    start_value: 0, target_value: 24_000, starts_on: '2027-01-01', due_on: '2027-12-31',
  };
  it('una meta válida pasa y toma sus valores por defecto', () => {
    const g = NewGoalSchema.parse(base);
    expect(g).toMatchObject({ why: '', if_then: null, habit: null, milestones: [] });
  });
  it('los dos CHECK de la tabla se ven antes de llegar a Postgres', () => {
    expect(NewGoalSchema.safeParse({ ...base, target_value: 0 }).success).toBe(false);
    expect(NewGoalSchema.safeParse({ ...base, due_on: '2026-12-31' }).success).toBe(false);
  });
  it('un hábito a medias no pasa', () => {
    expect(NewGoalSchema.safeParse({ ...base, habit: { name: 'Correr' } }).success).toBe(false);
    expect(NewGoalSchema.safeParse({ ...base, habit: { name: 'Correr', tiny: 'Ponerme los tenis', cue: 'Después de desayunar' } }).success).toBe(true);
  });
});

describe('temporada de metas', () => {
  it('va de noviembre a enero: es cuando la gente quiere replantearse el año', () => {
    expect(isGoalSeason('2026-11-01')).toBe(true);
    expect(isGoalSeason('2026-12-24')).toBe(true);
    expect(isGoalSeason('2027-01-31')).toBe(true);
    expect(isGoalSeason('2027-02-01')).toBe(false);
    expect(isGoalSeason('2027-06-15')).toBe(false);
    expect(isGoalSeason('2027-10-31')).toBe(false);
  });

  it('en noviembre y diciembre se habla del año que entra; en enero, del que corre', () => {
    expect(seasonYear('2026-12-24')).toBe(2027);
    expect(seasonYear('2026-11-02')).toBe(2027);
    expect(seasonYear('2027-01-15')).toBe(2027);
    expect(seasonYear('2027-06-15')).toBe(2027);
  });
});

describe('goalLine', () => {
  const ahorro = { start_value: 0, current_value: 6000, target_value: 24000, starts_on: '2027-01-01', due_on: '2027-12-31', unit: 'pesos' };

  it('dice dónde va, si va al día y lo que le toca esta semana', () => {
    const line = goalLine(ahorro, '2027-04-01');
    expect(line).toContain('6,000 de 24,000 pesos');
    expect(line).toContain('esta semana');
  });

  it('una meta que baja también se lee bien', () => {
    const deuda = { start_value: 50000, current_value: 50000, target_value: 0, starts_on: '2027-01-01', due_on: '2027-12-31', unit: 'pesos' };
    expect(goalLine(deuda, '2027-07-01')).toContain('vas atrasada');
  });

  it('al llegar al objetivo deja de hablar de ritmo', () => {
    expect(goalLine({ ...ahorro, current_value: 24000 }, '2027-04-01')).toBe('24,000 pesos · lo lograste');
  });
});

describe('los pasos que tocan hoy', () => {
  const steps = [
    { id: 'a', due_on: '2027-01-05', time: '08:00', status: 'pending' },
    { id: 'b', due_on: '2027-01-05', time: null, status: 'pending' },
    { id: 'c', due_on: '2027-01-03', time: '20:00', status: 'pending' },
    { id: 'd', due_on: '2027-01-05', time: '07:00', status: 'done' },
    { id: 'e', due_on: '2027-01-09', time: '07:00', status: 'pending' },
  ];

  it('solo los pendientes de hoy o antes: lo de mañana no distrae y lo hecho no vuelve', () => {
    expect(stepsDueToday(steps, '2027-01-05').map((s) => s.id)).toEqual(['c', 'a', 'b']);
  });

  it('un paso atrasado se arrastra, no se esconde', () => {
    // Es como los planes se desarman sin que nadie lo note: el paso vence y desaparece de la vista.
    expect(stepsDueToday(steps, '2027-01-07').map((s) => s.id)).toEqual(['c', 'a', 'b']);
  });

  it('los que no tienen hora van al final de su día', () => {
    expect(stepsDueToday(steps, '2027-01-05').at(-1)!.id).toBe('b');
  });

  it('dice cuántos días lleva de atraso', () => {
    expect(daysLate({ due_on: '2027-01-05' }, '2027-01-05')).toBe(0);
    expect(daysLate({ due_on: '2027-01-03' }, '2027-01-05')).toBe(2);
    // Un paso del futuro nunca es «atrasado» aunque se pregunte.
    expect(daysLate({ due_on: '2027-01-09' }, '2027-01-05')).toBe(0);
  });

  it('nada que hacer hoy es una lista vacía, no un error', () => {
    expect(stepsDueToday([], '2027-01-05')).toEqual([]);
  });
});

describe('la prueba de que sí avanza', () => {
  // Ahorro de 24,000 en el año; arrancó el 1 de enero.
  const base = { start_value: 0, target_value: 24000, starts_on: '2027-01-01', due_on: '2027-12-31', unit: 'pesos' };

  it('proyecta con lo que ya hizo, no con lo que prometió', () => {
    // Al 1 de marzo (59 días) lleva 6,000: ~101.7 al día, le faltan 18,000 → 177 días más.
    const p = projection({ ...base, current_value: 6000 }, '2027-03-01')!;
    expect(p.on).toBe('2027-08-25');
    expect(p.lateDays).toBe(0);
  });

  it('dice cuánto se pasaría del plazo si el ritmo no alcanza', () => {
    const p = projection({ ...base, current_value: 1000 }, '2027-06-01')!;
    expect(p.lateDays).toBeGreaterThan(0);
    expect(progressProof({ ...base, current_value: 1000 }, [], '2027-06-01')).toContain('tarde');
  });

  it('sin avance no inventa una fecha', () => {
    expect(projection({ ...base, current_value: 0 }, '2027-03-01')).toBeNull();
    expect(projection({ ...base, current_value: 6000 }, '2027-01-01')).toBeNull(); // mismo día que el inicio
  });

  it('una meta que baja también se proyecta', () => {
    const deuda = { start_value: 50000, current_value: 40000, target_value: 0, starts_on: '2027-01-01', due_on: '2027-12-31', unit: 'pesos' };
    const p = projection(deuda, '2027-03-01')!;
    expect(p.on > '2027-03-01').toBe(true);
  });

  it('cuenta semanas seguidas y no castiga la que aún no termina', () => {
    // Lunes 2027-03-01. Cumplió esta semana, la pasada y la anterior.
    expect(weeksKept(['2027-03-02', '2027-02-24', '2027-02-17'], '2027-03-03')).toBe(3);
    // Esta semana todavía no, pero las dos anteriores sí: la racha sigue viva.
    expect(weeksKept(['2027-02-24', '2027-02-17'], '2027-03-03')).toBe(2);
    // Un hueco la corta.
    expect(weeksKept(['2027-02-24', '2027-02-10'], '2027-03-03')).toBe(1);
    expect(weeksKept([], '2027-03-03')).toBe(0);
    // Varios días de la misma semana son una sola semana.
    expect(weeksKept(['2027-03-01', '2027-03-02', '2027-03-03'], '2027-03-03')).toBe(1);
  });

  it('el lunes de la semana, con domingo incluido en la que termina', () => {
    expect(mondayOf('2027-03-03')).toBe('2027-03-01'); // miércoles
    expect(mondayOf('2027-03-01')).toBe('2027-03-01'); // lunes
    expect(mondayOf('2027-03-07')).toBe('2027-03-01'); // domingo
  });

  it('junta constancia y proyección, y calla cuando no hay nada que probar', () => {
    const goal = { ...base, current_value: 6000 };
    expect(progressProof(goal, ['2027-03-02', '2027-02-24', '2027-02-17'], '2027-03-03'))
      .toBe('3 semanas seguidas cumpliendo tu paso · a este ritmo llegas el 2 de septiembre');
    // Sin avance y sin racha: nada. Mejor callar que fingir una señal.
    expect(progressProof({ ...base, current_value: 0 }, [], '2027-03-03')).toBeNull();
    // Lograda: lo único que importa decir.
    expect(progressProof({ ...base, current_value: 24000 }, [], '2027-03-03')).toBe('¡Lo lograste!');
  });

  it('escribe la fecha en español y pone el año solo si es otro', () => {
    expect(dayMonth('2027-03-14', '2027-01-01')).toBe('14 de marzo');
    expect(dayMonth('2028-03-14', '2027-01-01')).toBe('14 de marzo de 2028');
  });
});
