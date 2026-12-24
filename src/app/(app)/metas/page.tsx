import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, ArrowRight, Target } from 'lucide-react';
import { getSessionUser } from '@/lib/supabase/server';
import { getProfile } from '@/lib/billing/check-access';
import { loadGoals, loadMainGoal } from '@/lib/goals-server';
import { goalLine, isGoalSeason, progress, seasonYear } from '@/lib/goals';
import { todayISO } from '@/lib/utils';
import { GoalView } from '@/components/goals/goal-view';

export const metadata: Metadata = { title: 'Tus metas' };

/**
 * Tus metas: la principal, abierta y lista para mover (anotar un avance, marcar un paso), y las demás en
 * una línea cada una. No se crean aquí: se crean hablando con SOI, que es donde la persona cuenta lo que
 * quiere. Esta pantalla es para saber cómo va y qué le toca.
 */
export default async function MetasPage() {
  const { supabase, user } = await getSessionUser();
  if (!user) redirect('/login?next=/metas');
  const profile = await getProfile(user.id);
  const today = todayISO(profile?.timezone ?? 'America/Mexico_City');
  const [{ goal, actions, checkins }, all] = await Promise.all([
    loadMainGoal(supabase, user.id),
    loadGoals(supabase, user.id),
  ]);
  const others = all.filter((g) => g.id !== goal?.id);
  const year = seasonYear(today);

  return (
    <div className="mx-auto max-w-xl px-5 pt-4 pb-10 md:pt-10">
      <Link href="/hoy" className="press tap-target -ml-2 inline-flex h-9 items-center gap-1 rounded-lg px-2 text-sm text-soi-muted hover:bg-black/[0.04]">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Hoy
      </Link>
      <h1 className="mt-3 text-balance text-[28px] font-semibold leading-tight tracking-tight">
        {goal ? 'Tus metas' : `Tu meta para ${year}`}
      </h1>

      {goal ? (
        <>
          <p className="mb-6 mt-2 text-pretty text-[17px] leading-relaxed text-soi-muted">
            Lo que llevas, lo que te toca esta semana y qué haces los días malos. Cada avance se puede deshacer.
          </p>
          <GoalView goal={goal} actions={actions} checkins={checkins} today={today} />

          {others.length > 0 && (
            <section aria-labelledby="otras-h" className="mt-4 rounded-[28px] bg-soi-tray p-2">
              <div className="rounded-[20px] bg-white p-4 shadow-ring">
                <h2 id="otras-h" className="font-semibold">Tus otras metas</h2>
                <ul className="mt-3 flex flex-col gap-3">
                  {others.map((g) => (
                    <li key={g.id}>
                      <p className="text-[15px] font-medium">{g.title}</p>
                      <p className="nums text-[14px] text-soi-muted">{goalLine(g, today)}</p>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-soi-sidebar">
                        <div className="h-full rounded-full bg-soi-accent" style={{ width: `${Math.max(2, progress(g) * 100)}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          <p className="mt-6 text-center text-[15px] text-soi-muted">
            ¿Algo cambió o quieres otra meta?{' '}
            <Link href="/chat?nueva=1" className="font-medium text-soi-ink underline">Habla con SOI</Link>
          </p>
        </>
      ) : (
        <section className="mt-4 rounded-[28px] bg-soi-tray p-2">
          <div className="rounded-[20px] bg-white p-6 text-center shadow-ring">
            <Target className="mx-auto h-8 w-8 text-soi-accent" aria-hidden="true" />
            <p className="mt-3 text-pretty text-[17px] leading-relaxed">
              Todavía no tienes una meta aquí. {isGoalSeason(today)
                ? `Cuéntale a SOI qué quieres que sea distinto en ${year} y la convierte en un plan con número, fecha y un paso para esta semana.`
                : 'Cuéntale a SOI qué quieres lograr y la convierte en un plan con número, fecha y un paso para esta semana.'}
            </p>
            <Link href="/chat?nueva=1" className="press tap-target mt-5 inline-flex h-12 items-center justify-center gap-2 rounded-full bg-soi-ink px-6 text-[16px] font-medium text-white">
              Armarla con SOI <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
