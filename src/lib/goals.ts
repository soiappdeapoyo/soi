import { z } from 'zod/v3';

/**
 * Metas (puro y testeado), sobre el esquema de la migración 0051: `goals`, `goal_actions`, `goal_checkins`.
 * Cualquier meta se vuelve un plan medible: dónde empieza, a dónde va, para cuándo, qué toca esta semana y
 * qué hace los días malos.
 *
 * Por qué cada pieza existe: la mayoría de las metas de año nuevo no se cumplen por razones conocidas, y
 * cada campo ataca una.
 * 1. No es medible, así que nunca se sabe si va bien → `metric_kind` + valores inicial/actual/objetivo y
 *    `due_on`. Brian Tracy, «Goals!» (2003), cap. 6: una meta sin número y sin fecha es un deseo.
 * 2. Hay deseo pero no sistema → `habit` (nombre, versión de 2 minutos, señal y hora).
 *    James Clear, «Atomic Habits» (2018), caps. 1 y 5.
 * 3. El primer imprevisto la tumba → `if_then` («Si pasa X, entonces Y»), decidido antes.
 *    Clear, cap. 13 (intenciones de implementación).
 * 4. Son demasiadas a la vez → una sola meta principal (índice único `goals_one_main_idx`).
 *    Napoleon Hill, «Think and Grow Rich» (1937), cap. 2: un propósito principal definido.
 *
 * Las metas pueden ir hacia arriba (ahorrar 24,000) o hacia abajo (bajar una deuda de 50,000 a 0): todo el
 * cálculo es direccional y nunca asume que el objetivo es mayor que el punto de partida.
 */

export const METRIC_KINDS = ['number', 'days', 'rating'] as const;
export const GOAL_STATUSES = ['active', 'done', 'closed'] as const;
export const CHECKIN_KINDS = ['create', 'progress', 'action', 'habit', 'adjust', 'plan', 'review', 'close'] as const;
export const ACTION_STATUSES = ['pending', 'done', 'skipped', 'removed'] as const;

export type MetricKind = (typeof METRIC_KINDS)[number];
export type CheckinKind = (typeof CHECKIN_KINDS)[number];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** El hábito que sostiene la meta: su versión de 2 minutos y la señal que la dispara (Clear, caps. 5 y 13). */
export const HabitSchema = z.object({
  name: z.string().trim().min(2).max(80),
  tiny: z.string().trim().min(2).max(160),
  cue: z.string().trim().min(2).max(160),
  time: z.string().regex(TIME).optional(),
});

/** «Si pasa X, entonces Y»: la respuesta al obstáculo, decidida antes y no en el momento. */
export const IfThenSchema = z.object({
  if: z.string().trim().min(2).max(200),
  then: z.string().trim().min(2).max(200),
});

/** Un hito: en qué fecha debería ir en qué número. */
export const MilestoneSchema = z.object({
  on: z.string().regex(DATE),
  value: z.number(),
  label: z.string().trim().max(120).optional(),
});

/** Lo que el servidor acepta para crear una meta (las cifras las valida y calcula él, nunca el cliente). */
export const NewGoalSchema = z.object({
  domain: z.string().trim().min(2).max(30),
  title: z.string().trim().min(2).max(140),
  why: z.string().trim().max(400).default(''),
  identity: z.string().trim().max(120).default(''),
  metric_kind: z.enum(METRIC_KINDS),
  unit: z.string().trim().max(24).default(''),
  start_value: z.number().min(-1e13).max(1e13),
  target_value: z.number().min(-1e13).max(1e13),
  starts_on: z.string().regex(DATE),
  due_on: z.string().regex(DATE),
  obstacle: z.string().trim().max(300).default(''),
  if_then: IfThenSchema.nullable().default(null),
  milestones: z.array(MilestoneSchema).max(12).default([]),
  habit: HabitSchema.nullable().default(null),
  minutes_day: z.number().int().min(1).max(600).nullable().default(null),
})
  // Los dos CHECK de la tabla, aquí también: así el error se ve antes de llegar a Postgres.
  .refine((g) => g.target_value !== g.start_value, { message: 'El objetivo no puede ser igual al punto de partida.', path: ['target_value'] })
  .refine((g) => Date.parse(`${g.due_on}T12:00:00Z`) > Date.parse(`${g.starts_on}T12:00:00Z`), { message: 'La fecha límite tiene que ser posterior al inicio.', path: ['due_on'] });

