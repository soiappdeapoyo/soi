import { z } from 'zod/v3';
import { LIFE_AREA_IDS, lifeArea, type LifeAreaId } from '@/config/life-areas';

/**
 * Creador de metas del año (puro y testeado). La cadena: deseo → meta medible → paso de la semana →
 * versión de 2 minutos con su señal → obstáculo con su plan B → 4 puntos de control con número.
 *
 * Por qué así: la mayoría de las metas de año nuevo no se cumplen por cuatro razones conocidas, y cada
 * campo de una meta ataca una:
 * 1. No es medible, así que nunca se sabe si vas bien → `metric` (cuánto, de qué y en qué periodo).
 *    Brian Tracy, «Goals!» (2003), cap. 6: una meta sin número y sin fecha es un deseo.
 * 2. Hay deseo pero no sistema → `weekly` + `tiny` + `cue`.
 *    James Clear, «Atomic Habits» (2018), cap. 1 y 13: no subes al nivel de tus metas, bajas al de tus sistemas.
 * 3. El primer imprevisto la tumba → `obstacle` + `plan_b` («Si pasa X, entonces Y»).
 *    Clear, cap. 13 (intenciones de implementación).
 * 4. Son demasiadas a la vez → MAX_GOALS = 3.
 *    Napoleon Hill, «Think and Grow Rich» (1937), cap. 2: un propósito principal definido.
 */

/** Tres como máximo: más metas a la vez es la causa más común de no cumplir ninguna (Hill, cap. 2). */
export const MAX_GOALS = 3;

/** 365.25 / 7: así un año bisiesto no descuadra el reparto semanal. */
const WEEKS_PER_YEAR = 52.1775;

export const METRIC_KINDS = ['amount', 'count', 'duration'] as const;
export const METRIC_PERIODS = ['year', 'month', 'week'] as const;
export type MetricKind = (typeof METRIC_KINDS)[number];
export type MetricPeriod = (typeof METRIC_PERIODS)[number];

export const MetricSchema = z.object({
  /** amount = dinero o cantidad acumulable · count = veces · duration = minutos. */
  kind: z.enum(METRIC_KINDS),
  target: z.number().positive().max(100_000_000),
  /** Con sus palabras: pesos, libros, sesiones, minutos, páginas, kilos. */
  unit: z.string().trim().min(1).max(24),
  period: z.enum(METRIC_PERIODS),
});
export type Metric = z.infer<typeof MetricSchema>;

export const YearGoalSchema = z.object({
  id: z.string().trim().min(1).max(40),
  area: z.enum(LIFE_AREA_IDS),
  /** Con sus palabras, ya en concreto: «Ahorrar 24,000 pesos». */
  title: z.string().trim().min(4).max(120),
  /** Para qué: lo que sostiene la meta cuando se acaban las ganas. */
  why: z.string().trim().max(240).default(''),
  metric: MetricSchema,
  /** El paso medible de esta semana: lo único que hay que hacer para ir bien. */
  weekly: z.string().trim().min(4).max(160),
  /** La versión de 2 minutos, para los días malos (Clear, cap. 13). */
  tiny: z.string().trim().min(2).max(160),
  /** «Después de…»: a qué se engancha para que no dependa de acordarse. */
  cue: z.string().trim().min(2).max(160),
  /** Lo que ya la ha tumbado otras veces. */
  obstacle: z.string().trim().max(160).default(''),
  /** «Si pasa X, entonces Y»: decidido antes, no en el momento. */
  plan_b: z.string().trim().max(160).default(''),
  /** Dónde queda registrado el número, para que el avance sea visible. */
  proof: z.string().trim().max(160).default(''),
});
export type YearGoal = z.infer<typeof YearGoalSchema>;

export const YearGoalsSchema = z.array(YearGoalSchema).min(1).max(MAX_GOALS);

