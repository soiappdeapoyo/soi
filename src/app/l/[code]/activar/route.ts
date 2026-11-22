import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { redeemLicense } from '@/lib/licenses-server';

/**
 * Vuelta del login de un link de licencia: la activa (una por cuenta, con cupo y vigencia revisados en la base) y
 * entra. Quien es nuevo va directo a contarle a SOI cómo llega; si algo no se puede, vuelve al link con el motivo.
 */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { origin } = new URL(request.url);
  const code = (await params).code.toLowerCase();
  const back = `${origin}/l/${encodeURIComponent(code)}`;
  const { user } = await getSessionUser();
  if (!user) return NextResponse.redirect(back);
  const result = await redeemLicense(user.id, code);
  if (result === 'ok' || result === 'already') return NextResponse.redirect(`${origin}${result === 'ok' ? '/chat?nueva=1' : '/hoy'}`);
  return NextResponse.redirect(`${back}?motivo=${result}`);
}