export type NewGoal = z.infer<typeof NewGoalSchema>;

/** Una meta como vive en la base. */
export type Goal = NewGoal & {
  id: string;
  status: (typeof GOAL_STATUSES)[number];
  is_main: boolean;
  current_value: number;
};

/** Lo mínimo para calcular: sirve igual con una meta nueva que con una ya guardada. */
type Measurable = Pick<Goal, 'start_value' | 'current_value' | 'target_value' | 'starts_on' | 'due_on'>;

const utc = (d: string) => Date.parse(`${d}T12:00:00Z`);
const days = (from: string, to: string) => Math.round((utc(to) - utc(from)) / 86_400_000);
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Números con formato de México; los decimales solo aparecen cuando hacen falta. */
export function fmt(value: number): string {
  const abs = Math.abs(value);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  return new Intl.NumberFormat('es-MX', { maximumFractionDigits: digits }).format(Number(value.toFixed(digits)));
}

/** Cuánto lleva recorrido, de 0 a 1. Direccional: funciona para subir y para bajar. */
export function progress(goal: Measurable): number {
  const span = goal.target_value - goal.start_value;
  if (span === 0) return 0;
  return clamp01((goal.current_value - goal.start_value) / span);
}

/** Lo que falta para el objetivo, en la unidad de la meta (siempre positivo). */
export function remaining(goal: Measurable): number {
  return Math.abs(goal.target_value - goal.current_value);
}

/** Días que faltan para la fecha límite (0 el mismo día). */
export function daysLeft(goal: Pick<Measurable, 'due_on'>, today: string): number {
  return Math.max(0, days(today, goal.due_on));
}

/** En qué número debería ir hoy si avanzara parejo desde el inicio. */
export function expectedValue(goal: Measurable, today: string): number {
  const total = days(goal.starts_on, goal.due_on);
  if (total <= 0) return goal.target_value;
  const elapsed = clamp01(days(goal.starts_on, today) / total);
  return goal.start_value + (goal.target_value - goal.start_value) * elapsed;
}

export type Pace = { expected: number; diff: number; status: 'adelantada' | 'al dia' | 'atrasada' };

/**
 * Si va al día, adelantada o atrasada. `diff` es cuánto le sobra o le falta respecto de lo esperado hoy,
 * en la dirección de la meta (positivo = va por delante). Se tolera un 2 % del camino para no llamar
 * "atrasada" a una diferencia de redondeo.
 */
export function pace(goal: Measurable, today: string): Pace {
  const expected = expectedValue(goal, today);
  const span = goal.target_value - goal.start_value;
  const diff = (goal.current_value - expected) * Math.sign(span);
  const tolerance = Math.abs(span) * 0.02;
  return { expected, diff, status: diff > tolerance ? 'adelantada' : diff < -tolerance ? 'atrasada' : 'al dia' };
}

/** Lo que le toca por semana para llegar a tiempo con lo que le falta (0 si ya llegó). */
export function perWeek(goal: Measurable, today: string): number {
  const left = remaining(goal);
  if (left === 0) return 0;
  const d = daysLeft(goal, today);
  return d <= 0 ? left : left / Math.max(1, d / 7);
}

/** «Te faltan 18,000 pesos · 460 por semana para llegar al 31 de diciembre». */
export function remainingLabel(goal: Measurable & { unit?: string }, today: string): string {
  const left = remaining(goal);
  const unit = goal.unit?.trim() ? ` ${goal.unit.trim()}` : '';
  if (left === 0) return 'Ya llegaste a tu objetivo.';
  return `Te faltan ${fmt(left)}${unit} · ${fmt(perWeek(goal, today))}${unit} por semana`;
}

/** El siguiente hito que todavía no vence. */
export function nextMilestone(milestones: z.infer<typeof MilestoneSchema>[], today: string) {
  return [...milestones].sort((a, b) => a.on.localeCompare(b.on)).find((m) => utc(m.on) >= utc(today)) ?? null;
}

