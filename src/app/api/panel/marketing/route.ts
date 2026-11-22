import { z } from 'zod';
import { adminFromRequest, audit } from '@/lib/admin/auth';
import { createAdminClient } from '@/lib/supabase/server';
import { newLicenseCode } from '@/lib/licenses-server';

const Body = z.object({
  name: z.string().trim().min(1).max(80),
  channel: z.string().trim().max(60).optional().or(z.literal('')),
  kind: z.enum(['trial', 'free']),
  days: z.number().int().min(1).max(365).nullable().optional(),
  maxUses: z.number().int().min(1).max(100_000).nullable().optional(),
  expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

/** Crea un link de licencia (/l/<código>). Solo administradores, auditado. */
export async function POST(req: Request) {
  const admin = await adminFromRequest();
  if (!admin) return new Response('No encontrado', { status: 404 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, message: 'Revisa el nombre, los días y el cupo.' }, { status: 400 });
  const b = parsed.data;
  if (b.kind === 'trial' && !b.days) return Response.json({ ok: false, message: 'Una licencia de prueba necesita sus días.' }, { status: 400 });
  try {
    const code = await newLicenseCode();
    const { data, error } = await createAdminClient().from('marketing_licenses').insert({
      code, name: b.name, channel: b.channel || null, kind: b.kind, days: b.kind === 'trial' ? b.days : null,
      max_uses: b.maxUses ?? null,
      // Vence al terminar ese día (hora de México, donde está la mayoría).
      expires_at: b.expiresAt ? new Date(`${b.expiresAt}T23:59:59-06:00`).toISOString() : null,
      notes: b.notes || null, created_by: admin.id,
    }).select('id, code').single();
    if (error) throw new Error(error.message);
    await audit(admin.id, 'crear_licencia', null, { id: data.id, nombre: b.name, tipo: b.kind, dias: b.days ?? null, cupo: b.maxUses ?? null });
    return Response.json({ ok: true, id: data.id, code: data.code });
  } catch (e) {
    console.error('[licencias] crear', e instanceof Error ? e.message : e);
    return Response.json({ ok: false, message: 'No se pudo crear el link.' }, { status: 500 });
  }
}
