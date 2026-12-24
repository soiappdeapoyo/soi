import { z } from 'zod/v3';
import { getSessionUser } from '@/lib/supabase/server';
import { getProfile } from '@/lib/billing/check-access';
import { NewGoalSchema, monthlyMilestones } from '@/lib/goals';
import { createGoal } from '@/lib/goals-server';
import { todayISO } from '@/lib/utils';

const Body = z.object({
  goal: NewGoalSchema,
  actions: z.array(z.object({
    title: z.string().trim().min(2).max(140),
    detail: z.string().trim().max(400).default(''),
    in_days: z.number().int().min(0).max(13),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    minutes: z.number().int().min(1).max(600).optional(),
    amount: z.number().optional(),
  })).max(5).default([]),
});

/** Crea la meta ya editada por la persona. Los hitos los recalcula el servidor: el cliente no manda cifras. */
export async function POST(request: Request) {
  const { user } = await getSessionUser();
  if (!user) return new Response('No autorizado', { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ ok: false, message: 'Revisa que tu meta tenga título, de dónde partes, a dónde vas y para cuándo.' }, { status: 400 });
  }
  const profile = await getProfile(user.id);
  const today = todayISO(profile?.timezone ?? 'America/Mexico_City');
  const goal = { ...parsed.data.goal, milestones: monthlyMilestones(parsed.data.goal, parsed.data.goal.unit) };
  const created = await createGoal(user.id, goal, parsed.data.actions, today);
  return created
    ? Response.json({ ok: true, id: created.id })
    : Response.json({ ok: false, message: 'No se pudo guardar tu meta.' }, { status: 500 });
}
