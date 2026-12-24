import { z } from 'zod/v3';
import { getSessionUser } from '@/lib/supabase/server';
import { getProfile } from '@/lib/billing/check-access';
import { addProgress, loadMainGoal, markAction, undoCheckin } from '@/lib/goals-server';
import { todayISO } from '@/lib/utils';
import { progressProof } from '@/lib/goals';

const Body = z.discriminatedUnion('type', [
  z.object({ type: z.literal('progress'), goal_id: z.string().uuid(), delta: z.number().min(-1e13).max(1e13), note: z.string().max(600).default('') }),
  z.object({ type: z.literal('action'), action_id: z.string().uuid(), status: z.enum(['done', 'skipped']) }),
  z.object({ type: z.literal('undo'), checkin_id: z.string().uuid() }),
]);

/** Mover la meta: anotar un avance, marcar una acción o deshacer lo último. Todo lo escribe el servidor. */
export async function POST(request: Request) {
  const { supabase, user } = await getSessionUser();
  if (!user) return new Response('No autorizado', { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, message: 'Petición inválida.' }, { status: 400 });

  const profile = await getProfile(user.id);
  const today = todayISO(profile?.timezone ?? 'America/Mexico_City');
  const body = parsed.data;

  if (body.type === 'progress') {
    if (body.delta === 0) return Response.json({ ok: false, message: 'Escribe cuánto avanzaste.' }, { status: 400 });
    const out = await addProgress(user.id, body.goal_id, body.delta, body.note, today);
    return out ? Response.json({ ok: true, ...out }) : Response.json({ ok: false, message: 'No se pudo anotar tu avance.' }, { status: 400 });
  }
  if (body.type === 'action') {
    const ok = await markAction(user.id, body.action_id, body.status, today);
    if (!ok) return Response.json({ ok: false, message: 'No se pudo actualizar esa acción.' }, { status: 400 });
    // Al marcar el paso es cuando más pesa saber que sirvió de algo: la prueba viaja con la respuesta.
    const proof = body.status === 'done' ? await provePrincipal(supabase, user.id, today) : null;
    return Response.json({ ok: true, ...(proof ? { proof } : {}) });
  }
  const ok = await undoCheckin(user.id, body.checkin_id);
  return ok ? Response.json({ ok: true }) : Response.json({ ok: false, message: 'Eso ya no se puede deshacer.' }, { status: 400 });
}

/** La prueba de avance de su meta principal, recién movida. Nunca rompe la respuesta: si falla, no va. */
async function provePrincipal(supabase: Parameters<typeof loadMainGoal>[0], userId: string, today: string) {
  try {
    const { goal, kept } = await loadMainGoal(supabase, userId);
    return goal ? progressProof(goal, kept, today) : null;
  } catch { return null; }
}
