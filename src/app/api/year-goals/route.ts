import { z } from 'zod/v3';
import { getSessionUser } from '@/lib/supabase/server';
import { getProfile } from '@/lib/billing/check-access';
import { YearGoalsSchema, targetYear } from '@/lib/year-goals';
import { saveYearGoals } from '@/lib/year-goals-server';
import { todayISO } from '@/lib/utils';

const Body = z.object({ goals: YearGoalsSchema, source: z.enum(['ai', 'rules']).default('ai') });

/** Guarda las metas del año ya editadas por la persona. */
export async function POST(request: Request) {
  const { supabase, user } = await getSessionUser();
  if (!user) return new Response('No autorizado', { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, message: 'Revisa que cada meta tenga título, número y su paso de la semana.' }, { status: 400 });

  const profile = await getProfile(user.id);
  const year = targetYear(todayISO(profile?.timezone ?? 'America/Mexico_City'));
  const ok = await saveYearGoals(supabase, user.id, year, parsed.data.goals, parsed.data.source);
  return ok
    ? Response.json({ ok: true, year })
    : Response.json({ ok: false, message: 'No se pudieron guardar tus metas.' }, { status: 500 });
}
