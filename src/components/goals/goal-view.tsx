'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { buttonClass } from '@/components/ui/button';
import { GoalActions } from './goal-actions';
import { track } from '@/components/providers/analytics';
import { daysLeft, fmt, nextMilestone, pace, progress, progressProof, remainingLabel, type Goal } from '@/lib/goals';
import type { GoalAction, GoalCheckin } from '@/lib/goals-server';

const PACE_COPY: Record<string, string> = {
  adelantada: 'Vas adelantada',
  'al dia': 'Vas al día',
  atrasada: 'Vas atrasada',
};

/**
 * La meta viva: cuánto llevas, si vas al día, qué te toca por semana y qué sigue. Cada avance se anota en la
 * bitácora y se puede deshacer; nada se borra. Todo lo escribe el servidor.
 */
export function GoalView({ goal, actions, checkins, kept, today }: { goal: Goal; actions: GoalAction[]; checkins: GoalCheckin[]; kept: string[]; today: string }) {
  const router = useRouter();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const done = progress(goal);
  const p = pace(goal, today);
  const left = daysLeft(goal, today);
  const next = nextMilestone(goal.milestones, today);
  const pending = actions.filter((a) => a.status === 'pending');
  const proof = progressProof(goal, kept, today);
  const unit = goal.unit?.trim() ? ` ${goal.unit.trim()}` : '';

  async function post(body: unknown, ok: string) {
    setBusy(true);
    const res = await fetch('/api/goals/checkin', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!data?.ok) { toast(data?.message ?? 'No se pudo guardar.'); return false; }
    toast(ok);
    router.refresh();
    return true;
  }

  async function addProgress() {
    const delta = Number(amount);
    if (!Number.isFinite(delta) || delta === 0) { toast('Escribe cuánto avanzaste.'); return; }
    // En una meta que baja (deuda, peso), avanzar es restar: el signo se deduce de la dirección.
    const signed = goal.target_value < goal.start_value ? -Math.abs(delta) : Math.abs(delta);
    if (await post({ type: 'progress', goal_id: goal.id, delta: signed, note }, 'Avance anotado.')) {
      setAmount('');
      setNote('');
      track('goal_progress', { domain: goal.domain });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="meta-h" className="rounded-[28px] bg-soi-tray p-2">
        <div className="rounded-[20px] bg-white p-4 shadow-ring">
          <h2 id="meta-h" className="text-balance text-[20px] font-semibold leading-tight">{goal.title}</h2>
          {goal.why && <p className="mt-1.5 text-[15px] leading-relaxed text-soi-muted">{goal.why}</p>}

          <p className="nums mt-4 text-[15px] font-medium">
            {fmt(goal.current_value)}{unit} de {fmt(goal.target_value)}{unit}
          </p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-soi-sidebar" role="img"
            aria-label={`${Math.round(done * 100)} por ciento recorrido`}>
            <div className="h-full rounded-full bg-soi-accent" style={{ width: `${Math.max(2, done * 100)}%` }} />
          </div>
          <p className="nums mt-2 text-[14px] text-soi-muted">
            {PACE_COPY[p.status]} · deberías llevar {fmt(p.expected)}{unit} · quedan {left} {left === 1 ? 'día' : 'días'}
          </p>
          <p className="nums mt-1 text-[14px] text-soi-muted">{remainingLabel(goal, today)}</p>
          {/* La prueba de que avanza, no la promesa: sale de lo que ya hizo. Es lo que hace que valga la pena
              volver mañana, así que va con el peso de una afirmación, no de un pie de página. */}
          {proof && <p className="nums mt-3 rounded-[14px] bg-soi-accent-soft p-3 text-[15px] font-medium">{proof}</p>}
          {next && <p className="nums mt-1 text-[14px] text-soi-muted">Siguiente corte · {next.on}: {next.label}</p>}

          {goal.habit && (
            <p className="mt-4 rounded-[14px] bg-soi-sidebar p-3 text-[15px]">
              <span className="text-soi-muted">Tu día malo:</span> {goal.habit.tiny}
            </p>
          )}
          {goal.if_then && (
            <p className="mt-2 rounded-[14px] bg-soi-sidebar p-3 text-[15px]">
              <span className="text-soi-muted">{goal.if_then.if},</span> {goal.if_then.then}
            </p>
          )}
        </div>
      </section>

      <section aria-labelledby="avance-h" className="rounded-[28px] bg-soi-tray p-2">
        <div className="rounded-[20px] bg-white p-4 shadow-ring">
          <h2 id="avance-h" className="font-semibold">Anota tu avance</h2>
          <div className="mt-3 grid grid-cols-[8rem_1fr] gap-2">
            <label className="block text-sm text-soi-muted">Cuánto
              <input type="number" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
                className="nums mt-1.5 w-full rounded-[14px] bg-white px-3 py-2.5 text-[16px] shadow-ring outline-none focus-visible:ring-2 focus-visible:ring-soi-accent-fill" />
            </label>
            <label className="block text-sm text-soi-muted">Nota (opcional)
              <input maxLength={600} value={note} onChange={(e) => setNote(e.target.value)}
                className="mt-1.5 w-full rounded-[14px] bg-white px-3 py-2.5 text-[16px] shadow-ring outline-none focus-visible:ring-2 focus-visible:ring-soi-accent-fill" />
            </label>
          </div>
          <button type="button" onClick={addProgress} disabled={busy} className={buttonClass('primary', 'md', 'mt-3')}>Anotar</button>
        </div>
      </section>

      {pending.length > 0 && (
        <section aria-labelledby="pasos-h" className="rounded-[28px] bg-soi-tray p-2">
          <div className="rounded-[20px] bg-white p-4 shadow-ring">
            <h2 id="pasos-h" className="font-semibold">Lo que sigue</h2>
            <ul className="mt-3 flex flex-col gap-3">
              {pending.map((a) => (
                <li key={a.id} className="flex items-start gap-3">
                  <span className="flex-1">
                    <span className="block text-[15px] font-medium">{a.title}</span>
                    <span className="nums block text-[13px] text-soi-muted">
                      {a.due_on}{a.time ? ` · ${a.time}` : ''}{a.amount != null ? ` · ${fmt(Number(a.amount))}${unit}` : ''}
                    </span>
                  </span>
                  <button type="button" disabled={busy} onClick={() => post({ type: 'action', action_id: a.id, status: 'done' }, 'Hecho.')}
                    className={buttonClass('secondary', 'sm')}>Hecho</button>
                  <button type="button" disabled={busy} onClick={() => post({ type: 'action', action_id: a.id, status: 'skipped' }, 'Lo saltamos, sin culpa.')}
                    className="press tap-target shrink-0 px-1 text-sm text-soi-muted underline">Saltar</button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {checkins.length > 0 && (
        <section aria-labelledby="bitacora-h" className="rounded-[28px] bg-soi-tray p-2">
          <div className="rounded-[20px] bg-white p-4 shadow-ring">
            <h2 id="bitacora-h" className="font-semibold">Lo que has movido</h2>
            <ul className="mt-3 flex flex-col gap-2.5">
              {checkins.map((c) => (
                <li key={c.id} className="flex items-baseline gap-2 text-[15px]">
                  <span className="nums flex-1">
                    <span className="text-soi-muted">{c.local_date}</span>{' '}
                    {c.delta != null ? `${Number(c.delta) > 0 ? '+' : ''}${fmt(Number(c.delta))}${unit}` : c.kind === 'create' ? 'Empezaste' : c.note ?? c.kind}
                    {c.note && c.delta != null ? ` · ${c.note}` : ''}
                  </span>
                  {c.undo != null && (
                    <button type="button" disabled={busy} onClick={() => post({ type: 'undo', checkin_id: c.id }, 'Deshecho.')}
                      className="press tap-target shrink-0 px-1 text-sm text-soi-muted underline">Deshacer</button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Al final y discreto: nadie entra a su meta para borrarla. */}
      <div className="px-2 pt-1">
        <GoalActions id={goal.id} title={goal.title} />
      </div>
    </div>
  );
}
