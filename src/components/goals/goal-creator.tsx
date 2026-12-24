'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { buttonClass } from '@/components/ui/button';
import { track } from '@/components/providers/analytics';
import { fmt, monthlyMilestones, perWeek, type NewGoal } from '@/lib/goals';

type Turn = { role: 'user' | 'assistant'; text: string };
type Action = { title: string; detail: string; in_days: number; time?: string; minutes?: number; amount?: number };
type Resource = { name: string; phone: string };

const field = 'mt-1.5 w-full rounded-[14px] bg-white px-3 py-2.5 text-[16px] shadow-ring outline-none focus-visible:ring-2 focus-visible:ring-soi-accent-fill';

/**
 * Creador de metas: SOI conversa (una pregunta a la vez, con respuestas de un toque) y después propone UNA
 * meta medible con sus primeras acciones, que la persona edita antes de guardar. Los hitos los recalcula el
 * servidor al guardar: aquí solo se muestran como anticipo.
 */
export function GoalCreator({ today }: { today: string }) {
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [thinking, setThinking] = useState(false);
  const [chips, setChips] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [crisis, setCrisis] = useState<Resource[] | null>(null);
  const [goal, setGoal] = useState<NewGoal | null>(null);
  const [actions, setActions] = useState<Action[]>([]);
  const [building, setBuilding] = useState(false);
  const [saving, setSaving] = useState(false);
  const started = useRef(false);
  const tail = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void turn([]);
    track('goal_creator_opened');
  }, []);

  useEffect(() => { tail.current?.scrollIntoView({ block: 'nearest' }); }, [turns, thinking]);

  async function turn(next: Turn[]) {
    setThinking(true);
    setChips([]);
    const res = await fetch('/api/goals/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ turns: next }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setThinking(false);
    if (!data?.ok) { toast('No pude responder ahora. Intenta de nuevo.'); return; }
    if (data.crisis) setCrisis((data.resources ?? []) as Resource[]);
    setTurns([...next, { role: 'assistant', text: data.reply as string }]);
    setChips((data.chips ?? []) as string[]);
    setReady(Boolean(data.ready));
  }

  function send(value: string) {
    const said = value.trim();
    if (!said || thinking) return;
    setText('');
    void turn([...turns, { role: 'user', text: said }]);
  }

  async function build() {
    setBuilding(true);
    const res = await fetch('/api/goals/propose', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ turns }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBuilding(false);
    if (!data?.ok) { toast(data?.message ?? 'No pude armar tu meta ahora.'); return; }
    setGoal(data.goal as NewGoal);
    setActions((data.actions ?? []) as Action[]);
    track('goal_proposed', { source: data.source });
  }

  const set = (patch: Partial<NewGoal>) => setGoal((g) => g && { ...g, ...patch });
  const setHabit = (patch: Partial<NonNullable<NewGoal['habit']>>) =>
    setGoal((g) => g && { ...g, habit: { name: '', tiny: '', cue: '', ...(g.habit ?? {}), ...patch } });
  const setIfThen = (patch: Partial<NonNullable<NewGoal['if_then']>>) =>
    setGoal((g) => g && { ...g, if_then: { if: '', then: '', ...(g.if_then ?? {}), ...patch } });

  async function save() {
    if (!goal) return;
    setSaving(true);
    const res = await fetch('/api/goals', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal, actions }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!data?.ok) { setSaving(false); toast(data?.message ?? 'No se pudo guardar tu meta.'); return; }
    track('goal_created');
    toast('Tu meta quedó guardada. Ahora la movemos juntos.');
    router.refresh();
  }

  if (!goal) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3" aria-live="polite">
          {turns.map((t, i) => (
            <p key={i} className={t.role === 'user'
              ? 'ml-auto max-w-[85%] rounded-[20px] rounded-br-md bg-soi-accent-soft px-4 py-2.5 text-[16px]'
              : 'max-w-[90%] rounded-[20px] rounded-bl-md bg-soi-sidebar px-4 py-2.5 text-[16px] leading-relaxed'}>
              {t.text}
            </p>
          ))}
          {thinking && <p className="text-[15px] italic text-soi-muted">SOI está pensando…</p>}
          <div ref={tail} />
        </div>

        {crisis && crisis.length > 0 && (
          <section className="rounded-[20px] bg-soi-sidebar p-4" aria-label="Líneas de ayuda">
            <h2 className="font-semibold">Líneas de ayuda</h2>
            <ul className="mt-2 flex flex-col gap-1 text-[15px]">
              {crisis.map((r) => <li key={r.phone}>{r.name}: <a className="font-medium text-soi-accent underline" href={`tel:${r.phone}`}>{r.phone}</a></li>)}
            </ul>
          </section>
        )}

        {chips.length > 0 && !thinking && (
          <div className="flex flex-wrap gap-2">
            {chips.map((c) => (
              <button key={c} type="button" onClick={() => send(c)} className="press tap-target rounded-full bg-soi-tray px-4 text-[15px] shadow-ring">{c}</button>
            ))}
          </div>
        )}

        <div className="rounded-[20px] bg-soi-tray p-2">
          <label className="sr-only" htmlFor="meta-texto">Lo que quieres lograr</label>
          <textarea id="meta-texto" rows={2} maxLength={1000} value={text} disabled={building}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }}
            placeholder="¿Qué quieres que sea distinto?"
            className="w-full resize-none rounded-[14px] bg-white px-3 py-2.5 text-[16px] shadow-ring outline-none focus-visible:ring-2 focus-visible:ring-soi-accent-fill" />
          <div className="mt-2 flex items-center justify-between gap-2">
            {ready
              ? <button type="button" onClick={build} disabled={building} className={buttonClass('primary', 'md')}>
                  {building ? 'Armando tu plan…' : 'Ver mi plan'}
                </button>
              : <span className="px-1 text-[13px] text-soi-muted">Una pregunta a la vez. Con el número claro, te armo el plan.</span>}
            <button type="button" onClick={() => send(text)} disabled={!text.trim() || thinking} className={buttonClass('secondary', 'md')}>Enviar</button>
          </div>
        </div>
      </div>
    );
  }

  const hitos = monthlyMilestones(goal, goal.unit);
  const semana = perWeek({ ...goal, current_value: goal.start_value }, today);

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="meta-h" className="rounded-[28px] bg-soi-tray p-2">
        <div className="rounded-[20px] bg-white p-4 shadow-ring">
          <h2 id="meta-h" className="font-semibold">Tu meta</h2>
          <label className="mt-3 block text-sm font-medium">Qué vas a lograr
            <textarea rows={2} maxLength={140} value={goal.title} onChange={(e) => set({ title: e.target.value })} className={`${field} resize-none`} />
          </label>
          <label className="mt-3 block text-sm font-medium">Para qué te importa
            <textarea rows={2} maxLength={400} value={goal.why} onChange={(e) => set({ why: e.target.value })} className={`${field} resize-none`} />
          </label>
          <label className="mt-3 block text-sm font-medium">Quién eliges ser
            <input maxLength={120} value={goal.identity} onChange={(e) => set({ identity: e.target.value })} placeholder="Soy alguien que…" className={field} />
          </label>

          <fieldset className="mt-4 rounded-[14px] bg-soi-sidebar p-3">
            <legend className="px-1 text-sm font-medium">Cómo se mide</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-sm text-soi-muted">Desde dónde partes
                <input type="number" inputMode="decimal" value={goal.start_value}
                  onChange={(e) => set({ start_value: Number(e.target.value) || 0 })} className={`${field} nums`} />
              </label>
              <label className="block text-sm text-soi-muted">A dónde quieres llegar
                <input type="number" inputMode="decimal" value={goal.target_value}
                  onChange={(e) => set({ target_value: Number(e.target.value) || 0 })} className={`${field} nums`} />
              </label>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="block text-sm text-soi-muted">De qué
                <input maxLength={24} value={goal.unit} onChange={(e) => set({ unit: e.target.value })} placeholder="pesos, libros, días" className={field} />
              </label>
              <label className="block text-sm text-soi-muted">Para cuándo
                <input type="date" value={goal.due_on} min={goal.starts_on} onChange={(e) => set({ due_on: e.target.value })} className={`${field} nums`} />
              </label>
            </div>
            {goal.target_value === goal.start_value
              ? <p className="mt-3 text-[14px] font-medium text-soi-accent">El objetivo no puede ser igual al punto de partida.</p>
              : <p className="nums mt-3 text-[15px] font-medium">Te toca {fmt(semana)}{goal.unit ? ` ${goal.unit}` : ''} por semana</p>}
          </fieldset>

          <fieldset className="mt-4 rounded-[14px] bg-soi-sidebar p-3">
            <legend className="px-1 text-sm font-medium">Para los días malos</legend>
            <label className="block text-sm text-soi-muted">Tu hábito
              <input maxLength={80} value={goal.habit?.name ?? ''} onChange={(e) => setHabit({ name: e.target.value })} className={field} />
            </label>
            <label className="mt-2 block text-sm text-soi-muted">Tu versión de 2 minutos
              <input maxLength={160} value={goal.habit?.tiny ?? ''} onChange={(e) => setHabit({ tiny: e.target.value })} className={field} />
            </label>
            <div className="mt-2 grid grid-cols-[1fr_7rem] gap-2">
              <label className="block text-sm text-soi-muted">Tu señal
                <input maxLength={160} value={goal.habit?.cue ?? ''} onChange={(e) => setHabit({ cue: e.target.value })} placeholder="Después de…" className={field} />
              </label>
              <label className="block text-sm text-soi-muted">Hora
                <input type="time" value={goal.habit?.time ?? ''} onChange={(e) => setHabit({ time: e.target.value || undefined })} className={`${field} nums`} />
              </label>
            </div>
            <label className="mt-3 block text-sm text-soi-muted">Si pasa esto…
              <input maxLength={200} value={goal.if_then?.if ?? ''} onChange={(e) => setIfThen({ if: e.target.value })} placeholder="Lo que te ha detenido antes" className={field} />
            </label>
            <label className="mt-2 block text-sm text-soi-muted">…entonces harás esto
              <input maxLength={200} value={goal.if_then?.then ?? ''} onChange={(e) => setIfThen({ then: e.target.value })} placeholder="Lo mínimo que sí harás" className={field} />
            </label>
            <p className="mt-2 px-1 text-[13px] text-soi-muted">Decidirlo antes, y no en el momento, es lo que sostiene la meta cuando el día se complica. James Clear, «Atomic Habits» (2018), cap. 13.</p>
          </fieldset>

          {actions.length > 0 && (
            <fieldset className="mt-4 rounded-[14px] bg-soi-sidebar p-3">
              <legend className="px-1 text-sm font-medium">Tus primeros pasos</legend>
              <ul className="flex flex-col gap-2">
                {actions.map((a, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <input maxLength={140} value={a.title} aria-label={`Paso ${i + 1}`}
                      onChange={(e) => setActions((l) => l.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                      className={`${field} mt-0 flex-1`} />
                    <button type="button" onClick={() => setActions((l) => l.filter((_, j) => j !== i))}
                      className="press tap-target shrink-0 px-2 text-sm text-soi-muted underline">Quitar</button>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}

          <details className="mt-4">
            <summary className="press tap-target cursor-pointer list-none text-sm font-medium text-soi-accent">Tus puntos de control, mes a mes</summary>
            <ol className="nums mt-2 flex flex-col gap-1.5 text-[15px] text-soi-muted">
              {hitos.map((h) => <li key={h.on}>{h.on}: {h.label}</li>)}
            </ol>
          </details>
        </div>
      </section>

      <button type="button" onClick={save} disabled={saving || goal.target_value === goal.start_value} className={buttonClass('primary', 'lg')}>
        {saving ? 'Guardando…' : 'Guardar mi meta'}
      </button>
    </div>
  );
}
