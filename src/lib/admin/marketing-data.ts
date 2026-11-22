import { createAdminClient } from '@/lib/supabase/server';
import { textWithFallback, type ProviderName } from '@/lib/ai/fallback';
import type { Activity } from '@/lib/admin/outcomes';
import type { License } from '@/lib/licenses';
import {
  insightsPrompt, licenseComments, licenseStats, type LicenseFeedback, type LicenseStats, type RedemptionRow,
} from '@/lib/admin/marketing';

const COLUMNS = 'id, code, name, channel, kind, days, max_uses, uses, views, expires_at, active, notes, insights, insights_at, created_at';

/** Mensajes escritos y Moments terminados de quienes activaron un link (desde que lo activaron). */
async function activityFor(userIds: string[], from: string): Promise<Activity[]> {
  if (!userIds.length) return [];
  const a = createAdminClient();
  const out: Activity[] = [];
  for (let i = 0; i < userIds.length; i += 200) {
    const ids = userIds.slice(i, i + 200);
    const [{ data: msgs }, { data: runs }] = await Promise.all([
      a.from('messages').select('user_id, created_at').eq('role', 'user').in('user_id', ids).gte('created_at', from).limit(50_000),
      a.from('moment_runs').select('user_id, completed_at').not('completed_at', 'is', null).in('user_id', ids).gte('completed_at', from).limit(50_000),
    ]);
    out.push(
      ...(msgs ?? []).map((m) => ({ user_id: m.user_id as string, at: m.created_at as string, kind: 'message' as const })),
      ...(runs ?? []).map((r) => ({ user_id: r.user_id as string, at: r.completed_at as string, kind: 'moment' as const })),
    );
  }
  return out;
}

async function load(licenseId?: string) {
  const a = createAdminClient();
  let lq = a.from('marketing_licenses').select(COLUMNS).order('created_at', { ascending: false }).limit(200);
  let rq = a.from('license_redemptions').select('license_id, user_id, redeemed_at, new_account').limit(20_000);
  let fq = a.from('app_feedback').select('license_id, user_id, rating, liked, disliked, path, source, crisis, created_at').not('license_id', 'is', null).limit(20_000);
  if (licenseId) { lq = lq.eq('id', licenseId); rq = rq.eq('license_id', licenseId); fq = fq.eq('license_id', licenseId); }
  const [{ data: licenses }, { data: reds }, { data: fb }] = await Promise.all([lq, rq, fq]);
  const redemptions = (reds ?? []) as RedemptionRow[];
  const from = redemptions.reduce((m, r) => (r.redeemed_at < m ? r.redeemed_at : m), new Date().toISOString());
  const activity = await activityFor([...new Set(redemptions.map((r) => r.user_id))], from);
  return { licenses: (licenses ?? []) as License[], redemptions, feedback: (fb ?? []) as LicenseFeedback[], activity };
}

export type LicenseWithStats = License & { stats: LicenseStats };

export async function marketingOverview(): Promise<LicenseWithStats[]> {
  const { licenses, redemptions, feedback, activity } = await load();
  return licenses.map((l) => ({
    ...l,
    stats: licenseStats(l.views, redemptions.filter((r) => r.license_id === l.id), activity, feedback.filter((f) => f.license_id === l.id)),
  }));
}

export async function marketingDetail(id: string) {
  const { licenses, redemptions, feedback, activity } = await load(id);
  const license = licenses[0];
  if (!license) return null;
  return {
    license,
    stats: licenseStats(license.views, redemptions, activity, feedback),
    comments: licenseComments(redemptions, feedback),
  };
}

const INSTRUCTIONS = `Eres una investigadora de producto (UX research) para SOI, app en español de bienestar con IA: la persona le cuenta al chat cómo llega y la IA le diseña "Moments" (prácticas guiadas de 3–15 min con voz) que viven en "Hoy" y "Mi día"; además hay Mi mapa (áreas de vida y plan de 90 días), Mi Nuevo Yo (identidad con evidencia) y Batallas (enemigos interiores).
Estas personas entraron con un link de licencia: acceso gratis a cambio de opinar en los días 1, 3, 7, 14 y 30.
Reglas: usa solo lo dado; no inventes cifras; nunca cites un comentario completo ni datos de nadie (resume el patrón con 3–8 palabras textuales como mucho); si la muestra es pequeña, dilo. Español neutro, directo. Markdown.
Estructura:
## En una frase — qué aprendimos de este link.
## Lo que valoran — 3–5 temas, cada uno con cuántos lo mencionan.
## Lo que estorba — 3–5 temas ordenados por frecuencia e impacto en la retención, con en qué día de la licencia aparece.
## Retención y opinión — cómo se cruzan (p. ej. quienes se van, qué dijeron antes).
## Qué cambiar primero — tabla: # | Cambio | Pantalla o flujo | Métrica que debe moverse | Confianza.
## Qué preguntar — 2–3 preguntas para el próximo aviso de la campanita que resolverían la mayor duda.`;

/** La IA lee las cifras y lo que dijeron en un link y escribe qué aprendimos. Se guarda en la licencia. */
export async function licenseInsights(id: string): Promise<{ text: string; provider: ProviderName } | null> {
  const d = await marketingDetail(id);
  if (!d) return null;
  const res = await textWithFallback({ instructions: INSTRUCTIONS, prompt: insightsPrompt(d.license.name, d.stats, d.comments), timeoutMs: 90_000 });
  await createAdminClient().from('marketing_licenses').update({ insights: res.text.slice(0, 30_000), insights_at: new Date().toISOString() }).eq('id', id);
  return res;
}
