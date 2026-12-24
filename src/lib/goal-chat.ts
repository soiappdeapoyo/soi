import { cleanHistory, type LandingMessage } from '@/lib/landing-chat';
import { defaultDueOn, monthlyMilestones, perWeek } from '@/lib/goals';

/**
 * Chat de metas sin cuenta (la landing, orientada al año que entra). La persona dice qué quiere lograr, SOI
 * saca el número y le arma el plan; el plan queda como borrador (`goal_drafts`, de la 0051) y al entrar
 * `/metas/borrador/<id>` lo vuelve su meta. Reglas puras (sin IA), testeadas.
 *
 * Por qué esto y no «motivación»: lo que hace que un propósito de año nuevo se cumpla no son las ganas, es
 * tener número, fecha y el paso de esta semana (Tracy, *Goals!* cap. 6). La landing promete exactamente eso,
 * así que la conversación tiene que entregarlo antes de pedir nada a cambio.
 */

export type { LandingMessage };
export { cleanHistory };

/** Lo que SOI necesita saber para armar el plan. */
export type GoalFacts = { want: string; target: number | null; start: number | null; unit: string; why: string };

/** El plan que se le muestra y se guarda como borrador. */
export type DraftPlan = {
  title: string; why: string; unit: string; start: number; target: number; dueOn: string;
  weekly: string; tiny: string; ifThen: string | null;
  milestones: { on: string; label: string }[];
  actions: { title: string; in_days: number; amount?: number }[];
};

export const GOAL_MAX_USER_MESSAGES = 4;

/** Quiere el plan ya, sin más preguntas. */
const HURRY = /\b(ya|rapido|rápido|hazlo|dámelo|damelo|armalo|ármalo|lo que sea|no se|no sé)\b/i;

const NUM = /(\d[\d.,]*)\s*(mill[oó]n(?:es)?|mil|k)?\b/i;

/**
 * El número que dijo, en unidades reales: «24 mil» → 24000, «24,000» → 24000, «12» → 12. Devuelve null si no
 * hay número: sin número no hay meta, y adivinarlo sería inventarle a alguien una cifra que no eligió.
 */
export function parseAmount(text: string): number | null {
  const m = NUM.exec(text.replace(/\s+/g, ' '));
  if (!m) return null;
  const raw = m[1]!;
  // «24,000» y «24.000» son miles; «24.5» son decimales.
  const cleaned = /[.,]\d{3}\b/.test(raw) ? raw.replace(/[.,]/g, '') : raw.replace(/,/g, '.');
  let n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return null;
  const scale = m[2]?.toLowerCase();
  if (scale === 'mil' || scale === 'k') n *= 1000;
  else if (scale?.startsWith('mill')) n *= 1_000_000;
  return Math.round(n * 100) / 100;
}

/**
 * ¿Pregunta o arma el plan? Escuchar sin interrogar: en cuanto tiene qué quiere y el número, arma. Al cuarto
 * mensaje arma con lo que tenga — seguir preguntando a quien ya contestó tres veces es como se pierde.
 */
export function goalChatPhase(messages: LandingMessage[]): 'ask' | 'design' {
  const mine = messages.filter((m) => m.role === 'user');
  if (!mine.length) return 'ask';
  const last = mine[mine.length - 1]!.text;
  if (mine.length >= GOAL_MAX_USER_MESSAGES) return 'design';
  if (mine.length >= 2 && HURRY.test(last)) return 'design';
  const hasNumber = mine.some((m) => parseAmount(m.text) !== null);
  return hasNumber && mine.length >= 2 ? 'design' : 'ask';
}

/** Metas con las que la gente llega en diciembre, para empezar de un toque sin escribir. */
export const GOAL_STARTERS = ['Quiero ahorrar', 'Quiero hacer ejercicio', 'Quiero leer más', 'Quiero salir de deudas'];

export const goalDraftPath = (id: string) => `/metas/borrador/${id}`;
export const goalDraftLoginHref = (id: string) => `/login?next=${encodeURIComponent(goalDraftPath(id))}`;

const fmtN = (n: number) => new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 }).format(n);

/**
 * El plan por reglas, cuando la IA no responde: nunca se deja a alguien que ya contó su meta sin nada. Es
 * peor que el de la IA, pero tiene lo que importa — número, fecha, el paso de la semana y la versión mínima.
 */
export function planByRules(facts: GoalFacts, today: string): DraftPlan {
  const dueOn = defaultDueOn(today);
  const target = facts.target ?? 12;
  const start = facts.start ?? 0;
  const unit = facts.unit.trim() || 'veces';
  const title = `${facts.want.trim().replace(/^quiero\s+/i, '').slice(0, 100)}: ${fmtN(target)} ${unit}`.slice(0, 140);
  const measurable = { start_value: start, current_value: start, target_value: target, starts_on: today, due_on: dueOn };
  const week = perWeek(measurable, today);
  return {
    title: title[0]!.toUpperCase() + title.slice(1),
    why: facts.why.trim().slice(0, 400) || 'Porque quieres que este año sí sea distinto.',
    unit, start, target, dueOn,
    weekly: `${fmtN(week)} ${unit} por semana`,
    tiny: 'Los días malos, haz la versión de dos minutos: lo mínimo que todavía cuenta.',
    ifThen: null,
    milestones: monthlyMilestones(measurable, unit).slice(0, 3).map((m) => ({ on: m.on, label: m.label ?? '' })),
    actions: [
      { title: 'Decide el día y la hora fija de tu paso semanal', in_days: 0 },
      { title: `Da tu primer paso: ${fmtN(Math.max(1, Math.round(week)))} ${unit}`, in_days: 1 },
    ],
  };
}
