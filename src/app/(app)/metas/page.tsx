import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft } from 'lucide-react';
import { getSessionUser } from '@/lib/supabase/server';
import { getProfile } from '@/lib/billing/check-access';
import { loadMainGoal } from '@/lib/goals-server';
import { defaultDueOn } from '@/lib/goals';
import { todayISO } from '@/lib/utils';
import { GoalCreator } from '@/components/goals/goal-creator';
import { GoalView } from '@/components/goals/goal-view';

export const metadata: Metadata = { title: 'Tu meta' };

/**
 * Metas: si ya tiene una meta activa, la ve y la mueve; si no, SOI conversa y se la arma. Nada de IA en el
 * camino de la pantalla: la conversación y la propuesta las pide el cliente.
 */
export default async function MetasPage() {
  const { supabase, user } = await getSessionUser();
  if (!user) redirect('/login?next=/metas');
  const profile = await getProfile(user.id);
  const today = todayISO(profile?.timezone ?? 'America/Mexico_City');
  const { goal, actions, checkins } = await loadMainGoal(supabase, user.id);
  const year = Number(defaultDueOn(today).slice(0, 4));

  return (
    <div className="mx-auto max-w-xl px-5 pt-4 pb-10 md:pt-10">
      <Link href="/mi-vida?tab=mapa" className="press tap-target -ml-2 inline-flex h-9 items-center gap-1 rounded-lg px-2 text-sm text-soi-muted hover:bg-black/[0.04]">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Mi mapa
      </Link>
      <h1 className="mt-3 text-balance text-[28px] font-semibold leading-tight tracking-tight">
        {goal ? 'Tu meta' : `Tu meta para ${year}`}
      </h1>
      <p className="mb-6 mt-2 text-pretty text-[17px] leading-relaxed text-soi-muted">
        {goal
          ? 'Lo que llevas, lo que te toca esta semana y qué haces los días malos. Cada avance se puede deshacer.'
          : 'Cuéntame qué quieres que sea distinto y lo convertimos en un plan con números y fechas, no en un buen deseo.'}
      </p>
      {goal
        ? <GoalView goal={goal} actions={actions} checkins={checkins} today={today} />
        : <GoalCreator today={today} />}
    </div>
  );
}
