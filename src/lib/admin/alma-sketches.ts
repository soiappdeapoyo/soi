/**
 * Bocetos de las partes de Alma para el animador de Rive (docs/alma-rive). Se generan desde /panel/alma con el
 * modelo de imágenes de OpenRouter (la clave vive solo en Vercel) usando sus renders como referencia, y se guardan
 * en el bucket privado `run-media` bajo `admin/alma/<lámina>/` (solo el servidor escribe y firma enlaces).
 */
export const ALMA_SKETCH_BUCKET = 'run-media';
export const ALMA_SKETCH_PREFIX = 'admin/alma';
export const ALMA_SKETCH_MODEL = () => process.env.AI_MODEL_IMAGE_OPENROUTER || 'google/gemini-2.5-flash-image';
/** Renders de la app que viajan como referencia (rutas públicas). */
export const ALMA_SKETCH_REFS = ['/alma/hero.webp', '/alma/feliz.webp', '/alma/pensativa.webp'];

const BASE = 'The reference images show the official character "Alma": a cute young girl in a fluffy pale pink-lavender plush cat-ear hoodie jumpsuit with pink inner ears, huge glossy brown eyes with lashes, rosy cheeks, a small nose, a glowing violet heart on the chest, thin glowing violet light lines on the suit, and a curled plush cat tail. Keep her EXACTLY the same character: same face proportions, same eyes, same colors, same soft 3D plush render style and warm lighting. Plain flat light grey background (#eeeeee), no text, no labels, no numbers, no watermark. This is a character model sheet for a 2D cut-out animation rig: every element must be clean, complete, fully visible and not overlapping other elements, with space between them.';

export const ALMA_SHEETS = [
  { id: 'cabeza', label: 'Cabeza (giros)', prompt: 'Head turnaround sheet: draw ONLY her head with the hood (no body), 5 views in a row, same size: full front, three-quarter turned left, profile left, three-quarter turned right, tilted down looking up. Gentle smile, eyes open.' },
  { id: 'ojos', label: 'Ojos y cejas', prompt: 'Eyes and eyebrows sheet: draw ONLY her eyes and eyebrows on small patches of her skin, as separate pairs in a grid: fully open, half closed (calm), closed with relaxed lids, happy closed eyes curved like ^^, wink, looking left, looking right, looking up, looking down, sad (inner eyebrows raised), worried, determined (eyebrows lowered inward), surprised. Keep the big glossy brown irises, highlights and lashes identical to the reference.' },
  { id: 'boca', label: 'Bocas (lip sync)', prompt: 'Mouth shapes sheet for lip sync. Do NOT draw the character, her face or her body: draw ONLY 12 small mouths, each centered on its own identical small rounded patch of her skin (same skin tone and blush as the reference), arranged in an exact grid of 4 columns by 3 rows, all the same size and evenly spaced. Row 1: closed gentle smile, closed neutral line, closed sad frown, slightly open smile. Row 2: wide open happy smile with upper teeth and tongue, viseme A (open, relaxed jaw), viseme E (wide, teeth showing), viseme I (narrow smile, teeth together). Row 3: viseme O (small round open mouth with a dark red inside and a hint of tongue, NO black ring, NO outline), viseme U (small pursed lips pushed forward), M/B/P (lips pressed together), F/V (upper teeth on the lower lip). Soft pink lips, dark red mouth interior, white upper teeth, pink tongue, same cute 3D plush render style.' },
  { id: 'brazos', label: 'Brazos y manos', prompt: 'Arms and hands sheet: draw ONLY her two arms in the plush sleeves, detached from the body, each complete from shoulder to hand, separated in a grid: left arm hanging down, right arm hanging down, arm raised straight up, arm bent with a small closed fist (fist pump), arm with open hand waving, arm bent with the hand touching the chin (thinking), both hands pressed together on the chest. Small cute hands with soft fingers coming out of fluffy cuffs.' },
  { id: 'cuerpo', label: 'Torso, piernas y cola', prompt: 'Body parts sheet: draw her torso WITHOUT head and WITHOUT arms (plush jumpsuit with the glowing violet heart and light lines, clean neck opening and shoulder openings), her two legs separately with the fluffy plush feet (one straight, one bent at the knee), the curled cat tail split into 4 separate segments in a row from base to tip, and the two hood cat ears separately (left and right).' },
  { id: 'poses', label: 'Poses por emoción', prompt: 'Key poses sheet: draw her FULL BODY exactly 6 times, arranged in 2 rows of 3, all the same size, fully visible with space between them, no props, no symbols, no question marks. Row 1: (1) waving hello with an open hand and a big smile; (2) celebrating, jumping with both arms raised and happy closed eyes like ^^; (3) thinking: one hand touching her chin, head tilted, eyes looking up to the side, small sideways mouth. Row 2: (4) grateful: both hands on the glowing heart, closed smiling eyes, rosy cheeks; (5) sad: drooping shoulders, arms hanging, ears down, head lowered, inner eyebrows raised, no tears; (6) motivated: one arm up in a fist pump, determined eyebrows lowered inward, confident smile. Count them: there must be exactly 6 figures.' },
] as const;

export type AlmaSheetId = (typeof ALMA_SHEETS)[number]['id'];

export function sheetPrompt(id: string): string | null {
  const s = ALMA_SHEETS.find((x) => x.id === id);
  return s ? `${BASE}\n\n${s.prompt}` : null;
}

/** «data:image/png;base64,…» → bytes y tipo (solo imágenes que el bucket acepta). */
export function decodeDataImage(url: string): { bytes: Buffer; type: string; ext: string } | null {
  const m = /^data:(image\/(png|jpeg|webp));base64,(.+)$/s.exec(url);
  if (!m) return null;
  return { bytes: Buffer.from(m[3]!, 'base64'), type: m[1]!, ext: m[2] === 'jpeg' ? 'jpg' : m[2]! };
}