/** Lee lo guardado; si viene de una versión anterior o está roto, como si no hubiera. */
export function readGoals(raw: unknown): YearGoal[] | null {
  const parsed = YearGoalsSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

// ---------------------------------------------------------------- fechas

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const utc = (s: string) => new Date(`${s}T12:00:00Z`);

/**
 * El año que toca planear: en noviembre y diciembre ya es el que entra (ahí está el momentum), el resto del
 * tiempo es el año en curso. `today` es la fecha local de la persona (nunca UTC).
 */
export function targetYear(today: string): number {
  if (!isDate(today)) return new Date().getUTCFullYear();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return month >= 11 ? year + 1 : year;
}

/** Días que quedan del año de `today` (0 el 31 de diciembre). */
export function daysLeftInYear(today: string): number {
  if (!isDate(today)) return 0;
  const end = utc(`${today.slice(0, 4)}-12-31`);
  return Math.max(0, Math.round((end.getTime() - utc(today).getTime()) / 86_400_000));
}

/** Días del año (366 en bisiesto). */
export function daysInYear(year: number): number {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
}

// ---------------------------------------------------------------- reparto

export type Breakdown = { perYear: number; perMonth: number; perWeek: number; perDay: number };

/** La misma meta vista por año, mes, semana y día: el reparto es lo que la vuelve accionable. */
export function breakdown(metric: Metric): Breakdown {
  const perYear = metric.period === 'year' ? metric.target
    : metric.period === 'month' ? metric.target * 12
    : metric.target * WEEKS_PER_YEAR;
  return { perYear, perMonth: perYear / 12, perWeek: perYear / WEEKS_PER_YEAR, perDay: perYear / 365.25 };
}

/** Números con formato de México; los decimales solo aparecen cuando hacen falta. */
export function fmt(value: number): string {
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : value >= 1 ? 1 : 2;
  return new Intl.NumberFormat('es-MX', { maximumFractionDigits: digits }).format(Number(value.toFixed(digits)));
}

/** «2,000 pesos al mes · 462 a la semana»: el reparto en una línea, para leerlo de un vistazo. */
export function breakdownLabel(metric: Metric): string {
  const b = breakdown(metric);
  if (metric.period === 'week') return `${fmt(b.perWeek)} ${metric.unit} a la semana · ${fmt(b.perYear)} en el año`;
  return `${fmt(b.perMonth)} ${metric.unit} al mes · ${fmt(b.perWeek)} a la semana`;
}

/** La meta completa en una línea: «24,000 pesos en el año». */
export function metricLabel(metric: Metric): string {
  const when = metric.period === 'year' ? 'en el año' : metric.period === 'month' ? 'al mes' : 'a la semana';
  return `${fmt(metric.target)} ${metric.unit} ${when}`;
}

export type Checkpoint = { quarter: 1 | 2 | 3 | 4; on: string; label: string; cumulative: number };

const QUARTER_END = ['03-31', '06-30', '09-30', '12-31'] as const;
const QUARTER_NAME = ['marzo', 'junio', 'septiembre', 'diciembre'] as const;

/**
 * Los 4 puntos de control del año, con el número que debería llevar acumulado en cada uno. Se reparte por
 * días transcurridos (no por cuartos iguales): el primer trimestre tiene 90 días de 365, no 91.25.
 */
export function checkpoints(metric: Metric, year: number): Checkpoint[] {
  const total = breakdown(metric).perYear;
  const all = daysInYear(year);
  return QUARTER_END.map((end, i) => {
    const on = `${year}-${end}`;
    const elapsed = Math.round((utc(on).getTime() - utc(`${year}-01-01`).getTime()) / 86_400_000) + 1;
    const cumulative = (total * elapsed) / all;
    return {
      quarter: (i + 1) as 1 | 2 | 3 | 4,
      on,
      label: `Al terminar ${QUARTER_NAME[i]}: ${fmt(cumulative)} ${metric.unit}`,
      cumulative,
    };
  });
}

/**
 * Si hoy va al día o atrasada: compara lo que debería llevar acumulado con lo que lleva. Sirve para el
 * seguimiento cuando el año ya empezó; con `done` sin dato devuelve solo lo esperado.
 */
export function expectedSoFar(metric: Metric, year: number, today: string): number {
  if (!isDate(today)) return 0;
  const start = utc(`${year}-01-01`);
  const elapsed = Math.round((utc(today).getTime() - start.getTime()) / 86_400_000) + 1;
  const clamped = Math.min(Math.max(elapsed, 0), daysInYear(year));
  return (breakdown(metric).perYear * clamped) / daysInYear(year);
}

// ---------------------------------------------------------------- respaldo por reglas

/** Lo mínimo que hace falta para armar una meta sin IA: lo que la persona eligió en la pantalla. */
export type GoalSeed = { area: LifeAreaId; title: string; metric?: Partial<Metric> };

const SEED_DEFAULTS: Record<string, Metric> = {
  dinero: { kind: 'amount', target: 12_000, unit: 'pesos', period: 'year' },
  salud: { kind: 'count', target: 3, unit: 'sesiones', period: 'week' },
  trabajo: { kind: 'count', target: 12, unit: 'libros', period: 'year' },
};

/**
 * El respaldo cuando la IA no responde: una meta medible igual, con el número por defecto de su área y la
 * estructura completa. Nunca deja a la persona sin nada que editar.
 */
export function goalsByRules(seeds: GoalSeed[], year: number): YearGoal[] {
  return seeds.slice(0, MAX_GOALS).map((seed, i) => {
    const base = SEED_DEFAULTS[seed.area] ?? { kind: 'count', target: 52, unit: 'veces', period: 'year' };
    const metric = MetricSchema.parse({ ...base, ...(seed.metric ?? {}) });
    const area = lifeArea(seed.area);
    const per = breakdown(metric);
    return YearGoalSchema.parse({
      id: `g${i + 1}${seed.area.slice(0, 3)}`,
      area: seed.area,
      title: seed.title.trim().slice(0, 120) || `Mi meta de ${area?.short.toLowerCase() ?? 'este año'} para ${year}`,
      why: '',
      metric,
      weekly: `Esta semana: ${fmt(per.perWeek)} ${metric.unit}`,
      tiny: 'La versión de 2 minutos: empieza, aunque solo sea un poco',
      cue: 'Después de desayunar',
      obstacle: '',
      plan_b: '',
      proof: 'Lo anoto en SOI cada semana',
    });
  });
}
