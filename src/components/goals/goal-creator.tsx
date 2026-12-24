'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Icon } from '@/components/ui/icon';
import { buttonClass } from '@/components/ui/button';
import { track } from '@/components/providers/analytics';
import { lifeArea } from '@/config/life-areas';
import { MAX_GOALS, breakdownLabel, checkpoints, metricLabel, type Metric, type YearGoal } from '@/lib/year-goals';

type Turn = { role: 'user' | 'assistant'; text: string };
type Resource = { name: string; phone: string };

const field = 'mt-1.5 w-full rounded-[14px] bg-white px-3 py-2.5 text-[16px] shadow-ring outline-none focus-visible:ring-2 focus-visible:ring-soi-accent-fill';
const PERIODS: { id: Metric['period']; label: string }[] = [
  { id: 'year', label: 'en el año' },
  { id: 'month', label: 'al mes' },
  { id: 'week', label: 'a la semana' },
];

/**
 * El creador de metas del año en dos tiempos: primero SOI conversa (una pregunta a la vez, con respuestas
 * de un toque) y después propone las metas ya medibles para que la persona las edite y las guarde.
 * Si ya tiene metas guardadas, entra directo a editarlas.
 */
export function GoalCreator({ initial, year }: { initial: YearGoal[] | null; year: number }) {
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [thinking, setThinking] = useState(false);
  const [chips, setChips] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [crisis, setCrisis] = useState<Resource[] | null>(null);
  const [goals, setGoals] = useState<YearGoal[] | null>(initial);
  const [building, setBuilding] = useState(false);
  const [saving, setSaving] = useState(false);
  const started = useRef(false);
  const tail = useRef<HTMLDivElement>(null);

  // El primer saludo de SOI: se pide una sola vez al abrir (nunca en el camino de la pantalla).
  useEffect(() => {
    if (initial || started.current) return;
    started.current = true;
    void turn([]);
    track('year_goals_opened', { year });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  useEffect(() => { tail.current?.scrollIntoView({ block: 'nearest' }); }, [turns, thinking]);

  async function turn(next: Turn[]) {
    setThinking(true);
    setChips([]);
    const res = await fetch('/api/year-goals/chat', {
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
    const res = await fetch('/api/year-goals/propose', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ turns }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBuilding(false);
    if (!data?.ok) { toast(data?.message ?? 'No pude armar tus metas ahora.'); return; }
    setGoals(data.goals as YearGoal[]);
    track('year_goals_proposed', { year, source: data.source, count: (data.goals as YearGoal[]).length });
  }

  const set = (i: number, patch: Omit<Partial<YearGoal>, 'metric'> & { metric?: Partial<Metric> }) =>
    setGoals((list) => list && list.map((g, j) => (j === i ? { ...g, ...patch, metric: { ...g.metric, ...(patch.metric ?? {}) } } : g)));

  async function save() {
    if (!goals?.length) return;
    setSaving(true);
    const res = await fetch('/api/year-goals', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ goals }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!data?.ok) { setSaving(false); toast(data?.message ?? 'No se pudieron guardar tus metas.'); return; }
    track('year_goals_saved', { year, count: goals.length, edited: Boolean(initial) });
    toast(`Tus metas de ${year} quedaron guardadas.`);
    router.push('/mi-vida?tab=mapa');
    router.refresh();
  }

  // ------------------------------------------------------------- conversación

  if (!goals) {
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
              {crisis.map((r) => (
                <li key={r.phone}>{r.name}: <a className="font-medium text-soi-accent underline" href={`tel:${r.phone}`}>{r.phone}</a></li>
              ))}
            </ul>
          </section>
        )}

        {chips.length > 0 && !thinking && (
          <div className="flex flex-wrap gap-2">
            {chips.map((c) => (
              <button key={c} type="button" onClick={() => send(c)}
                className="press tap-target rounded-full bg-soi-tray px-4 text-[15px] shadow-ring">
                {c}
              </button>
            ))}
          </div>
        )}

        <div className="rounded-[20px] bg-soi-tray p-2">
          <label className="sr-only" htmlFor="meta-texto">Lo que quieres para {year}</label>
          <textarea id="meta-texto" rows={2} maxLength={1000} value={text} disabled={building}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }}
            placeholder={`¿Qué quieres que sea distinto en ${year}?`}
            className="w-full resize-none rounded-[14px] bg-white px-3 py-2.5 text-[16px] shadow-ring outline-none focus-visible:ring-2 focus-visible:ring-soi-accent-fill" />
          <div className="mt-2 flex items-center justify-between gap-2">
            {ready
              ? <button type="button" onClick={build} disabled={building} className={buttonClass('primary', 'md')}>
                  {building ? 'Armando tus metas…' : 'Ver mis metas'}
                </button>
              : <span className="px-1 text-[13px] text-soi-muted">Una pregunta a la vez. Cuando tenga claro el número, te las armo.</span>}
            <button type="button" onClick={() => send(text)} disabled={!text.trim() || thinking}
              className={buttonClass('secondary', 'md')}>Enviar</button>
          </div>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------- editor

  return (
    <div className="flex flex-col gap-4">
      {goals.map((g, i) => {
        const area = lifeArea(g.area);
        const cps = checkpoints(g.metric, year);
        return (
          <section key={g.id} aria-labelledby={`meta-${g.id}`} className="rounded-[28px] bg-soi-tray p-2">
            <div className="rounded-[20px] bg-white p-4 shadow-ring">
              <h2 id={`meta-${g.id}`} className="flex items-center gap-2 font-semibold">
                {area && <Icon name={area.icon} className="h-4 w-4 text-soi-accent" />}{area?.label ?? 'Tu meta'}
              </h2>

              <label className="mt-4 block text-sm font-medium">Tu meta
                <textarea rows={2} maxLength={120} value={g.title} onChange={(e) => set(i, { title: e.target.value })} className={`${field} resize-none`} />
              </label>

              <fieldset className="mt-4 rounded-[14px] bg-soi-sidebar p-3">
                <legend className="px-1 text-sm font-medium">Cómo se mide</legend>
                <div className="grid grid-cols-[6rem_1fr] gap-2">
                  <label className="block text-sm text-soi-muted">Cuánto
                    <input type="number" min={1} inputMode="numeric" value={g.metric.target}
                      onChange={(e) => set(i, { metric: { target: Math.max(1, Number(e.target.value) || 1) } })}
                      className={`${field} nums`} />
                  </label>
                  <label className="block text-sm text-soi-muted">De qué
                    <input maxLength={24} value={g.metric.unit} onChange={(e) => set(i, { metric: { unit: e.target.value } })} placeholder="pesos, libros, sesiones" className={field} />
                  </label>
                </div>
                <label className="mt-2 block text-sm text-soi-muted">Periodo
                  <select value={g.metric.period} onChange={(e) => set(i, { metric: { period: e.target.value as Metric['period'] } })} className={field}>
                    {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                </label>
                <p className="mt-3 text-[15px] font-medium">{metricLabel(g.metric)}</p>
                <p className="nums text-[14px] text-soi-muted">{breakdownLabel(g.metric)}</p>
              </fieldset>

              <label className="mt-4 block text-sm font-medium">Tu paso de esta semana
                <input maxLength={160} value={g.weekly} onChange={(e) => set(i, { weekly: e.target.value })} className={field} />
              </label>

              <fieldset className="mt-4 rounded-[14px] bg-soi-sidebar p-3">
                <legend className="px-1 text-sm font-medium">Para los días malos</legend>
                <label className="block text-sm text-soi-muted">Tu versión de 2 minutos
                  <input maxLength={160} value={g.tiny} onChange={(e) => set(i, { tiny: e.target.value })} className={field} />
                </label>
                <label className="mt-2 block text-sm text-soi-muted">Tu señal
                  <input maxLength={160} value={g.cue} onChange={(e) => set(i, { cue: e.target.value })} placeholder="Después de…" className={field} />
                </label>
                <label className="mt-2 block text-sm text-soi-muted">Si pasa esto…
                  <input maxLength={160} value={g.obstacle} onChange={(e) => set(i, { obstacle: e.target.value })} placeholder="Lo que te ha detenido antes" className={field} />
                </label>
                <label className="mt-2 block text-sm text-soi-muted">…entonces harás esto
                  <input maxLength={160} value={g.plan_b} onChange={(e) => set(i, { plan_b: e.target.value })} placeholder="Lo mínimo que sí harás" className={field} />
                </label>
                <p className="mt-2 px-1 text-[13px] text-soi-muted">Decidirlo antes, y no en el momento, es lo que sostiene un hábito cuando el día se complica. James Clear, «Atomic Habits» (2018), cap. 13.</p>
              </fieldset>

              <details className="mt-4">
                <summary className="press tap-target cursor-pointer list-none text-sm font-medium text-soi-accent">Tus 4 puntos de control</summary>
                <ol className="nums mt-2 flex flex-col gap-1.5 text-[15px]">
                  {cps.map((c) => <li key={c.on} className="text-soi-muted">{c.label}</li>)}
                </ol>
              </details>

              {goals.length > 1 && (
                <button type="button" onClick={() => setGoals((l) => l && l.filter((_, j) => j !== i))}
                  className="press tap-target mt-4 text-sm text-soi-muted underline">Quitar esta meta</button>
              )}
            </div>
          </section>
        );
      })}

      <p className="px-1 text-[13px] text-soi-muted">
        Máximo {MAX_GOALS} metas a la vez: intentar con más es la razón más común de no cumplir ninguna.
      </p>

      <button type="button" onClick={save} disabled={saving} className={buttonClass('primary', 'lg')}>
        {saving ? 'Guardando…' : `Guardar mis metas ${year}`}
      </button>
    </div>
  );
}
