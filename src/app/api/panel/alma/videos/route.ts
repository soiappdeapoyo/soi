import { createAdminClient } from '@/lib/supabase/server';
import { adminFromRequest, audit } from '@/lib/admin/auth';
import { ALMA_SKETCH_BUCKET } from '@/lib/admin/alma-sketches';
import {
  ALMA_CLIP_FRAME, ALMA_VIDEO_MODEL, ALMA_VIDEO_PREFIX, ALMA_VIDEO_RESOLUTION, ALMA_VIDEOS_KEY, clipPrompt, clipSpec, isOpenRouterUrl, parseVideoState, readJob,
  type AlmaVideoJob, type AlmaVideoState,
} from '@/lib/admin/alma-videos';

export const maxDuration = 60;
const API = 'https://openrouter.ai/api/v1/videos';

// El estado (trabajos y tomas elegidas) vive en app_settings (`alma_videos`, sin acceso para clientes);
// los videos, en el bucket privado run-media.
async function loadState(): Promise<AlmaVideoState> {
  const { data } = await createAdminClient().from('app_settings').select('value').eq('key', ALMA_VIDEOS_KEY).maybeSingle();
  return parseVideoState(data?.value);
}
async function saveState(s: AlmaVideoState, by: string) {
  return createAdminClient().from('app_settings').upsert({ key: ALMA_VIDEOS_KEY, value: s, updated_at: new Date().toISOString(), updated_by: by });
}

/** Si el trabajo sigue en OpenRouter, lo consulta; al terminar, baja el video y lo guarda en Storage. */
async function refresh(job: AlmaVideoJob, key: string): Promise<AlmaVideoJob> {
  if (job.status === 'completed' || job.status === 'failed' || !isOpenRouterUrl(job.pollingUrl)) return job;
  const r = await fetch(job.pollingUrl, { headers: { Authorization: `Bearer ${key}` }, redirect: 'error', signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!r?.ok) return job;
  const s = readJob(await r.json().catch(() => ({})));
  if (s.status === 'failed' || s.status === 'cancelled' || s.status === 'expired') return { ...job, status: 'failed', error: s.error ?? s.status };
  if (s.status !== 'completed' || !s.url) return { ...job, status: s.status === 'in_progress' ? 'in_progress' : job.status };
  // la copia sin firmar va con la clave (solo a OpenRouter); la firmada, sin clave
  const v = await fetch(s.url, { headers: isOpenRouterUrl(s.url) ? { Authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(40_000) }).catch(() => null);
  if (!v?.ok) return job;
  const bytes = Buffer.from(await v.arrayBuffer());
  const path = `${ALMA_VIDEO_PREFIX}/${job.clip}/${job.take}.mp4`;
  const bucket = createAdminClient().storage.from(ALMA_SKETCH_BUCKET);
  // run-media no lista video/mp4: se guarda como audio/mp4 (mismo archivo; el navegador lo reproduce igual)
  let up = await bucket.upload(path, bytes, { contentType: 'video/mp4', upsert: true });
  if (up.error) up = await bucket.upload(path, bytes, { contentType: 'audio/mp4', upsert: true });
  if (up.error) return { ...job, error: `No se pudo guardar: ${up.error.message}` };
  return { ...job, status: 'completed', video: path, cost: s.cost ?? job.cost ?? null, error: null };
}

/** Las tomas de cada clip (video firmado 1 h) y cuál se eligió; de paso actualiza las que están en proceso. */
export async function GET() {
  const admin = await adminFromRequest();
  if (!admin) return new Response('No encontrado', { status: 404 });
  const key = process.env.OPENROUTER_API_KEY ?? '';
  const state = await loadState();
  let changed = false;
  if (key) {
    state.jobs = await Promise.all(state.jobs.map(async (j) => {
      const n = await refresh(j, key);
      if (JSON.stringify(n) !== JSON.stringify(j)) changed = true;
      return n;
    }));
  }
  if (changed) await saveState(state, admin.id);
  const bucket = createAdminClient().storage.from(ALMA_SKETCH_BUCKET);
  const paths = state.jobs.map((j) => j.video).filter((p): p is string => Boolean(p));
  const { data: signed } = paths.length ? await bucket.createSignedUrls(paths, 3600) : { data: [] };
  const url = (p?: string | null) => (p ? signed?.find((s) => s.path === p)?.signedUrl ?? null : null);
  return Response.json({ items: state.jobs.map((j) => ({ ...j, url: url(j.video), chosen: state.chosen[j.clip] === j.take })) });
}

/** Manda a generar un clip ({ clip }): primer y último cuadro = su render de reposo sobre verde. */
export async function POST(req: Request) {
  const admin = await adminFromRequest();
  if (!admin) return new Response('No encontrado', { status: 404 });
  const { clip } = (await req.json().catch(() => ({}))) as { clip?: string };
  const spec = clipSpec(String(clip ?? ''));
  if (!spec) return Response.json({ ok: false, message: 'Clip desconocido.' }, { status: 400 });
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return Response.json({ ok: false, message: 'Falta OPENROUTER_API_KEY en el servidor.' }, { status: 500 });

  // el proveedor descarga el cuadro de la app: tiene que ser una URL pública (desde producción)
  const frame = `${new URL(req.url).origin}${ALMA_CLIP_FRAME}`;
  const model = ALMA_VIDEO_MODEL();
  const r = await fetch(API, {
    method: 'POST', redirect: 'error',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, prompt: clipPrompt(spec), duration: spec.seconds, resolution: ALMA_VIDEO_RESOLUTION, aspect_ratio: '1:1', generate_audio: false,
      frame_images: (['first_frame', 'last_frame'] as const).map((frame_type) => ({ type: 'image_url', image_url: { url: frame }, frame_type })),
    }),
    signal: AbortSignal.timeout(30_000),
  }).catch((e: Error) => ({ ok: false, status: 0, text: async () => e.message }) as unknown as Response);
  if (!r.ok) return Response.json({ ok: false, message: `OpenRouter no aceptó el clip (${r.status}): ${(await r.text().catch(() => '')).slice(0, 240)}` }, { status: 502 });
  const s = readJob(await r.json().catch(() => ({})));
  if (!s.id || !isOpenRouterUrl(s.pollingUrl)) return Response.json({ ok: false, message: 'OpenRouter no devolvió el trabajo.' }, { status: 502 });

  const job: AlmaVideoJob = {
    clip: spec.id, take: new Date().toISOString().replace(/[:.]/g, '-'), model, seconds: spec.seconds,
    jobId: s.id, pollingUrl: s.pollingUrl, status: 'pending', createdAt: new Date().toISOString(), cost: s.cost,
  };
  const state = await loadState();
  state.jobs = [job, ...state.jobs].slice(0, 120);
  const { error } = await saveState(state, admin.id);
  if (error) return Response.json({ ok: false, message: `No se pudo guardar el trabajo: ${error.message}` }, { status: 500 });
  await audit(admin.id, 'alma_video', null, { clip: spec.id, model, job: s.id });
  return Response.json({ ok: true, take: job.take });
}

