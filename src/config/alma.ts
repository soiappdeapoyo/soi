/**
 * Alma: la cara de SOI. Una chica en traje de gatita de peluche (diseño de origen: «Alma, Your Plush AI Companion»).
 * Cada expresión es una imagen de `public/alma/` recortada de esa hoja, sin fondo (WebP con transparencia).
 * Cada una se liga a un eslabón del principio SOI: Alma muestra cómo acompaña, no solo cómo se siente.
 */
export const ALMA_MOODS = {
  feliz:      { label: 'Feliz',      eslabon: 'emociones' },
  tranquila:  { label: 'Tranquila',  eslabon: 'emociones' },
  coqueta:    { label: 'Coqueta',    eslabon: 'emociones' },
  emocionada: { label: 'Emocionada', eslabon: 'resultados' },
  pensativa:  { label: 'Pensativa',  eslabon: 'pensamientos' },
  triste:     { label: 'Triste',     eslabon: 'emociones' },
  motivada:   { label: 'Motivada',   eslabon: 'acciones' },
  agradecida: { label: 'Agradecida', eslabon: 'resultados' },
  preocupada: { label: 'Preocupada', eslabon: 'pensamientos' },
} as const;

export type AlmaMood = keyof typeof ALMA_MOODS;

export const almaSrc = (mood: AlmaMood | 'hero') => `/alma/${mood}.webp`;

/** Preferencia local («Mostrar a Alma» en Ajustes). */
export const ALMA_PREF_KEY = 'soi:alma';
