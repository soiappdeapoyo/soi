'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, Phone } from 'lucide-react';
import { Cta } from '@/components/landing/cta';
import { Thinking } from '@/components/chat/thinking';
import { LandingAlma } from '@/components/landing/landing-alma';
import { type AlmaMood } from '@/config/alma';
import { track } from '@/components/providers/analytics';
import { trackFunnel, visitorId } from '@/lib/analytics/funnel-client';
import {
  GOAL_MAX_USER_MESSAGES, GOAL_STARTERS, goalChatPhase, goalDraftLoginHref,
  type DraftPlan, type LandingMessage,
} from '@/lib/goal-chat';

type Saved = { messages: LandingMessage[]; plan: (DraftPlan & { id: string }) | null; resources?: { name: string; phone: string }[] | null };

const STORE = 'soi:goal-chat';
const load = (): Saved | null => { try { return JSON.parse(localStorage.getItem(STORE) ?? 'null') as Saved | null; } catch { return null; } };
const save = (s: Saved) => { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* sin almacenamiento: sigue funcionando */ } };

/**
 * El chat de la landing, orientado al año que entra: la persona dice qué quiere lograr y SOI le arma el plan
 * COMPLETO —número, fecha, el paso de cada semana y qué hacer los días malos— antes de pedirle nada. Eso es
 * lo que convierte: demostrar el valor primero y pedir la cuenta solo para guardarlo.
 */
