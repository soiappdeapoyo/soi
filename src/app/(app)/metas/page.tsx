import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft } from 'lucide-react';
import { getSessionUser } from '@/lib/supabase/server';
import { getProfile } from '@/lib/billing/check-access';
import { loadYearGoals } from '@/lib/year-goals-server';
import { daysLeftInYear, targetYear } from '@/lib/year-goals';
import { todayISO } from '@/lib/utils';
import { GoalCreator } from '@/components/goals/goal-creator';

export const metadata: Metadata = { title: 'Tus metas del año' };

/**
 * Creador de metas del año. Aprovecha el momentum de fin de año: en noviembre y diciembre planea el que
 * entra. Conversa (DeepSeek) y devuelve metas medibles; nada de IA en el camino de la pantalla: la
 * conversación y la propuesta se piden desde el cliente.
 */
export default async function MetasPage() {
  const { supabase, user } = await getSessionUser();
  if (!user) redirect('/login?next=/metas');
  const profile = await getProfile(user.id);
  const today = todayISO(profile?.timezone ?? 'America/Mexico_City');
  const year = targetYear(today);
  const left = daysLeftInYear(today);
  const { goals } = await loadYearGoals(supabase, user.id, year);

  return (
    <div className="mx-auto max-w-xl px-5 pt-4 md:pt-10">
      <Link href="/mi-vida?tab=mapa" className="press tap-target -ml-2 inline-flex h-9 items-center gap-1 rounded-lg px-2 text-sm text-soi-muted hover:bg-black/[0.04]">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Mi mapa
      </Link>
      <h1 className="mt-3 text-balance text-[28px] font-semibold leading-tight tracking-tight">
        {goals ? `Tus metas ${year}` : `Tus metas para ${year}`}
      </h1>
      <p className="mb-6 mt-2 text-pretty text-[17px] leading-relaxed text-soi-muted">
        {goals
          ? 'Cada una con su número, su paso de esta semana y qué harás los días malos. Cambia lo que ya no sea tuyo.'
          : left > 0
            ? `Quedan ${left} ${left === 1 ? 'día' : 'días'} del año. Cuéntame qué quieres que sea distinto y lo convertimos en metas con número, no en buenos deseos.`
            : 'Cuéntame qué quieres que sea distinto y lo convertimos en metas con número, no en buenos deseos.'}
      </p>
      <GoalCreator initial={goals} year={year} />
    </div>
  );
}
