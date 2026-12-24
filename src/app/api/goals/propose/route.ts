import { z } from 'zod/v3';
import { getSessionUser } from '@/lib/supabase/server';
import { getProfile } from '@/lib/billing/check-access';
import { detectCrisis } from '@/lib/ai/crisis';
import { MAX_TURNS, proposePlan, type Turn } from '@/lib/goals-ai';
import { todayISO } from '@/lib/utils';

const Body = z.object({
  turns: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(1_000) })).max(MAX_TURNS * 2 + 2),
});

/** SOI convierte la conversación en una meta medible con sus primeras acciones (IA con respaldo por reglas). */
export async function POST(request: Request) {
  const { user } = await getSessionUser();
  if (!user) return new Response('No autorizado', { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, message: 'Petición inválida.' }, { status: 400 });

  const turns = parsed.data.turns as Turn[];
  if (turns.some((t) => t.role === 'user' && detectCrisis(t.text))) {
    return Response.json({ ok: false, message: 'Ahora mismo lo importante no es la meta. Hablemos.' }, { status: 400 });
  }
  const profile = await getProfile(user.id);
  const today = todayISO(profile?.timezone ?? 'America/Mexico_City');
  const { goal, actions, source } = await proposePlan(turns, profile, today);
  return Response.json({ ok: true, goal, actions, source });
}