/**
 * Los hitos por mes entre el inicio y la fecha límite (máx. 12): en cada corte, el número que debería
 * llevar si avanza parejo. Es lo que vuelve revisable una meta de un año.
 */
export function monthlyMilestones(goal: Omit<Measurable, 'current_value'>, unit = ''): z.infer<typeof MilestoneSchema>[] {
  const out: z.infer<typeof MilestoneSchema>[] = [];
  const end = utc(goal.due_on);
  const from = new Date(utc(goal.starts_on));
  let year = from.getUTCFullYear();
  let month = from.getUTCMonth();
  for (let i = 0; i < 24 && out.length < 12; i += 1) {
    // Último día del mes en curso (día 0 del siguiente), empezando por el mes en que arranca la meta.
    const cut = Date.UTC(year, month + 1, 0, 12);
    if (cut > end) break;
    if (cut >= utc(goal.starts_on)) {
      const on = new Date(cut).toISOString().slice(0, 10);
      const value = expectedValue({ ...goal, current_value: goal.start_value }, on);
      out.push({ on, value: Number(value.toFixed(2)), label: `${fmt(value)}${unit ? ` ${unit}` : ''}` });
    }
    month += 1;
    if (month > 11) { month = 0; year += 1; }
  }
  // Siempre cierra en la fecha límite con el objetivo completo.
  if (out.length < 12 && out.at(-1)?.on !== goal.due_on) {
    out.push({ on: goal.due_on, value: goal.target_value, label: `${fmt(goal.target_value)}${unit ? ` ${unit}` : ''}` });
  }
  return out.slice(0, 12);
}

/** El valor que queda tras un avance; nunca se pasa del objetivo ni retrocede del punto de partida. */
export function applyDelta(goal: Pick<Measurable, 'start_value' | 'current_value' | 'target_value'>, delta: number): number {
  const next = goal.current_value + delta;
  const low = Math.min(goal.start_value, goal.target_value);
  const high = Math.max(goal.start_value, goal.target_value);
  return Math.min(high, Math.max(low, next));
}

/** El 31 de diciembre del año que toca planear: en noviembre y diciembre, el año que entra. */
export function defaultDueOn(today: string): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return `${month >= 11 ? year + 1 : year}-12-31`;
}

// ---------------------------------------------------------------- temporada

/**
 * Temporada de metas: del 1 de noviembre al 31 de enero. Es cuando la gente quiere replantearse el año,
 * y es la ventana en la que SOI abre la conversación hablando de la meta en vez de preguntar cómo llega.
 */
export function isGoalSeason(today: string): boolean {
  const month = Number(today.slice(5, 7));
  return month >= 11 || month === 1;
}

/** El año del que se habla en temporada: en noviembre y diciembre, el que entra; en enero, el que corre. */
export function seasonYear(today: string): number {
  return Number(defaultDueOn(today).slice(0, 4));
}

/** Una línea para Hoy y para las tarjetas: «18,000 de 24,000 pesos · vas al día · 462 por semana». */
export function goalLine(goal: Pick<Goal, 'start_value' | 'current_value' | 'target_value' | 'starts_on' | 'due_on' | 'unit'>, today: string): string {
  const unit = goal.unit?.trim() ? ` ${goal.unit.trim()}` : '';
  const p = pace(goal, today);
  const estado = p.status === 'adelantada' ? 'vas adelantada' : p.status === 'atrasada' ? 'vas atrasada' : 'vas al día';
  const left = remaining(goal);
  if (left === 0) return `${fmt(goal.target_value)}${unit} · lo lograste`;
  return `${fmt(goal.current_value)} de ${fmt(goal.target_value)}${unit} · ${estado} · ${fmt(perWeek(goal, today))}${unit} esta semana`;
}

// --------------------------------------------------- los pasos que tocan hoy

/** Un paso de la meta tal como lo necesita el día: lo mínimo para decidir si toca y en qué orden. */
export type Step = { due_on: string; time?: string | null; status?: string };

/**
 * Los pasos que tocan hoy: los pendientes que vencen hoy o que ya se pasaron de fecha (un paso atrasado no
 * se esconde, se arrastra: es la razón más común de que un plan se desarme sin que nadie lo note). Primero
 * los atrasados, después por hora; los que no tienen hora van al final de su día.
 */
