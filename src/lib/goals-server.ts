import { cache } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/server';
import { applyDelta, type Goal, type NewGoal } from '@/lib/goals';

/**
 * Metas: lectura con el cliente de la persona (la RLS de la 0051 solo le da SELECT de lo suyo) y
 * **toda escritura con el rol de servicio**, que es el único con permiso y el que valida y calcula cada
 * cifra. El cliente nunca manda un `current_value`: manda un avance y el servidor decide el resultado.
 */

/** Una acción propuesta al crear la meta: en días desde hoy (el servidor pone la fecha). */
export type GoalDraftAction = { title: string; detail?: string; in_days: number; time?: string; minutes?: number; amount?: number };

export type GoalAction = {
  id: string; title: string; detail: string | null; due_on: string; time: string | null;
  minutes: number | null; amount: number | null; status: string; done_at: string | null;
};
export type GoalCheckin = {
  id: string; kind: string; local_date: string; delta: number | null; value_after: number | null;
  note: string | null; undo: unknown; undone_at: string | null; created_at: string;
};

const GOAL_COLS = 'id, status, is_main, domain, title, why, identity, metric_kind, unit, start_value, current_value, target_value, starts_on, due_on, obstacle, if_then, milestones, habit, minutes_day';

/** Las cifras llegan de Postgres como NUMERIC (texto): se normalizan a número una sola vez, aquí. */
function toGoal(row: Record<string, unknown>): Goal {
  const num = (v: unknown) => Number(v ?? 0);
  return {
    ...(row as unknown as Goal),
    start_value: num(row.start_value),
    current_value: num(row.current_value),
    target_value: num(row.target_value),
    milestones: Array.isArray(row.milestones) ? (row.milestones as Goal['milestones']) : [],
  };
}

/** La meta principal activa de la persona, con sus acciones pendientes y su bitácora reciente. */
export const loadMainGoal = cache(async (supabase: SupabaseClient, userId: string): Promise<{
  goal: Goal | null; actions: GoalAction[]; checkins: GoalCheckin[];
}> => {
  const { data, error } = await supabase.from('goals').select(GOAL_COLS)
    .eq('user_id', userId).eq('status', 'active').order('is_main', { ascending: false })
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error || !data) return { goal: null, actions: [], checkins: [] };
  const goal = toGoal(data as Record<string, unknown>);
  const [{ data: actions }, { data: checkins }] = await Promise.all([
    supabase.from('goal_actions').select('id, title, detail, due_on, time, minutes, amount, status, done_at')
      .eq('goal_id', goal.id).in('status', ['pending', 'done']).order('due_on').limit(30),
    supabase.from('goal_checkins').select('id, kind, local_date, delta, value_after, note, undo, undone_at, created_at')
      .eq('goal_id', goal.id).is('undone_at', null).order('created_at', { ascending: false }).limit(12),
  ]);
  return { goal, actions: (actions ?? []) as GoalAction[], checkins: (checkins ?? []) as GoalCheckin[] };
});

const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Crea la meta con sus primeras acciones y deja constancia (`create`). Es principal solo si la persona no
 * tiene ya una activa: el índice único `goals_one_main_idx` no admite dos, y nunca se cierra la anterior
 * por nuestra cuenta.
 */
