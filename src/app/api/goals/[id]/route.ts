import { z } from 'zod/v3';
import { getSessionUser } from '@/lib/supabase/server';
import { getProfile } from '@/lib/billing/check-access';
import { todayISO } from '@/lib/utils';
import { closeGoal, deleteGoal, reopenGoal } from '@/lib/goals-server';

const Patch = z.object({ action: z.enum(['close', 'reopen']) });

/** Cerrar o retomar una meta. El servidor escribe (la RLS de la 0051 solo deja leer). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user } = await getSessionUser();
  if (!user) return Response.json({ ok: false, message: 'Inicia sesión.' }, { status: 401 });
  const parsed = Patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, message: 'Petición inválida.' }, { status: 400 });

  // El día se cuenta en la zona de la persona, nunca en UTC: en México el domingo por la noche ya es lunes allá.
  const profile = await getProfile(user.id);
  const today = todayISO(profile?.timezone ?? 'America/Mexico_City');
  const ok = parsed.data.action === 'close' ? await closeGoal(user.id, id, today) : await reopenGoal(user.id, id);
  return Response.json(ok
    ? { ok: true, message: parsed.data.action === 'close' ? 'Meta cerrada. Tu avance se queda guardado.' : 'Meta retomada.' }
    : { ok: false, message: 'No se pudo. Inténtalo otra vez.' });
}

/** Eliminarla de verdad: la meta, sus pasos y su bitácora. Sin deshacer. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user } = await getSessionUser();
  if (!user) return Response.json({ ok: false, message: 'Inicia sesión.' }, { status: 401 });
  const ok = await deleteGoal(user.id, id);
  return Response.json(ok ? { ok: true, message: 'Meta eliminada.' } : { ok: false, message: 'No se pudo eliminar.' });
}
