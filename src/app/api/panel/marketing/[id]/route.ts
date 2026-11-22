import { z } from 'zod';
import { adminFromRequest, audit } from '@/lib/admin/auth';
import { createAdminClient } from '@/lib/supabase/server';

const Body = z.object({
  active: z.boolean().optional(),
  name: z.string().trim().min(1).max(80).optional(),
  maxUses: z.number().int().min(1).max(100_000).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

/** Pausar o reactivar un link, cambiar su nombre, cupo o notas. Quien ya lo activó conserva su acceso. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await adminFromRequest();
  if (!admin) return new Response('No encontrado', { status: 404 });
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !z.string().uuid().safeParse(id).success) return Response.json({ ok: false, message: 'Cambio inválido.' }, { status: 400 });
  const b = parsed.data;
  const update = {
    ...(b.active !== undefined ? { active: b.active } : {}),
    ...(b.name !== undefined ? { name: b.name } : {}),
    ...(b.maxUses !== undefined ? { max_uses: b.maxUses } : {}),
    ...(b.notes !== undefined ? { notes: b.notes || null } : {}),
  };
  if (!Object.keys(update).length) return Response.json({ ok: false, message: 'Nada que cambiar.' }, { status: 400 });
  const { error } = await createAdminClient().from('marketing_licenses').update(update).eq('id', id);
  if (error) return Response.json({ ok: false, message: 'No se pudo guardar.' }, { status: 500 });
  await audit(admin.id, 'editar_licencia', null, { id, ...update });
  return Response.json({ ok: true });
}