export function GoalChat() {
  const [messages, setMessages] = useState<LandingMessage[]>([]);
  const [plan, setPlan] = useState<(DraftPlan & { id: string }) | null>(null);
  const [chips, setChips] = useState<string[]>([]);
  const [resources, setResources] = useState<Saved['resources']>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [mood, setMood] = useState<AlmaMood>('feliz');
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const s = load();
    if (s?.messages?.length) { setMessages(s.messages); setPlan(s.plan); setResources(s.resources ?? null); }
    trackFunnel('goal_view');
  }, []);

  useEffect(() => { save({ messages, plan, resources }); }, [messages, plan, resources]);

  const mine = messages.filter((m) => m.role === 'user').length;
  const closed = Boolean(plan) || Boolean(resources) || mine >= GOAL_MAX_USER_MESSAGES + 1;

  async function send(text: string) {
    const clean = text.trim();
    if (!clean || busy) return;
    const history = [...messages, { role: 'user' as const, text: clean }];
    setMessages(history);
    setInput('');
    setChips([]);
    setError(null);
    setBusy(true);
    setMood(goalChatPhase(history) === 'design' ? 'emocionada' : 'pensativa');
    if (history.length === 1) track('goal_chat_started');

    try {
      const res = await fetch('/api/goal-chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history, vid: visitorId(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      });
      const data = await res.json();
      if (data.error) { setError(data.error); setBusy(false); return; }
      if (data.mood) setMood(data.mood as AlmaMood);
      if (data.crisis) {
        setResources(data.resources ?? null);
        setMessages([...history, { role: 'assistant', text: data.reply }]);
      } else if (data.plan && data.id) {
        setPlan({ ...(data.plan as DraftPlan), id: data.id as string });
        track('goal_chat_plan', { source: data.source ?? 'ai' });
      } else if (data.reply) {
        setMessages([...history, { role: 'assistant', text: data.reply }]);
        setChips(Array.isArray(data.chips) ? data.chips.slice(0, 3) : []);
      }
    } catch {
      setError('Se cayó la conexión. Vuelve a intentarlo.');
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-3">
      <LandingAlma mood={mood} thinking={busy} listening={!busy && input.trim().length > 0} speech={null} />

      {messages.map((m, i) => (
        <p key={i} className={m.role === 'user'
          ? 'ml-auto max-w-[85%] rounded-[18px] rounded-br-md bg-white/15 px-4 py-2.5 text-[15px] text-white'
          : 'max-w-[90%] text-pretty text-[16px] leading-relaxed text-white/90'}>{m.text}</p>
      ))}

      {busy && !plan && <Thinking text={messages.filter((m) => m.role === 'user').at(-1)?.text ?? ''} />}

      {resources && (
        <ul className="flex flex-col gap-2 rounded-[18px] bg-white/10 p-4">
          {resources.map((r) => (
            <li key={r.phone}>
              <a href={`tel:${r.phone.replace(/\s/g, '')}`} className="press flex items-center gap-2 text-[15px] text-white underline">
                <Phone className="h-4 w-4" aria-hidden="true" /> {r.name} · {r.phone}
              </a>
            </li>
          ))}
        </ul>
      )}

      {/* El plan, completo y gratis, antes de pedir nada. Es la demostración: sin esto solo es una promesa. */}
      {plan && (
        <section aria-labelledby="plan-h" className="rounded-[20px] bg-white p-5 text-soi-ink shadow-raised">
          <p className="text-xs font-medium text-soi-muted">Tu plan</p>
          <h3 id="plan-h" className="mt-1 text-balance text-[20px] font-semibold leading-tight">{plan.title}</h3>
          {plan.why && <p className="mt-1.5 text-[15px] leading-relaxed text-soi-muted">{plan.why}</p>}

          <dl className="nums mt-3 flex flex-col gap-1.5 text-[15px]">
            <div className="flex gap-2"><dt className="text-soi-muted">Cada semana</dt><dd className="flex-1 font-medium">{plan.weekly}</dd></div>
            <div className="flex gap-2"><dt className="text-soi-muted">Para</dt><dd className="flex-1">{plan.dueOn}</dd></div>
          </dl>

          {plan.tiny && <p className="mt-3 rounded-[12px] bg-soi-sidebar p-3 text-[15px]"><span className="text-soi-muted">Los días malos:</span> {plan.tiny}</p>}
          {plan.ifThen && <p className="mt-2 rounded-[12px] bg-soi-sidebar p-3 text-[15px]"><span className="text-soi-muted">Tu plan B:</span> {plan.ifThen}</p>}

          {plan.actions.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1.5">
              {plan.actions.map((a, i) => (
                <li key={i} className="flex items-start gap-2 text-[15px]">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-soi-accent" aria-hidden="true" /> {a.title}
                </li>
              ))}
            </ul>
          )}

          {plan.milestones.length > 0 && (
            <ul className="nums mt-3 flex flex-col gap-1 text-[14px] text-soi-muted">
              {plan.milestones.map((m) => <li key={m.on}>{m.on}: {m.label}</li>)}
            </ul>
          )}

          <Cta href={goalDraftLoginHref(plan.id)} where="meta:plan"
            className="press mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-soi-ink text-base font-semibold text-white hover:bg-soi-ink/90">
            Guardar mi meta y empezar
          </Cta>
          <p className="mt-2 text-center text-[13px] text-soi-muted">Tu plan ya está hecho. Al entrar queda guardado y SOI te acompaña cada semana.</p>
        </section>
      )}

      {error && <p className="text-[15px] text-white/80">{error}</p>}

      {!closed && (
        <>
          {/* Blanco sobre el héroe oscuro: tiene que ser lo más visible de la pantalla. En gris translúcido
              nadie encontraba dónde escribir, y es el único lugar donde empieza todo. */}
          <form onSubmit={(e) => { e.preventDefault(); void send(input); }}
            className="flex items-end gap-2 rounded-[22px] bg-white p-2 shadow-raised focus-within:ring-2 focus-within:ring-soi-accent-fill">
            <label htmlFor="goal-input" className="sr-only">¿Qué quieres lograr?</label>
            <textarea id="goal-input" ref={box} rows={messages.length ? 1 : 2} value={input} maxLength={600}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(input); } }}
              placeholder={messages.length ? 'Escribe tu respuesta…' : 'Escribe aquí qué quieres lograr…'}
              className="max-h-32 flex-1 resize-none bg-transparent px-3 py-2.5 text-[16px] text-soi-ink outline-none placeholder:text-soi-muted" />
            <button type="submit" disabled={busy || !input.trim()} aria-label="Enviar"
              className="press tap-target grid h-11 w-11 shrink-0 place-items-center rounded-full bg-soi-ink text-white disabled:opacity-30">
              <ArrowUp className="h-5 w-5" aria-hidden="true" />
            </button>
          </form>

          {(chips.length > 0 || messages.length === 0) && (
            <div className="flex flex-wrap gap-2">
              {(chips.length > 0 ? chips : GOAL_STARTERS).map((c) => (
                <button key={c} type="button" disabled={busy} onClick={() => send(c)}
                  className="press tap-target rounded-full bg-white/90 px-4 py-2 text-[15px] font-medium text-soi-ink hover:bg-white">
                  {c}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
