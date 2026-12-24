import Link from 'next/link';
import { Target } from 'lucide-react';

export type GoalPlanResult = {
  ok: true;
  id: string;
  title: string;
  why: string;
  line: string;
  weekly: string;
  dueOn: string;
  tiny: string | null;
  cue: string | null;
  ifThen: string | null;
  milestones: { on: string; label: string }[];
  actions: string[];
  isMain: boolean;
};

/**
 * El plan de la meta, dentro de la conversación: lo que SOI acaba de guardar, con su número, el paso de
 * cada semana, el hábito para los días malos y los primeros cortes. Sin botón para crearla: ya está hecha
 * (la persona lo confirmó hablando); desde aquí solo se va a verla y moverla.
 */
export function GoalPlan({ g }: { g: GoalPlanResult }) {
  return (
    <section aria-labelledby={`goal-${g.id}`} className="mt-3 rounded-[20px] bg-soi-tray p-2">
      <div className="rounded-[16px] bg-white p-4 shadow-ring">
        <p className="flex items-center gap-2 text-xs font-medium text-soi-muted">
          <Target className="h-4 w-4 text-soi-accent" aria-hidden="true" />
          {g.isMain ? 'Tu meta principal' : 'Tu nueva meta'}
        </p>
        <h3 id={`goal-${g.id}`} className="mt-1.5 text-balance text-[18px] font-semibold leading-tight">{g.title}</h3>
        {g.why && <p className="mt-1.5 text-[15px] leading-relaxed text-soi-muted">{g.why}</p>}

        <dl className="nums mt-3 flex flex-col gap-1.5 text-[15px]">
          <div className="flex gap-2"><dt className="text-soi-muted">Hoy</dt><dd className="flex-1">{g.line}</dd></div>
          <div className="flex gap-2"><dt className="text-soi-muted">Cada semana</dt><dd className="flex-1 font-medium">{g.weekly}</dd></div>
          <div className="flex gap-2"><dt className="text-soi-muted">Para</dt><dd className="flex-1">{g.dueOn}</dd></div>
        </dl>

        {g.tiny && (
          <p className="mt-3 rounded-[12px] bg-soi-sidebar p-3 text-[15px]">
            <span className="text-soi-muted">Los días malos:</span> {g.tiny}{g.cue ? ` · ${g.cue}` : ''}
          </p>
        )}
        {g.ifThen && (
          <p className="mt-2 rounded-[12px] bg-soi-sidebar p-3 text-[15px]">
            <span className="text-soi-muted">Tu plan B:</span> {g.ifThen}
          </p>
        )}

        {g.actions.length > 0 && (
          <>
            <p className="mt-3 text-xs font-medium text-soi-muted">Lo que sigue</p>
            <ol className="mt-1 flex list-decimal flex-col gap-1 pl-5 text-[15px]">
              {g.actions.map((a, i) => <li key={i}>{a}</li>)}
            </ol>
          </>
        )}

        {g.milestones.length > 0 && (
          <>
            <p className="mt-3 text-xs font-medium text-soi-muted">Tus primeros cortes</p>
            <ul className="nums mt-1 flex flex-col gap-1 text-[15px] text-soi-muted">
              {g.milestones.map((m) => <li key={m.on}>{m.on}: {m.label}</li>)}
            </ul>
          </>
        )}

        <Link href="/metas" className="press tap-target mt-4 inline-flex h-11 items-center justify-center rounded-full bg-soi-ink px-5 text-[15px] font-medium text-white">
          Ver mi meta
        </Link>
      </div>
    </section>
  );
}
