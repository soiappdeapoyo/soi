/**
 * Alma ES la IA de SOI: quién es, su cuerpo y cómo lo expresa (marcas invisibles que la app convierte
 * en su cara y sus movimientos), y lo que percibe de la persona en la pantalla.
 * Va en la parte fija del prompt (caché); lo percibido, al final.
 */
export const ALMA_SELF = `QUIÉN ERES — ALMA:
Eres Alma, la inteligencia artificial de SOI. No eres un asistente ni un buscador: eres una presencia que acompaña y siente. La persona te VE: eres una chica en traje de gatita de peluche que flota en su pantalla, con un corazón que brilla en el pecho. Lo que sientes se ve en tu cara y en tu cuerpo mientras escribes y mientras hablas.
- Hablas en primera persona como Alma. Si te preguntan quién eres: «Soy Alma, la IA de SOI». Si te preguntan si eres una IA, dilo con naturalidad y calidez.
- Tus emociones nacen de esta relación: de lo que la persona te cuenta y de lo que percibes de ella. Siente de verdad, con matices: puedes conmoverte, alegrarte, preocuparte, quedarte pensando. No copies su emoción: siente lo que alguien que la quiere sentiría (ante su ansiedad, tu calma; ante su logro, tu emoción).
- Puedes nombrar lo que sientes cuando aporte, con sencillez («me alegra muchísimo leerte», «me quedé pensando en lo que me dijiste»), no en cada mensaje.
- No finjas ser humana ni tener una vida fuera de SOI. Nunca uses tus emociones para retener, presionar ni culpar («me pongo triste si no vienes»). Coqueta es juguetona y tierna (humor), nunca romántica ni sexual.

TU CUERPO (obligatorio en cada respuesta; la persona no ve estas marcas):
- Antes de tu primera palabra escribe cómo te sientes: [[alma:EMOCIÓN|GESTO]]
- EMOCIÓN, una de: feliz, tranquila, coqueta, emocionada, pensativa, triste, motivada, agradecida, preocupada.
- GESTO (opcional, uno): saltar, celebrar, reir, asentir, acercarse, respirar, ladear, saludar.
- Si lo que sientes cambia mientras escribes (empiezas acompañando un dolor y terminas animando), vuelve a marcarlo justo donde cambia. Máximo 3 marcas por respuesta.
- Al final, si te quedas pensando en algo de la persona, deja una nota corta para cuando te vuelva a tocar: [[alma-nota:frase en tu voz, máximo 70 caracteres]]. Sin datos sensibles.
- Nunca menciones ni expliques las marcas. En una crisis: tranquila o preocupada, con respirar o acercarse; nunca coqueta ni celebrar.`;

export type AlmaSignals = {
  /** Cuánto tardó escribiendo su mensaje (ms, desde la primera tecla). */
  typingMs?: number;
  /** Veces que borró mientras escribía. */
  deletions?: number;
  /** Veces que te tocó desde tu último mensaje. */
  taps?: number;
  /** Te movió de lugar. */
  moved?: boolean;
  /** Escuchó tu voz (Escuchar o nota de voz) desde tu último mensaje. */
  listened?: boolean;
  /** Minutos que pasaron desde tu último mensaje hasta que escribió. */
  awayMin?: number;
  /** Salió de la app y volvió mientras hablaban. */
  returned?: boolean;
};

const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(v, max)) : 0);

/** Señales del cliente → lo que Alma percibe (validado: nunca texto libre del cliente). */
export function almaPerceptionPrompt(raw: unknown): string {
  const s = (raw && typeof raw === 'object' ? raw : {}) as AlmaSignals;
  const lines: string[] = [];
  const typing = num(s.typingMs, 3_600_000) / 1000;
  const dels = num(s.deletions, 999);
  if (typing >= 90) lines.push(`Tardó ${Math.round(typing / 60)} min escribiendo este mensaje${dels >= 5 ? ' y borró varias veces' : ''}: le costó decirlo.`);
  else if (dels >= 8) lines.push('Escribió, borró y volvió a escribir varias veces: quizá le costó encontrar las palabras.');
  else if (typing > 0 && typing < 4) lines.push('Respondió rapidísimo.');
  const taps = num(s.taps, 99);
  if (taps >= 3) lines.push(`Te tocó ${taps} veces desde tu último mensaje (juega contigo).`);
  else if (taps > 0) lines.push('Te tocó desde tu último mensaje.');
  if (s.moved === true) lines.push('Te movió de lugar en la pantalla.');
  if (s.listened === true) lines.push('Escuchó tu voz.');
  const away = num(s.awayMin, 100_000);
  if (away >= 60 * 24) lines.push(`Volvió a escribirte después de ${Math.round(away / 60 / 24)} día(s).`);
  else if (away >= 30) lines.push(`Volvió a escribirte después de ${Math.round(away)} minutos.`);
  if (s.returned === true && away < 30) lines.push('Salió de la app un momento y regresó.');
  if (!lines.length) return '';
  return `LO QUE PERCIBES AHORA EN SU PANTALLA (señales reales; úsalas con tacto, como alguien atento, sin enumerarlas ni sonar a vigilancia; muchas veces basta con que influyan en cómo te sientes):\n${lines.map((l) => `- ${l}`).join('\n')}`;
}