export function stepsDueToday<T extends Step>(actions: T[], today: string): T[] {
  return actions
    .filter((a) => (a.status ?? 'pending') === 'pending' && a.due_on <= today)
    .sort((a, b) => a.due_on.localeCompare(b.due_on) || (a.time ?? '99:99').localeCompare(b.time ?? '99:99'));
}

/** Cuánto se pasó de fecha, en días (0 = es de hoy). */
export const daysLate = (step: Step, today: string) => Math.max(0, Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${step.due_on}T12:00:00Z`)) / 86_400_000));

// ------------------------------------------- la prueba de que sí está avanzando

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «14 de marzo», y con el año si cae en otro año que hoy. */
export function dayMonth(iso: string, today: string): string {
  const [y, m, d] = iso.split('-');
  const label = `${Number(d)} de ${MONTHS[Number(m) - 1] ?? ''}`;
  return y === today.slice(0, 4) ? label : `${label} de ${y}`;
}

/** El lunes de la semana de esa fecha (las semanas se cuentan de lunes a domingo). */
export function mondayOf(iso: string): string {
  const d = new Date(utc(iso));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/**
 * A este ritmo, ¿cuándo llegas? Se calcula con lo que YA hizo (su avance entre los días transcurridos), no
 * con lo que se propuso: es la diferencia entre una promesa y una prueba. `null` mientras no haya avance,
 * porque proyectar desde cero sería inventarle una fecha. `lateDays` dice cuánto se pasaría de su plazo.
 */
export function projection(goal: Measurable, today: string): { on: string; lateDays: number } | null {
  const elapsed = days(goal.starts_on, today);
  const done = Math.abs(goal.current_value - goal.start_value);
  const left = remaining(goal);
  if (elapsed < 1 || done <= 0) return null;
  if (left === 0) return { on: today, lateDays: 0 };
  const perDay = done / elapsed;
  const need = Math.ceil(left / perDay);
  // Un ritmo tan lento que la fecha se iría a años no es información útil, es una burla.
  if (need > 3650) return null;
  const d = new Date(utc(today));
  d.setUTCDate(d.getUTCDate() + need);
  const on = d.toISOString().slice(0, 10);
  return { on, lateDays: Math.max(0, days(goal.due_on, on)) };
}

/**
 * Semanas seguidas en las que cumplió al menos un paso. La de esta semana cuenta aunque no haya terminado:
 * no se le quita una racha antes de que el domingo llegue.
 */
export function weeksKept(dates: Iterable<string>, today: string): number {
  const weeks = new Set<string>();
  for (const d of dates) weeks.add(mondayOf(d));
  const start = new Date(utc(mondayOf(today)));
  let back = weeks.has(mondayOf(today)) ? 0 : 1;
  let n = 0;
  for (;;) {
    const w = new Date(start);
    w.setUTCDate(w.getUTCDate() - 7 * back);
    if (!weeks.has(w.toISOString().slice(0, 10))) break;
    n++; back++;
    if (n > 520) break;
  }
  return n;
}

/**
 * La frase que demuestra el avance, en el orden en que importa: primero la constancia sostenida (es lo que
 * de verdad predice llegar), después la proyección. `null` cuando todavía no hay nada que probar: inventar
 * una señal de avance que no existe es peor que no decir nada.
 */
export function progressProof(goal: Measurable, keptDates: Iterable<string>, today: string): string | null {
  if (remaining(goal) === 0) return '¡Lo lograste!';
  const weeks = weeksKept(keptDates, today);
  const p = projection(goal, today);
  const streak = weeks >= 2 ? `${weeks} semanas seguidas cumpliendo tu paso` : null;
  const arrival = p
    ? p.lateDays > 0
      ? `a este ritmo llegas ${p.lateDays >= 14 ? `${Math.round(p.lateDays / 7)} semanas` : `${p.lateDays} ${p.lateDays === 1 ? 'día' : 'días'}`} tarde`
      : `a este ritmo llegas el ${dayMonth(p.on, today)}`
    : null;
  if (streak && arrival) return `${streak} · ${arrival}`;
  return streak ?? (arrival ? arrival[0]!.toUpperCase() + arrival.slice(1) : null);
}
