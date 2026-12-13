import type { AlmaEvent } from '@/lib/alma';

/** Gestos (Web Animations API, solo transform: corren en el compositor y terminan solos). */
export const GESTURES: Record<AlmaEvent, { frames: Keyframe[]; ms: number }> = {
  hop: { ms: 620, frames: [
    { transform: 'translateY(0) scale(1, 1)' }, { transform: 'translateY(2px) scale(1.07, 0.92)', offset: 0.15 },
    { transform: 'translateY(-20px) scale(0.95, 1.06)', offset: 0.45 }, { transform: 'translateY(0) scale(1.06, 0.94)', offset: 0.8 },
    { transform: 'translateY(0) scale(1, 1)' }] },
  celebrate: { ms: 1100, frames: [
    { transform: 'translateY(0) rotate(0) scale(1)' }, { transform: 'translateY(3px) scale(1.08, 0.9)', offset: 0.1 },
    { transform: 'translateY(-26px) rotate(-8deg) scale(0.95, 1.07)', offset: 0.3 }, { transform: 'translateY(0) scale(1.07, 0.93)', offset: 0.5 },
    { transform: 'translateY(-16px) rotate(8deg)', offset: 0.7 }, { transform: 'translateY(0) rotate(0) scale(1)' }] },
  giggle: { ms: 560, frames: [
    { transform: 'rotate(0) scale(1)' }, { transform: 'rotate(-9deg) scale(1.06, 0.95)', offset: 0.2 }, { transform: 'rotate(8deg)', offset: 0.45 },
    { transform: 'rotate(-5deg)', offset: 0.7 }, { transform: 'rotate(0) scale(1)' }] },
  'glance-left': { ms: 900, frames: [{ transform: 'rotate(0)' }, { transform: 'rotate(-8deg) translateX(-3px)', offset: 0.3 }, { transform: 'rotate(-8deg) translateX(-3px)', offset: 0.6 }, { transform: 'rotate(0)' }] },
  'glance-right': { ms: 900, frames: [{ transform: 'rotate(0)' }, { transform: 'rotate(8deg) translateX(3px)', offset: 0.3 }, { transform: 'rotate(8deg) translateX(3px)', offset: 0.6 }, { transform: 'rotate(0)' }] },
  'lean-up': { ms: 520, frames: [{ transform: 'translateY(0) rotate(0)' }, { transform: 'translateY(-5px) rotate(-3deg)', offset: 0.35 }, { transform: 'translateY(0) rotate(0)' }] },
  'lean-down': { ms: 520, frames: [{ transform: 'translateY(0) rotate(0)' }, { transform: 'translateY(5px) rotate(3deg)', offset: 0.35 }, { transform: 'translateY(0) rotate(0)' }] },
  mood: { ms: 420, frames: [{ transform: 'scale(1)' }, { transform: 'scale(1.08, 0.93)', offset: 0.35 }, { transform: 'scale(1)' }] },
  // Escribes: asiente cortito, como diciendo «ajá».
  type: { ms: 260, frames: [{ transform: 'translateY(0) rotate(0)' }, { transform: 'translateY(2px) rotate(2deg) scale(1.02, 0.98)', offset: 0.4 }, { transform: 'translateY(0) rotate(0)' }] },
  // Se acerca a ti (la IA lo pide cuando quiere acompañar de cerca).
  closer: { ms: 1400, frames: [{ transform: 'scale(1) translateY(0)' }, { transform: 'scale(1.16) translateY(-4px)', offset: 0.3 }, { transform: 'scale(1.16) translateY(-4px)', offset: 0.7 }, { transform: 'scale(1) translateY(0)' }] },
  // Respira contigo: se infla lento y suelta.
  breathe: { ms: 4200, frames: [{ transform: 'scale(1)' }, { transform: 'scale(1.09, 1.07) translateY(-3px)', offset: 0.4 }, { transform: 'scale(1)' }] },
  // Enviaste: un saltito hacia ti, «¡recibido!».
  sent: { ms: 520, frames: [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(1px) scale(1.06, 0.94)', offset: 0.18 }, { transform: 'translateY(-12px) scale(0.97, 1.04)', offset: 0.5 }, { transform: 'translateY(0) scale(1)' }] },
};
