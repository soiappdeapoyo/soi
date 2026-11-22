import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/admin/auth';
import { marketingDetail } from '@/lib/admin/marketing-data';
import { licenseState, offerLabel } from '@/lib/licenses';
import { RATINGS } from '@/lib/feedback';
import { pageLabel } from '@/lib/analytics/nav';
import type { Rate } from '@/lib/admin/outcomes';
import { CopyLink, LicenseInsights, ToggleLicense } from '@/components/admin/marketing';

const pct = (r: Rate) => (r.pct === null ? '–' : `${r.pct}%`);
const when = (iso: string) => new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'America/Mexico_City' }).format(new Date(iso));
const STATE = { ok: 'Activo', inactive: 'Pausado', expired: 'Vencido', full: 'Cupo lleno' } as const;

function Bar({ r, label }: { r: Rate; label: string }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="flex h-28 w-10 items-end overflow-hidden rounded-lg bg-black/[0.04]" title={`${label}: ${r.num}/${r.den}`}>
        <div className="w-full rounded-lg bg-soi-accent" style={{ height: `${r.pct ?? 0}%` }} />
      </div>
      <span className="text-xs font-medium">{pct(r)}</span>
      <span className="text-[11px] text-soi-muted">{label}</span>
    </div>
  );
}

/** Un link de licencia: embudo, retención desde que lo activaron, opinión por fecha y lo que dicen (con lectura de la IA). */
export default async function PanelLicense({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await marketingDetail(id);
  if (!d) notFound();
  const { license: l, stats: s, comments } = d;
  const tiles = [
    { k: 'Abrieron el link', v: String(s.views) },
    { k: 'Activaron', v: `${s.redeemed}${l.max_uses ? `/${l.max_uses}` : ''}`, d: `${pct(s.conversion)} de quienes lo abrieron · ${s.newAccounts} cuentas nuevas` },
    { k: 'Escribieron (7 días)', v: pct(s.wrote), d: `${s.wrote.num}/${s.wrote.den}` },
    { k: 'Primer Moment (7 días)', v: pct(s.activation), d: `${s.activation.num}/${s.activation.den}` },
    { k: 'Volvieron día 1', v: pct(s.d1), d: `${s.d1.num}/${s.d1.den}` },
    { k: 'Semana 2', v: pct(s.d7), d: `${s.d7.num}/${s.d7.den}` },
    { k: 'Mes 2', v: pct(s.d30), d: `${s.d30.num}/${s.d30.den}` },
    { k: 'Cumplen con opinar', v: pct(s.feedback.respondents), d: `${s.feedback.total} opiniones` },
    { k: 'Caritas', v: s.feedback.avg === null ? '–' : `${s.feedback.avg}/4`, d: `${pct(s.feedback.positive)} les gusta o encanta` },
  ];
  const maxDist = Math.max(1, ...s.feedback.distribution);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href="/panel/marketing" className="text-sm text-soi-muted hover:underline">← Marketing</Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{l.name}</h1>
          <ToggleLicense id={l.id} active={l.active} />
        </div>
        <p className="mt-1 text-sm text-soi-muted">
          {[offerLabel(l), l.channel, STATE[licenseState(l)], `creado ${when(l.created_at)}`, l.expires_at ? `vence ${when(l.expires_at)}` : null].filter(Boolean).join(' · ')}
        </p>
        <CopyLink code={l.code} />
        {l.notes && <p className="mt-2 whitespace-pre-line text-sm">{l.notes}</p>}
      </div>

      <dl className="nums grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.k} className="rounded-[14px] bg-white p-4 shadow-ring">
            <dt className="text-xs text-soi-muted">{t.k}</dt>
            <dd className="mt-1 text-2xl font-semibold">{t.v}</dd>
            {t.d && <dd className="text-xs text-soi-muted">{t.d}</dd>}
          </div>
        ))}
      </dl>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-[20px] bg-white p-5 shadow-ring">
          <h2 className="font-semibold">Retención por semana</h2>
          <p className="text-xs text-soi-muted">De quienes llevan esa semana o más desde que activaron, cuántos volvieron en ella. Si la curva se aplana, hay valor.</p>
          <div className="nums mt-4 flex justify-around gap-2">{s.curve.map((r, i) => <Bar key={i} r={r} label={`S${i + 1}`} />)}</div>
        </section>
        <section className="rounded-[20px] bg-white p-5 shadow-ring">
          <h2 className="font-semibold">Opinión por fecha</h2>
          <p className="text-xs text-soi-muted">Cuántas opiniones y su carita promedio en cada tramo de la licencia.</p>
          <table className="nums mt-3 w-full text-sm">
            <tbody>
              {s.feedback.byCheckpoint.map((b) => (
                <tr key={b.label} className="border-t border-black/[0.06] first:border-0"><td className="py-1.5">{b.label}</td><td>{b.n} opiniones</td><td className="text-right">{b.avg ?? '–'}/4</td></tr>
              ))}
            </tbody>
          </table>
          <div className="mt-4 flex flex-col gap-1.5">
            {RATINGS.map((r, i) => (
              <div key={r.value} className="flex items-center gap-2 text-sm">
                <span aria-hidden="true">{r.emoji}</span><span className="w-24 text-soi-muted">{r.label}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/[0.04]"><div className="h-full rounded-full bg-soi-accent" style={{ width: `${(s.feedback.distribution[i]! / maxDist) * 100}%` }} /></div>
                <span className="nums w-8 text-right">{s.feedback.distribution[i]}</span>
              </div>
            ))}
          </div>
          {s.feedback.crisis > 0 && <p className="mt-3 text-xs text-soi-danger">{s.feedback.crisis} con señales de crisis (no se muestran; recibieron las líneas de ayuda).</p>}
        </section>
      </div>

      <section className="rounded-[20px] bg-white p-5 shadow-ring">
        <LicenseInsights id={l.id} initial={l.insights} at={l.insights_at} />
      </section>

      <section className="rounded-[20px] bg-white p-5 shadow-ring">
        <h2 className="font-semibold">Lo que dicen <span className="nums font-normal text-soi-muted">({comments.length})</span></h2>
        {comments.length ? (
          <ul className="mt-3 flex flex-col">
            {comments.map((c, i) => (
              <li key={i} className="border-t border-black/[0.06] py-3 text-sm first:border-0 first:pt-0">
                <div className="flex flex-wrap items-baseline gap-x-3 text-xs text-soi-muted">
                  {c.rating && <span aria-label={RATINGS[c.rating - 1]?.label}>{RATINGS[c.rating - 1]?.emoji}</span>}
                  {c.day !== null && <span className="nums">día {c.day}</span>}
                  {c.path && <span>{pageLabel(c.path)}</span>}
                  <span className="nums ml-auto">{when(c.createdAt)}</span>
                </div>
                {c.liked && <p className="mt-1"><span className="text-soi-muted">Le gusta: </span>{c.liked}</p>}
                {c.disliked && <p className="mt-1"><span className="text-soi-muted">Cambiaría: </span>{c.disliked}</p>}
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-soi-muted">Aún no hay comentarios escritos.</p>}
      </section>
    </div>
  );
}