export async function createGoal(userId: string, goal: NewGoal, actions: GoalDraftAction[], today: string): Promise<{ id: string } | null> {
  const db = createAdminClient();
  const { count } = await db.from('goals').select('id', { count: 'exact', head: true })
    .eq('user_id', userId).eq('is_main', true).eq('status', 'active');

  const { data, error } = await db.from('goals').insert({
    user_id: userId,
    is_main: !count,
    domain: goal.domain,
    title: goal.title,
    why: goal.why || null,
    identity: goal.identity || null,
    metric_kind: goal.metric_kind,
    unit: goal.unit || null,
    start_value: goal.start_value,
    current_value: goal.start_value,
    target_value: goal.target_value,
    starts_on: goal.starts_on,
    due_on: goal.due_on,
    obstacle: goal.obstacle || null,
    if_then: goal.if_then,
    milestones: goal.milestones,
    habit: goal.habit,
    minutes_day: goal.minutes_day,
  }).select('id').single();
  if (error || !data) {
    console.error('[goals] no se pudo crear la meta:', error?.message);
    return null;
  }
  const goalId = data.id as string;

  if (actions.length) {
    const rows = actions.map((a) => ({
      goal_id: goalId, user_id: userId, title: a.title, detail: a.detail || null,
      due_on: addDays(today, a.in_days), time: a.time ?? null, minutes: a.minutes ?? null, amount: a.amount ?? null,
    }));
    const { error: aErr } = await db.from('goal_actions').insert(rows);
    if (aErr) console.error('[goals] acciones:', aErr.message);
  }
  await db.from('goal_checkins').insert({
    goal_id: goalId, user_id: userId, kind: 'create', local_date: today,
    value_after: goal.start_value, note: goal.title.slice(0, 600), source: 'app',
  });
  return { id: goalId };
}

/**
 * Un avance: el servidor calcula el valor que queda (nunca se pasa del objetivo ni retrocede del inicio),
 * lo guarda en la bitácora con su `undo` y actualiza la meta. Al llegar al objetivo, la meta queda `done`.
 */
export async function addProgress(userId: string, goalId: string, delta: number, note: string, today: string, source: 'app' | 'chat' = 'app'): Promise<{ value: number; done: boolean } | null> {
  const db = createAdminClient();
  const { data } = await db.from('goals').select('start_value, current_value, target_value, starts_on, due_on')
    .eq('id', goalId).eq('user_id', userId).eq('status', 'active').maybeSingle();
  if (!data) return null;
  const goal = {
    start_value: Number(data.start_value), current_value: Number(data.current_value),
    target_value: Number(data.target_value), starts_on: data.starts_on as string, due_on: data.due_on as string,
  };
  const value = applyDelta(goal, delta);
  const done = value === goal.target_value;

  const { error } = await db.from('goal_checkins').insert({
    goal_id: goalId, user_id: userId, kind: 'progress', local_date: today,
    delta, value_after: value, note: note.slice(0, 600) || null, source,
    // Para deshacerlo sin recalcular nada: el valor exacto que tenía antes.
    undo: { kind: 'progress', previous_value: goal.current_value },
  });
  if (error) {
    console.error('[goals] bitácora:', error.message);
    return null;
  }
  await db.from('goals').update({
    current_value: value, updated_at: new Date().toISOString(),
    ...(done ? { status: 'done', closed_at: new Date().toISOString() } : {}),
  }).eq('id', goalId).eq('user_id', userId);
  return { value, done };
}

/** Marca una acción como hecha (o saltada) y lo deja en la bitácora, con su `undo`. */
export async function markAction(userId: string, actionId: string, status: 'done' | 'skipped', today: string): Promise<boolean> {
  const db = createAdminClient();
  const { data } = await db.from('goal_actions').select('id, goal_id, title, status')
    .eq('id', actionId).eq('user_id', userId).maybeSingle();
  if (!data) return false;
  const { error } = await db.from('goal_actions').update({
    status, done_at: status === 'done' ? new Date().toISOString() : null,
  }).eq('id', actionId).eq('user_id', userId);
  if (error) return false;
  await db.from('goal_checkins').insert({
    goal_id: data.goal_id, user_id: userId, kind: 'action', local_date: today,
    note: String(data.title).slice(0, 600), meta: { action_id: actionId, status }, source: 'app',
    undo: { kind: 'action', action_id: actionId, previous_status: data.status },
  });
  return true;
}

/**
 * Deshacer: devuelve lo que el `undo` de la bitácora dice que había antes y marca la entrada como deshecha.
 * No borra nada; la bitácora conserva lo que pasó.
 */
