import { z } from 'zod';
import { adminFromRequest, audit } from '@/lib/admin/auth';
import { licenseInsights } from '@/lib/admin/marketing-data';
import { AllProvidersFailedError } from '@/lib/ai/fallback';

export const maxDuration = 120;

/** La IA lee las cifras y lo que dijeron quienes entraron por el link y escribe qué aprendimos (se guarda en el link). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await adminFromRequest();
  if (!admin) return new Response('No encontrado', { status: 404 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return Response.json({ ok: false, message: 'Link inválido.' }, { status: 400 });
  try {
    const res = await licenseInsights(id);
    if (!res) return Response.json({ ok: false, message: 'No encontré ese link.' }, { status: 404 });
    await audit(admin.id, 'licencia_ia', null, { id, provider: res.provider });
    return Response.json({ ok: true, text: res.text, provider: res.provider });
  } catch (e) {
    const detail = e instanceof AllProvidersFailedError ? e.message.slice(0, 300) : 'error desconocido';
    return Response.json({ ok: false, message: `La IA no pudo analizar ahora (${detail}).` }, { status: 503 });
  }
}
