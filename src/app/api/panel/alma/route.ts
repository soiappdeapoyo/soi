import { createAdminClient } from '@/lib/supabase/server';
import { adminFromRequest, audit } from '@/lib/admin/auth';
import { ALMA_SHEETS, ALMA_SKETCH_BUCKET, ALMA_SKETCH_MODEL, ALMA_SKETCH_PREFIX, ALMA_SKETCH_REFS, decodeDataImage, sheetPrompt } from '@/lib/admin/alma-sketches';

export const maxDuration = 120;

/** Bocetos guardados, con enlace firmado de 1 hora. */
export async function GET() {
  const admin = await adminFromRequest();
  if (!admin) return new Response('No encontrado', { status: 404 });
  const db = createAdminClient().storage.from(ALMA_SKETCH_BUCKET);
  const out: { sheet: string; path: string; url: string; at: string }[] = [];
  for (const s of ALMA_SHEETS) {
    const { data } = await db.list(`${ALMA_SKETCH_PREFIX}/${s.id}`, { limit: 50, sortBy: { column: 'created_at', order: 'desc' } });
    const paths = (data ?? []).filter((f) => f.id).map((f) => ({ path: `${ALMA_SKETCH_PREFIX}/${s.id}/${f.name}`, at: f.created_at ?? '' }));
    if (!paths.length) continue;
    const { data: signed } = await db.createSignedUrls(paths.map((p) => p.path), 3600);
    paths.forEach((p, i) => { const url = signed?.[i]?.signedUrl; if (url) out.push({ sheet: s.id, path: p.path, url, at: p.at }); });
  }
  return Response.json({ items: out });
}

/** Genera una lámina ({ sheet }) con OpenRouter usando los renders de Alma como referencia y la guarda. */
export async function POST(req: Request) {
  const admin = await adminFromRequest();
  if (!admin) return new Response('No encontrado', { status: 404 });
  const { sheet } = (await req.json().catch(() => ({}))) as { sheet?: string };
  const prompt = sheetPrompt(String(sheet ?? ''));
  if (!prompt) return Response.json({ ok: false, message: 'Lámina desconocida.' }, { status: 400 });
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return Response.json({ ok: false, message: 'Falta OPENROUTER_API_KEY en el servidor.' }, { status: 500 });

  const origin = new URL(req.url).origin;
  const refs = await Promise.all(ALMA_SKETCH_REFS.map(async (p) => {
    const r = await fetch(`${origin}${p}`);
    if (!r.ok) return null;
    return `data:${r.headers.get('content-type') || 'image/webp'};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
  }));

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: ALMA_SKETCH_MODEL(), modalities: ['image', 'text'], image_config: { aspect_ratio: '16:9' },
      messages: [{ role: 'user', content: [...refs.filter(Boolean).map((url) => ({ type: 'image_url', image_url: { url } })), { type: 'text', text: prompt }] }],
    }),
    signal: AbortSignal.timeout(110_000),
  }).catch((e: Error) => ({ ok: false, status: 0, json: async () => ({ error: { message: e.message } }) }) as unknown as Response);
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string }; usage?: { cost?: number }; choices?: { message?: { images?: { image_url?: { url?: string } }[] } }[] };
  const img = decodeDataImage(data.choices?.[0]?.message?.images?.[0]?.image_url?.url ?? '');
  if (!img) return Response.json({ ok: false, message: `El modelo no devolvió imagen (${res.status}${data.error?.message ? `: ${data.error.message.slice(0, 160)}` : ''}).` }, { status: 502 });

  const path = `${ALMA_SKETCH_PREFIX}/${sheet}/${new Date().toISOString().replace(/[:.]/g, '-')}.${img.ext}`;
  const { error } = await createAdminClient().storage.from(ALMA_SKETCH_BUCKET).upload(path, img.bytes, { contentType: img.type });
  if (error) return Response.json({ ok: false, message: `No se pudo guardar: ${error.message}` }, { status: 500 });
  await audit(admin.id, 'alma_boceto', null, { sheet, path, cost: data.usage?.cost ?? null });
  return Response.json({ ok: true, path, cost: data.usage?.cost ?? null });
}
