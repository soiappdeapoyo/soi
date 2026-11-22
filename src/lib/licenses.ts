/**
 * Licencias de marketing (puro y testeado): links /l/<código> que regalan acceso a SOI —prueba de N días o SOI+
 * gratis— a cambio de una sola cosa: su opinión. La burbuja se le abre sola en fechas fijas desde que la activó
 * (`FEEDBACK_CHECKPOINTS`) y la campanita le recuerda; cada opinión queda ligada a la licencia.
 */

export type LicenseKind = 'trial' | 'free';

export type License = {
  id: string; code: string; name: string; channel: string | null; kind: LicenseKind; days: number | null;
  max_uses: number | null; uses: number; views: number; expires_at: string | null; active: boolean;
  notes: string | null; insights: string | null; insights_at: string | null; created_at: string;
};

export const CODE_RE = /^[a-z0-9]{6,16}$/;
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

/** Código corto, sin letras que se confunden (l, o, 0, 1). `bytes` = aleatorios (8 o más). */
export function codeFrom(bytes: Uint8Array, length = 8): string {
  return Array.from(bytes.slice(0, length), (b) => ALPHABET[b % ALPHABET.length]).join('');
}

/** Días desde que activó la licencia en los que se le pide su opinión. */
export const FEEDBACK_CHECKPOINTS = [1, 3, 7, 14, 30] as const;

const DAY = 86_400_000;

/**
 * La fecha de opinión que toca ahora (índice en `FEEDBACK_CHECKPOINTS`) o null. Si se saltó varias, solo la más
 * reciente (nunca dos seguidas). `step` = cuántas ya se le abrieron.
 */
export function dueCheckpoint(redeemedAt: string, step: number, now = Date.now()): number | null {
  const days = (now - Date.parse(redeemedAt)) / DAY;
  if (!Number.isFinite(days)) return null;
  let due: number | null = null;
  FEEDBACK_CHECKPOINTS.forEach((d, i) => { if (days >= d && i >= step) due = i; });
  return due;
}

/** Día de la licencia (1 = el día en que la activó). */
export function licenseDay(redeemedAt: string, now = Date.now()): number {
  return Math.max(1, Math.floor((now - Date.parse(redeemedAt)) / DAY) + 1);
}

export type LicenseState = 'ok' | 'inactive' | 'expired' | 'full';

/** ¿El link aún sirve? (La activación lo vuelve a revisar en la base, con la fila bloqueada.) */
export function licenseState(l: Pick<License, 'active' | 'expires_at' | 'max_uses' | 'uses'>, now = Date.now()): LicenseState {
  if (!l.active) return 'inactive';
  if (l.expires_at && Date.parse(l.expires_at) <= now) return 'expired';
  if (l.max_uses !== null && l.uses >= l.max_uses) return 'full';
  return 'ok';
}

/** Lo que regala, en palabras. */
export function offerLabel(l: Pick<License, 'kind' | 'days'>): string {
  if (l.kind === 'free') return 'SOI+ gratis';
  return `${l.days} ${l.days === 1 ? 'día' : 'días'} de SOI completo`;
}

export type RedeemResult = 'ok' | 'not_found' | 'inactive' | 'expired' | 'full' | 'already' | 'other' | 'plus' | 'persons' | 'error';

export const REDEEM_MESSAGES: Record<Exclude<RedeemResult, 'ok' | 'already'>, string> = {
  not_found: 'Este link no existe. Revisa que esté completo.',
  inactive: 'Este link ya no está activo.',
  expired: 'Este link ya venció.',
  full: 'Este link ya alcanzó su cupo.',
  other: 'Tu cuenta ya activó otro link de SOI.',
  plus: 'Ya tienes SOI+: no necesitas este link. ¡Gracias por estar aquí!',
  persons: 'Esta cuenta es de Háblame. Entra con otra cuenta de Google para usar SOI.',
  error: 'No pudimos activar tu acceso. Intenta de nuevo.',
};

export function isRedeemResult(v: unknown): v is RedeemResult {
  return typeof v === 'string' && ['ok', 'not_found', 'inactive', 'expired', 'full', 'already', 'other', 'plus', 'persons', 'error'].includes(v);
}

/** Avisos de la campanita: la bienvenida y cada fecha de opinión (`ref` único: no se repiten). */
export function welcomeNotification(l: Pick<License, 'id' | 'kind' | 'days'>) {
  return {
    kind: 'license' as const,
    ref: `license:${l.id}:welcome`,
    url: '/chat?nueva=1',
    title: `Tienes ${offerLabel(l)}`,
    body: 'A cambio solo te pedimos tu opinión. Usa SOI como quieras y, cuando la burbuja roja te pregunte, cuéntanos qué te gusta y qué cambiarías. Lo leemos todo y con eso mejoramos SOI.',
  };
}

export function checkpointNotification(licenseId: string, index: number) {
  const day = FEEDBACK_CHECKPOINTS[index]!;
  return {
    kind: 'license' as const,
    ref: `license:${licenseId}:d${day}`,
    url: '/hoy?opinion=1',
    title: day === 1 ? '¿Qué te pareció tu primer día?' : `¿Cómo vas con SOI? (día ${day})`,
    body: 'Dos líneas bastan: qué te está sirviendo y qué te estorba. Es lo único que te pedimos a cambio de tu acceso.',
  };
}
