import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { after } from 'next/server';
import { Gift, MessageSquareHeart, Sparkles } from 'lucide-react';
import { LoginForm } from '@/components/auth/login-form';
import { getSessionUser } from '@/lib/supabase/server';
import { bumpLicenseView, licenseByCode } from '@/lib/licenses-server';
import { FEEDBACK_CHECKPOINTS, isRedeemResult, licenseState, offerLabel, REDEEM_MESSAGES } from '@/lib/licenses';

export const metadata: Metadata = { title: 'Tu acceso a SOI', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const STATE_MESSAGE = { inactive: REDEEM_MESSAGES.inactive, expired: REDEEM_MESSAGES.expired, full: REDEEM_MESSAGES.full } as const;

/**
 * Link de licencia (/panel/marketing): regala acceso a SOI —prueba de N días o SOI+ gratis— a cambio de su opinión.
 * Entra con Google y `/l/<código>/activar` la activa.
 */
export default async function LicensePage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ motivo?: string }> }) {
  const { code } = await params;
  const { motivo } = await searchParams;
  const license = await licenseByCode(code.toLowerCase());
  if (!license) notFound();
  after(() => bumpLicenseView(license.code));
  const { user } = await getSessionUser();
  const state = licenseState(license);
  const problem = isRedeemResult(motivo) && motivo !== 'ok' && motivo !== 'already' ? REDEEM_MESSAGES[motivo] : state !== 'ok' ? STATE_MESSAGE[state] : null;
  const activate = `/l/${license.code}/activar`;
  const offer = offerLabel(license);

  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <Link href="/" className="text-center text-4xl font-semibold">SOI.</Link>
      <p className="mt-2 text-center text-soi-muted">Diseña tu identidad. Vive tu propósito.</p>

      <section className="mt-8 rounded-[20px] bg-white p-5 shadow-ring">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-soi-accent-soft text-soi-accent"><Gift className="h-6 w-6" aria-hidden="true" /></span>
        <h1 className="mt-3 text-2xl font-semibold text-balance">Te regalamos {offer}</h1>
        <p className="mt-2 text-soi-muted">A cambio solo te pedimos una cosa: tu opinión.</p>
        <ul className="mt-4 flex flex-col gap-3 text-[15px]">
          <li className="flex gap-2.5"><Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-soi-accent" aria-hidden="true" />Cuéntale a SOI cómo llegas y te diseña prácticas para tu día, con voz guía.</li>
          <li className="flex gap-2.5"><MessageSquareHeart className="mt-0.5 h-4 w-4 shrink-0 text-soi-accent" aria-hidden="true" />
            Los días {FEEDBACK_CHECKPOINTS.slice(0, -1).join(', ')} y {FEEDBACK_CHECKPOINTS.at(-1)} te preguntaremos qué te sirve y qué cambiarías. Dos líneas bastan.</li>
        </ul>
        {license.kind === 'trial' && <p className="mt-4 text-xs text-soi-subtle">Al terminar tus {license.days} días sigues con el plan gratuito. No te pedimos tarjeta.</p>}
      </section>

      <div className="mt-6">
        {problem ? (
          <p role="alert" className="text-center text-sm text-soi-danger">{problem}</p>
        ) : user ? (
          <Link href={activate} className="press flex h-12 w-full items-center justify-center rounded-xl bg-soi-accent-fill font-medium text-white">Activar mi acceso</Link>
        ) : (
          <Suspense><LoginForm next={activate} /></Suspense>
        )}
        {problem && <Link href="/login" className="mt-4 block text-center text-sm text-soi-muted underline underline-offset-4">Entrar a SOI</Link>}
      </div>
    </main>
  );
}