/** Elige la toma que se usa en la app ({ clip, take }); `npm run alma:clips` procesa las elegidas. */
export async function PATCH(req: Request) {
  const admin = await adminFromRequest();
  if (!admin) return new Response('No encontrado', { status: 404 });
  const { clip, take } = (await req.json().catch(() => ({}))) as { clip?: string; take?: string };
  const state = await loadState();
  if (!state.jobs.some((j) => j.clip === clip && j.take === take && j.video)) return Response.json({ ok: false, message: 'Esa toma no existe o no ha terminado.' }, { status: 400 });
  // copia fija `<clip>/elegida.mp4`: la toma la encuentra `npm run alma:clips` sin leer la base de datos
  const job = state.jobs.find((j) => j.clip === clip && j.take === take)!;
  const bucket = createAdminClient().storage.from(ALMA_SKETCH_BUCKET);
  const { data: file } = await bucket.download(job.video!);
  if (!file) return Response.json({ ok: false, message: 'No se pudo leer la toma.' }, { status: 500 });
  const bytes = Buffer.from(await file.arrayBuffer()), dest = `${ALMA_VIDEO_PREFIX}/${clip}/elegida.mp4`;
  let up = await bucket.upload(dest, bytes, { contentType: 'video/mp4', upsert: true });
  if (up.error) up = await bucket.upload(dest, bytes, { contentType: 'audio/mp4', upsert: true });
  if (up.error) return Response.json({ ok: false, message: up.error.message }, { status: 500 });
  state.chosen[clip!] = take!;
  const { error } = await saveState(state, admin.id);
  if (error) return Response.json({ ok: false, message: error.message }, { status: 500 });
  await audit(admin.id, 'alma_video_elegida', null, { clip, take });
  return Response.json({ ok: true });
}
