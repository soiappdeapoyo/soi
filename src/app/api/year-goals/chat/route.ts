import { z } from 'zod/v3';
import { getSessionUser } from '@/lib/supabase/server';
import { getProfile } from '@/lib/billing/check-access';
import { detectCrisis } from '@/lib/ai/crisis';
import { getCrisisResources } from '@/config/crisis-resources';
import { askNext, MAX_TURNS, type Turn } from '@/lib/year-goals-ai';
import { targetYear } from '@/lib/year-goals';
import { todayISO } from '@/lib/utils';

const Body = z.object({
  turns: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(1_000) })).max(MAX_TURNS * 2 + 2),
});

/** Un turno del creador de metas: SOI reconoce, hace UNA pregunta y ofrece respuestas de un toque. */
export async function POST(request: Request) {
  const { user } = await getSessionUser();
  if (!user) return new Response('No autorizado', { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, message: 'Petición inválida.' }, { status: 400 });

  const turns = parsed.data.turns as Turn[];
  const profile = await getProfile(user.id);

  // Crisis antes que nada: primero una persona, nunca una meta. No pasa por la IA.
  if (turns.some((t) => t.role === 'user' && detectCrisis(t.text))) {
    return Response.json({
      ok: true, crisis: true,
      reply: 'Gracias por contármelo. Lo que sientes es importante y no tienes que cargarlo en soledad. Ahora mismo lo mejor es hablar con una persona: estas líneas son gratuitas y confidenciales. Si estás en peligro inmediato, llama a emergencias (911).',
      chips: [], ready: false,
      resources: getCrisisResources(profile?.country),
    });
  }

  const year = targetYear(todayISO(profile?.timezone ?? 'America/Mexico_City'));
  const next = await askNext(turns, profile, year);
  return Response.json({ ok: true, ...next, year });
}
