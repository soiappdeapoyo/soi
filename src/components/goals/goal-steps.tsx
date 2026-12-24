'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { Check, Target } from 'lucide-react';
import { track } from '@/components/providers/analytics';
import { daysLate, fmt } from '@/lib/goals';
import type { TodayStep } from '@/lib/goals-server';

/**
 * Lo que hoy te acerca a tu meta. Es la respuesta a «¿qué es lo más importante que puedo hacer hoy?»: no un
 * Moment para sentirte mejor, sino el paso que mueve el número. Un paso con monto mueve la meta al marcarlo
 * (el servidor lo calcula), así que no hay que anotar lo mismo dos veces. Saltarlo no cuesta nada: sigue vivo
 * al día siguiente, porque un paso atrasado que se esconde es como los planes se desarman sin que se note.
 */
export function GoalSteps({ steps, today, heading = 'Tu paso de hoy' }: { steps: TodayStep[]; today: string; heading?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  if (steps.length === 0) return null;

  async function mark(step: TodayStep, status: 'done' | 'skipped') {
    setBusy(step.id);
    const res = await fetch('/api/goals/checkin', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'action', action_id: step.id, status }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(null);
    if (!data?.ok) { toast(data?.message ?? 'No se pudo guardar.'); return; }
    const unit = step.goal.unit?.trim() ? ` ${step.goal.unit.trim()}` : '';
    const hecho = step.amount ? `Hecho · +${fmt(Math.abs(step.amount))}${unit} en «${step.goal.title}»` : 'Hecho. Un paso más cerca.';
    toast(status === 'done' ? hecho : 'Lo dejamos para mañana, sin culpa.',
      status === 'done' && typeof data.proof === 'string' ? { description: data.proof } : undefined);
    track(status === 'done' ? 'goal_step_done' : 'goal_step_skipped');
    router.refresh();
  }

  return (
    <section aria-labelledby="pasos-meta" className="rounded-[20px] bg-white p-4 shadow-ring">
      <p id="pasos-meta" className="flex items-center gap-2 text-xs font-medium text-soi-muted">
        <Target className="h-4 w-4 text-soi-accent" aria-hidden="true" /> {heading}
      </p>
      <ul className="mt-3 flex flex-col gap-3">
        {steps.map((s) => {
          const late = daysLate(s, today);
          const unit = s.goal.unit?.trim() ? ` ${s.goal.unit.trim()}` : '';
          return (
            <li key={s.id} className="flex items-start gap-3">
              <button type="button" disabled={busy !== null} onClick={() => mark(s, 'done')}
                aria-label={`Marcar «${s.title}» como hecho`}
                className="press tap-target mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border border-soi-ink/15 text-transparent hover:border-soi-accent hover:text-soi-accent">
                <Check className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="flex-1">
                <span className="block text-[16px] font-medium leading-snug">{s.title}</span>
                {s.detail && <span className="block text-[14px] leading-relaxed text-soi-muted">{s.detail}</span>}
                <span className="nums block text-[13px] text-soi-muted">
                  <Link href="/metas" className="underline">{s.goal.title}</Link>
                  {s.amount ? ` · ${fmt(Math.abs(s.amount))}${unit}` : ''}
                  {s.time ? ` · ${s.time}` : ''}
                  {s.minutes ? ` · ${s.minutes} min` : ''}
                  {late > 0 ? ` · era para hace ${late} ${late === 1 ? 'día' : 'días'}` : ''}
                </span>
              </span>
              <button type="button" disabled={busy !== null} onClick={() => mark(s, 'skipped')}
                className="press tap-target shrink-0 px-1 text-sm text-soi-muted underline">Hoy no</button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
