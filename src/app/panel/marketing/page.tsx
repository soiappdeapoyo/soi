import Link from 'next/link';
import { requireAdmin } from '@/lib/admin/auth';
import { marketingOverview } from '@/lib/admin/marketing-data';
import { FEEDBACK_CHECKPOINTS, licenseState, offerLabel } from '@/lib/licenses';
import type { Rate } from '@/lib/admin/outcomes';
import { CopyLink, LicenseForm, ToggleLicense } from '@/components/admin/marketing';

const pct = (r: Rate) => (r.pct === null ? '–' : `${r.pct}%`);
const STATE = { ok: 'Activo', inactive: 'Pausado', expired: 'Vencido', full: 'Cupo lleno' } as const;

/**
 * Marketing: links de licencia (prueba de N días o SOI+ gratis) a cambio de opinión. Por link: cuántos lo abren y lo
 * activan, si se quedan (contando desde que lo activaron) y qué dicen en cada fecha de opinión.
 */
export default async function PanelMarketing() {
  await requireAdmin();
  const list = await marketingOverview();
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Marketing</h1>
        <p className="mt-1 text-sm text-soi-muted">
          Links que regalan acceso a SOI a cambio de una sola cosa: su opinión. La burbuja se les abre los días {FEEDBACK_CHECKPOINTS.join(', ')} desde que activan
          y la campanita se los recuerda. Volver = escribir en el chat o terminar un Moment.
        </p>
      </div>
      <section className="rounded-[20px] bg-white p-5 shadow-ring">
        <h2 className="mb-4 font-semibold">Nuevo link</h2>
        <LicenseForm />
      </section>
      <section className="overflow-x-auto rounded-[20px] bg-white p-5 shadow-ring">
        <h2 className="font-semibold">Links</h2>
        {list.length ? (
          <table className="nums mt-3 w-full min-w-[860px] text-sm">
            <thead className="text-left text-xs text-soi-muted">
              <tr>
                <th className="py-2 font-medium">Link</th><th className="font-medium">Regala</th><th className="font-medium">Abrieron</th><th className="font-medium">Activaron</th>
                <th className="font-medium" title="Escribieron o terminaron un Moment al día siguiente">Día 1</th>
                <th className="font-medium" title="Volvieron en los días 7–13">Semana 2</th>
                <th className="font-medium" title="Volvieron en los días 30–59">Mes 2</th>
                <th className="font-medium" title="De quienes ya pasaron el día 1, cuántos opinaron">Opinan</th>
                <th className="font-medium">Caritas</th><th />
              </tr>
            </thead>
            <tbody>
              {list.map((l) => {
                const s = l.stats;
                const state = licenseState(l);
                return (
                  <tr key={l.id} className="border-t border-black/[0.06] align-top">
                    <td className="py-3 pr-3">
                      <Link href={`/panel/marketing/${l.id}`} className="font-medium hover:underline">{l.name}</Link>
                      <div className="text-xs text-soi-muted">{[l.channel, STATE[state]].filter(Boolean).join(' · ')}</div>
                      <CopyLink code={l.code} />
                    </td>
                    <td className="py-3 pr-3">{offerLabel(l)}</td>
                    <td className="py-3 pr-3">{s.views}</td>
                    <td className="py-3 pr-3">{s.redeemed}{l.max_uses ? `/${l.max_uses}` : ''}<div className="text-xs text-soi-muted">{pct(s.conversion)} · {s.newAccounts} nuevas</div></td>
                    <td className="py-3 pr-3">{pct(s.d1)}<div className="text-xs text-soi-muted">{s.d1.num}/{s.d1.den}</div></td>
                    <td className="py-3 pr-3">{pct(s.d7)}<div className="text-xs text-soi-muted">{s.d7.num}/{s.d7.den}</div></td>
                    <td className="py-3 pr-3">{pct(s.d30)}<div className="text-xs text-soi-muted">{s.d30.num}/{s.d30.den}</div></td>
                    <td className="py-3 pr-3">{pct(s.feedback.respondents)}<div className="text-xs text-soi-muted">{s.feedback.total} opiniones</div></td>
                    <td className="py-3 pr-3">{s.feedback.avg ?? '–'}<span className="text-soi-muted">/4</span></td>
                    <td className="py-3 text-right"><ToggleLicense id={l.id} active={l.active} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <p className="mt-2 text-sm text-soi-muted">Aún no creas links.</p>}
      </section>
    </div>
  );
}
