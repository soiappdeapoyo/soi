import { computeOutcomes, type Activity, type Rate } from '@/lib/admin/outcomes';
import { redact } from '@/lib/admin/conversation-signals';
import { FEEDBACK_CHECKPOINTS } from '@/lib/licenses';

/**
 * /panel/marketing (puro y testeado): por cada link de licencia, cuántas personas lo abrieron y lo activaron, si se
 * quedan (día 1, semana 2, mes 2 y la curva por semana, contando desde que activaron: volver = escribir en el chat o
 * terminar un Moment), cuántas cumplen con opinar y qué dicen, en cada fecha de opinión. El texto con crisis nunca.
 */

export type RedemptionRow = { license_id: string; user_id: string; redeemed_at: string; new_account: boolean };
export type LicenseFeedback = {
  license_id: string; user_id: string | null; rating: number | null; liked: string | null; disliked: string | null;
  path: string | null; source: string; crisis: boolean; created_at: string;
};

const DAY = 86_400_000;
const rate = (num: number, den: number): Rate => ({ num, den, pct: den ? Math.round((num / den) * 100) : null });
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);

/** Tramos de la vida de la licencia: uno por fecha de opinión («día 1» = días 1–2, «día 3» = 3–6…). */
export function checkpointBucket(daysSince: number): number {
  let b = 0;
  FEEDBACK_CHECKPOINTS.forEach((d, i) => { if (daysSince >= d) b = i + 1; });
  return b; // 0 = antes del día 1
}
export const BUCKET_LABELS = ['Día 0', ...FEEDBACK_CHECKPOINTS.map((d) => `Día ${d}`)];

export const CURVE_WEEKS = 6;

/** Semana k: de quienes llevan k+1 semanas o más, cuántos volvieron en esa semana. */
export function weeklyCurve(redemptions: RedemptionRow[], activity: Activity[], now = Date.now(), weeks = CURVE_WEEKS): Rate[] {
  const by = new Map<string, number[]>();
  for (const a of activity) by.set(a.user_id, [...(by.get(a.user_id) ?? []), Date.parse(a.at)]);
  return Array.from({ length: weeks }, (_, k) => {
    const cohort = redemptions.filter((r) => now - Date.parse(r.redeemed_at) >= (k + 1) * 7 * DAY);
    const back = cohort.filter((r) => (by.get(r.user_id) ?? []).some((t) => {
      const d = Math.floor((t - Date.parse(r.redeemed_at)) / DAY);
      return d >= k * 7 && d <= k * 7 + 6;
    })).length;
    return rate(back, cohort.length);
  });
}

export function licenseStats(views: number, redemptions: RedemptionRow[], activity: Activity[], feedback: LicenseFeedback[], now = Date.now()) {
  const users = redemptions.map((r) => ({ id: r.user_id, created_at: r.redeemed_at }));
  const mine = new Set(users.map((u) => u.id));
  const acts = activity.filter((a) => mine.has(a.user_id));
  const o = computeOutcomes(users, acts, [], now);
  const redeemedAt = new Map(redemptions.map((r) => [r.user_id, Date.parse(r.redeemed_at)]));

  const ratings = feedback.map((f) => f.rating).filter((v): v is number => v !== null);
  const respondents = new Set(feedback.map((f) => f.user_id).filter((id): id is string => Boolean(id && mine.has(id))));
  // Quienes ya pasaron su primera fecha de opinión (día 1): ¿cumplen con opinar?
  const due = redemptions.filter((r) => now - Date.parse(r.redeemed_at) >= FEEDBACK_CHECKPOINTS[0] * DAY);

  const buckets = BUCKET_LABELS.map((label) => ({ label, n: 0, ratings: [] as number[] }));
  for (const f of feedback) {
    const at = f.user_id ? redeemedAt.get(f.user_id) : undefined;
    if (at === undefined) continue;
    const b = buckets[checkpointBucket(Math.floor((Date.parse(f.created_at) - at) / DAY))]!;
    b.n++;
    if (f.rating !== null) b.ratings.push(f.rating);
  }

  return {
    views,
    redeemed: redemptions.length,
    newAccounts: redemptions.filter((r) => r.new_account).length,
    conversion: rate(redemptions.length, Math.max(views, redemptions.length)),
    wrote: o.wroteFirst,
    activation: o.activation,
    d1: o.d1, d7: o.d7, d30: o.d30,
    curve: weeklyCurve(redemptions, acts, now),
    feedback: {
      total: feedback.length,
      respondents: rate([...respondents].filter((id) => due.some((r) => r.user_id === id)).length, due.length),
      avg: avg(ratings),
      positive: rate(ratings.filter((v) => v >= 3).length, ratings.length),
      distribution: [1, 2, 3, 4].map((v) => ratings.filter((x) => x === v).length),
      byCheckpoint: buckets.map((b) => ({ label: b.label, n: b.n, avg: avg(b.ratings) })),
      crisis: feedback.filter((f) => f.crisis).length,
    },
  };
}

export type LicenseStats = ReturnType<typeof licenseStats>;

/** Comentarios para leer (sin crisis), lo más reciente primero, con el día de la licencia en que se dijo. */
export function licenseComments(redemptions: RedemptionRow[], feedback: LicenseFeedback[], limit = 200) {
  const at = new Map(redemptions.map((r) => [r.user_id, Date.parse(r.redeemed_at)]));
  return feedback.filter((f) => !f.crisis && (f.liked || f.disliked))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, limit)
    .map((f) => {
      const from = f.user_id ? at.get(f.user_id) : undefined;
      return {
        rating: f.rating, liked: f.liked, disliked: f.disliked, path: f.path, createdAt: f.created_at,
        day: from === undefined ? null : Math.max(0, Math.floor((Date.parse(f.created_at) - from) / DAY)),
      };
    });
}

/** Lo que viaja a la IA: cifras y lo dicho, recortado y sin datos de contacto. */
export function insightsPrompt(name: string, s: LicenseStats, comments: ReturnType<typeof licenseComments>) {
  const lines = comments.slice(0, 80).map((c) => {
    const parts = [c.rating ? `carita ${c.rating}/4` : null, c.day !== null ? `día ${c.day}` : null, c.path].filter(Boolean).join(', ');
    return `- (${parts})${c.liked ? ` Le gusta: «${redact(c.liked, 300)}»` : ''}${c.disliked ? ` Cambiaría: «${redact(c.disliked, 300)}»` : ''}`;
  });
  const pct = (r: Rate) => (r.pct === null ? 's/d' : `${r.pct}% (${r.num}/${r.den})`);
  return [
    `Link: ${name}`,
    `Abrieron ${s.views}, activaron ${s.redeemed} (${s.newAccounts} cuentas nuevas).`,
    `Escribieron en su primera semana: ${pct(s.wrote)}. Primer Moment en 7 días: ${pct(s.activation)}.`,
    `Volvieron día 1: ${pct(s.d1)}; semana 2: ${pct(s.d7)}; mes 2: ${pct(s.d30)}.`,
    `Curva por semana: ${s.curve.map((r, i) => `S${i + 1} ${r.pct ?? '–'}%`).join(', ')}.`,
    `Opiniones: ${s.feedback.total}; cumplen con opinar ${pct(s.feedback.respondents)}; promedio ${s.feedback.avg ?? 's/d'}/4; por fecha: ${s.feedback.byCheckpoint.map((b) => `${b.label} ${b.n} (${b.avg ?? '–'})`).join(', ')}.`,
    '',
    'Comentarios:',
    ...(lines.length ? lines : ['(aún no hay comentarios escritos)']),
  ].join('\n');
}
