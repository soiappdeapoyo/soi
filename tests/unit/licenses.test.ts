import { describe, expect, it } from 'vitest';
import { checkpointNotification, codeFrom, CODE_RE, dueCheckpoint, licenseDay, licenseState, offerLabel } from '@/lib/licenses';
import { checkpointBucket, licenseComments, licenseStats, weeklyCurve, type RedemptionRow } from '@/lib/admin/marketing';

const DAY = 86_400_000;
const NOW = Date.parse('2026-11-22T12:00:00Z');
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();

describe('licencias', () => {
  it('genera códigos válidos', () => {
    const code = codeFrom(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 255]));
    expect(code).toHaveLength(8);
    expect(CODE_RE.test(code)).toBe(true);
  });

  it('pide opinión en los días 1, 3, 7, 14 y 30, sin repetir y sin acumular', () => {
    expect(dueCheckpoint(ago(0.5), 0, NOW)).toBeNull();
    expect(dueCheckpoint(ago(1.2), 0, NOW)).toBe(0);
    expect(dueCheckpoint(ago(1.2), 1, NOW)).toBeNull();
    expect(dueCheckpoint(ago(8), 1, NOW)).toBe(2); // se saltó el día 3: solo el más reciente
    expect(dueCheckpoint(ago(8), 3, NOW)).toBeNull();
    expect(dueCheckpoint(ago(400), 5, NOW)).toBeNull();
    expect(licenseDay(ago(0.2), NOW)).toBe(1);
  });

  it('sabe si el link aún sirve', () => {
    const base = { active: true, expires_at: null, max_uses: null, uses: 3 };
    expect(licenseState(base, NOW)).toBe('ok');
    expect(licenseState({ ...base, active: false }, NOW)).toBe('inactive');
    expect(licenseState({ ...base, expires_at: ago(1) }, NOW)).toBe('expired');
    expect(licenseState({ ...base, max_uses: 3 }, NOW)).toBe('full');
  });

  it('describe la oferta y los avisos', () => {
    expect(offerLabel({ kind: 'trial', days: 14 })).toBe('14 días de SOI completo');
    expect(offerLabel({ kind: 'free', days: null })).toBe('SOI+ gratis');
    expect(checkpointNotification('x', 2).ref).toBe('license:x:d7');
  });
});

describe('métricas por link', () => {
  const reds: RedemptionRow[] = [
    { license_id: 'l', user_id: 'a', redeemed_at: ago(20), new_account: true },
    { license_id: 'l', user_id: 'b', redeemed_at: ago(20), new_account: false },
  ];
  const activity = [
    { user_id: 'a', at: ago(19), kind: 'message' as const },
    { user_id: 'a', at: ago(12), kind: 'moment' as const },
    { user_id: 'b', at: ago(20), kind: 'message' as const },
  ];
  const fb = [
    { license_id: 'l', user_id: 'a', rating: 4, liked: 'La voz guía me encanta', disliked: null, path: '/hoy', source: 'prompt', crisis: false, created_at: ago(19) },
    { license_id: 'l', user_id: 'a', rating: 2, liked: null, disliked: 'texto', path: '/hoy', source: 'prompt', crisis: true, created_at: ago(12) },
  ];

  it('tramos por fecha de opinión', () => {
    expect(checkpointBucket(0)).toBe(0);
    expect(checkpointBucket(1)).toBe(1);
    expect(checkpointBucket(8)).toBe(3);
    expect(checkpointBucket(45)).toBe(5);
  });

  it('retención contando desde que activaron', () => {
    const s = licenseStats(10, reds, activity, fb, NOW);
    expect(s.redeemed).toBe(2);
    expect(s.newAccounts).toBe(1);
    expect(s.conversion.pct).toBe(20);
    expect(s.d1).toEqual({ num: 1, den: 2, pct: 50 });
    expect(s.d7).toEqual({ num: 1, den: 2, pct: 50 });
    expect(s.feedback.respondents).toEqual({ num: 1, den: 2, pct: 50 });
    expect(s.feedback.avg).toBe(3);
    expect(s.feedback.crisis).toBe(1);
    expect(s.feedback.byCheckpoint[1]!.n).toBe(1);
  });

  it('curva por semana solo con cohortes con edad suficiente', () => {
    const c = weeklyCurve(reds, activity, NOW, 4);
    expect(c[0]).toEqual({ num: 2, den: 2, pct: 100 });
    expect(c[1]).toEqual({ num: 1, den: 2, pct: 50 });
    expect(c[3]!.den).toBe(0);
  });

  it('los comentarios con crisis no se muestran', () => {
    const c = licenseComments(reds, fb);
    expect(c).toHaveLength(1);
    expect(c[0]!.day).toBe(1);
  });
});