export async function undoCheckin(userId: string, checkinId: string): Promise<boolean> {
  const db = createAdminClient();
  const { data } = await db.from('goal_checkins').select('id, goal_id, undo, undone_at')
    .eq('id', checkinId).eq('user_id', userId).maybeSingle();
  if (!data || data.undone_at || !data.undo) return false;
  const undo = data.undo as { kind?: string; previous_value?: number; action_id?: string; previous_status?: string };

  if (undo.kind === 'progress' && typeof undo.previous_value === 'number') {
    await db.from('goals').update({
      current_value: undo.previous_value, status: 'active', closed_at: null, updated_at: new Date().toISOString(),
    }).eq('id', data.goal_id).eq('user_id', userId);
  } else if (undo.kind === 'action' && undo.action_id) {
    await db.from('goal_actions').update({
      status: undo.previous_status ?? 'pending', done_at: null,
    }).eq('id', undo.action_id).eq('user_id', userId);
  } else {
    return false;
  }
  const { error } = await db.from('goal_checkins').update({ undone_at: new Date().toISOString() })
    .eq('id', checkinId).eq('user_id', userId);
  return !error;
}

/** Todas sus metas activas, la principal primero: para que vea de un golpe qué tiene y qué sigue. */
export const loadGoals = cache(async (supabase: SupabaseClient, userId: string): Promise<Goal[]> => {
  const { data, error } = await supabase.from('goals').select(GOAL_COLS)
    .eq('user_id', userId).eq('status', 'active')
    .order('is_main', { ascending: false }).order('created_at', { ascending: false }).limit(10);
  return error || !data ? [] : (data as Record<string, unknown>[]).map(toGoal);
});

/**
 * Cerrar una meta: deja de aparecer en Hoy y en «Tus metas», pero su bitácora queda y se puede retomar.
 * Es lo que corresponde cuando ya no la quiere seguir: lo que hizo no se le quita. Libera el lugar de meta
 * principal (el índice único solo cuenta las activas).
 */
export async function closeGoal(userId: string, goalId: string, today: string): Promise<boolean> {
  const db = createAdminClient();
  const { error } = await db.from('goals').update({ status: 'closed' })
    .eq('id', goalId).eq('user_id', userId).eq('status', 'active');
  if (error) return false;
  await db.from('goal_checkins').insert({
    goal_id: goalId, user_id: userId, kind: 'close', local_date: today, source: 'app',
  });
  return true;
}

/** Retomarla. Si ya tiene otra meta principal activa, esta vuelve como secundaria (índice único). */
export async function reopenGoal(userId: string, goalId: string): Promise<boolean> {
  const db = createAdminClient();
  const { data: main } = await db.from('goals').select('id')
    .eq('user_id', userId).eq('status', 'active').eq('is_main', true).limit(1).maybeSingle();
  const { error } = await db.from('goals').update({ status: 'active', ...(main ? { is_main: false } : {}) })
    .eq('id', goalId).eq('user_id', userId).neq('status', 'active');
  return !error;
}

/**
 * Eliminarla de verdad: la meta, sus acciones y su bitácora (las dos cascadean). No hay deshacer, por eso
 * la pantalla lo confirma antes. Para quedarse con el historial está `closeGoal`.
 */
export async function deleteGoal(userId: string, goalId: string): Promise<boolean> {
  const db = createAdminClient();
  const { error } = await db.from('goals').delete().eq('id', goalId).eq('user_id', userId);
  return !error;
}

/** Sus metas cerradas o logradas: para retomarlas o eliminarlas. */
export const loadPastGoals = cache(async (supabase: SupabaseClient, userId: string): Promise<Goal[]> => {
  const { data, error } = await supabase.from('goals').select(GOAL_COLS)
    .eq('user_id', userId).in('status', ['closed', 'done'])
    .order('created_at', { ascending: false }).limit(20);
  return error || !data ? [] : (data as Record<string, unknown>[]).map(toGoal);
});
