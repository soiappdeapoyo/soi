import { cache } from 'react';
import { randomBytes } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/server';
import {
  checkpointNotification, CODE_RE, codeFrom, dueCheckpoint, isRedeemResult, welcomeNotification,
  type License, type RedeemResult,
} from '@/lib/licenses';

const COLUMNS = 'id, code, name, channel, kind, days, max_uses, uses, views, expires_at, active, notes, insights, insights_at, created_at';

export async function licenseByCode(code: string): Promise<License | null> {
  if (!CODE_RE.test(code)) return null;
  const { data } = await createAdminClient().from('marketing_licenses').select(COLUMNS).eq('code', code).maybeSingle();
  return (data as License | null) ?? null;
}

export async function bumpLicenseView(code: string) {
  const { error } = await createAdminClient().rpc('bump_license_view', { p_code: code });
  if (error) console.error('[licencias] vista', error.message);
}

export async function newLicenseCode(): Promise<string> {
  const db = createAdminClient();
  for (let i = 0; i < 5; i++) {
    const code = codeFrom(randomBytes(8));
    const { data } = await db.from('marketing_licenses').select('id').eq('code', code).maybeSingle();
    if (!data) return code;
  }
  throw new Error('no se pudo crear un código libre');
}

/** Activa la licencia para la cuenta (todo en `redeem_license`, 0050) y deja la bienvenida en la campanita. */
export async function redeemLicense(userId: string, code: string): Promise<RedeemResult> {
  if (!CODE_RE.test(code)) return 'not_found';
  const db = createAdminClient();
  const { data: profile } = await db.from('user_profiles').select('app_role, created_at').eq('user_id', userId).maybeSingle();
  if (profile?.app_role === 'persons') return 'persons';
  // Cuenta nueva = creada con este link (en los últimos 10 min); si no, ya usaba SOI y el link la reactivó.
  const created = Date.parse(String(profile?.created_at ?? ''));
  const newAccount = Number.isFinite(created) && Date.now() - created < 10 * 60_000;
  const { data, error } = await db.rpc('redeem_license', { p_code: code, p_user: userId, p_new: newAccount });
  if (error) { console.error('[licencias] activar', error.message); return 'error'; }
  const result = isRedeemResult(data) ? data : 'error';
  if (result === 'ok') {
    const license = await licenseByCode(code);
    if (license) {
      const { error: e } = await db.from('user_notifications').insert({ user_id: userId, ...welcomeNotification(license) });
      if (e && e.code !== '23505') console.error('[licencias] bienvenida', e.message);
    }
  }
  return result;
}

export type Redemption = { id: string; license_id: string; redeemed_at: string; prompt_step: number };

/** La licencia que activó la cuenta (una por petición). */
export const redemptionFor = cache(async (userId: string): Promise<Redemption | null> => {
  const { data } = await createAdminClient().from('license_redemptions').select('id, license_id, redeemed_at, prompt_step').eq('user_id', userId).maybeSingle();
  return (data as Redemption | null) ?? null;
});

/** Si toca una fecha de opinión, el aviso en la campanita (una vez por fecha). Devuelve si hay una pendiente. */
export async function ensureLicenseNotification(userId: string): Promise<boolean> {
  const r = await redemptionFor(userId);
  if (!r) return false;
  const due = dueCheckpoint(r.redeemed_at, r.prompt_step);
  if (due === null) return false;
  const { error } = await createAdminClient().from('user_notifications').insert({ user_id: userId, ...checkpointNotification(r.license_id, due) });
  if (error && error.code !== '23505') console.error('[licencias] aviso de opinión', error.message);
  return true;
}

/**
 * ¿Se abre sola la burbuja por la licencia? Si toca una fecha, la anota (aunque la cierre sin responder, esa fecha ya
 * pasó) con condición sobre el paso anterior, para que dos pestañas no la abran dos veces.
 */
export async function takeLicensePrompt(userId: string): Promise<{ day: number } | null> {
  const r = await redemptionFor(userId);
  if (!r) return null;
  const due = dueCheckpoint(r.redeemed_at, r.prompt_step);
  if (due === null) return null;
  const { data } = await createAdminClient().from('license_redemptions').update({ prompt_step: due + 1 })
    .eq('id', r.id).eq('prompt_step', r.prompt_step).select('id');
  if (!data?.length) return null;
  return { day: Math.max(1, Math.floor((Date.now() - Date.parse(r.redeemed_at)) / 86_400_000)) };
}
