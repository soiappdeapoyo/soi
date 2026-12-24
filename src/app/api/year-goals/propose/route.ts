import { z } from 'zod/v3';
import { getSessionUser } from '@/lib/supabase/server';
import { getProfile } from '@/lib/billing/check-access';
import { detectCrisis } from '@/lib/ai/crisis';
import { LIFE_AREA_IDS } from '@/config/life-areas';
import { MAX_TURNS, proposeGoals, type Turn } from '@/lib/year-goals-ai';
import { targetYear } from '@/lib/year-goals';
import { todayISO } from '@/lib/utils';

const Body = z.object({
  turns: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(1_000) })).max(MAX_TURNS * 2 + 2),
  seeds: z.array(z.object({ area: z.enum(LIFE_AREA_IDS), title: z.string().max(120) })).max(3).default([]),
});

/** SOI convierte la conversación en metas medibles (IA con respaldo por reglas). La persona las edita antes de guardar. */
export async function POST(request: Request) {
  const { user } = await getSessionUser();
  if (!user) return new Response('No autorizado', { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, message: 'Petición inválida.' }, { status: 400 });

  const turns = parsed.data.turns as Turn[];
  if (turns.some((t) => t.role === 'user' && detectCrisis(t.text))) {
    return Response.json({ ok: false, message: 'Ahora mismo lo importante no son las metas. Hablemos.' }, { status: 400 });
  }

  const profile = await getProfile(user.id);
  const year = targetYear(todayISO(profile?.timezone ?? 'America/Mexico_City'));
  const { goals, source } = await proposeGoals(turns, profile, year, parsed.data.seeds);
  return Response.json({ ok: true, goals, source, year });
}
