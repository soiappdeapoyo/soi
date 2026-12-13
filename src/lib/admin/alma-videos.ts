/**
 * Microvideos de Alma generados con IA (OpenRouter, modelos de video) desde /panel/alma.
 * Todos parten Y terminan en el mismo cuadro: su render de reposo sobre verde croma (`/alma/clip-frame.jpg`,
 * lo genera `scripts/alma-clip-frame.cjs`). Así cada clip se repite sin salto, se encadena con cualquier otro
 * y con el muñeco en vivo (que usa ese mismo render), y el fondo verde se quita al procesarlos con Remotion
 * (`remotion/`, `npm run alma:clips`). Los videos van a `run-media/admin/alma/videos/<clip>/<toma>.mp4`; los trabajos y las tomas elegidas, a
 * `app_settings` (`alma_videos`).
 */
export const ALMA_VIDEO_PREFIX = 'admin/alma/videos';
export const ALMA_VIDEOS_KEY = 'alma_videos';
export const ALMA_VIDEO_MODEL = () => process.env.AI_MODEL_VIDEO_OPENROUTER || 'alibaba/wan-3.0';
export const ALMA_VIDEO_RESOLUTION = '720p';
/** El primer y último cuadro (ruta pública de la app). */
export const ALMA_CLIP_FRAME = '/alma/clip-frame.jpg';

const BASE = 'Animate this exact character: a cute 3D plush girl "Alma" in a fluffy pale pink cat-ear hoodie jumpsuit with a glowing violet heart and a curled cat tail, floating in the air. Static locked-off camera: no camera movement, no zoom, no pan, no cut. Keep her the same size and centered in frame the whole time, fully visible from ears to feet. Keep the flat pure chroma green background perfectly uniform and unchanged: no shadows, no floor, no particles, no light changes on the background. Same character design, same colors, same soft 3D render style. Smooth, cute, gentle animation. She starts in the exact pose of the image and ends back in the exact same pose and position, so the clip loops seamlessly. No text, no extra objects, no other characters.';

export type AlmaClipSpec = { id: string; label: string; kind: 'mood' | 'gesture'; seconds: number; prompt: string };

/** Los clips: uno por emoción (lo que expresa al sentirla) y uno por gesto (los que hace sola o la IA decide). */
export const ALMA_CLIPS: AlmaClipSpec[] = [
  { id: 'feliz', label: 'Feliz', kind: 'mood', seconds: 3, prompt: 'She smiles happily, sways side to side with a little bounce and her tail wags.' },
  { id: 'tranquila', label: 'Tranquila', kind: 'mood', seconds: 4, prompt: 'She closes her eyes calmly, takes one slow deep breath (chest rises and falls), with a soft peaceful smile, then opens her eyes.' },
  { id: 'coqueta', label: 'Coqueta', kind: 'mood', seconds: 3, prompt: 'She tilts her head playfully, winks one eye and giggles shyly with rosy cheeks.' },
  { id: 'emocionada', label: 'Emocionada', kind: 'mood', seconds: 3, prompt: 'She gets very excited: bounces up and down quickly with both fists up, eyes sparkling, big open smile.' },
  { id: 'pensativa', label: 'Pensativa', kind: 'mood', seconds: 4, prompt: 'She looks up to the side thinking, brings one hand to her chin, small pensive mouth, then looks back with a little smile.' },
  { id: 'triste', label: 'Triste', kind: 'mood', seconds: 4, prompt: 'She feels a bit sad: her cat ears droop, her shoulders lower, inner eyebrows raise, she sighs softly and looks down, then gently recovers.' },
  { id: 'motivada', label: 'Motivada', kind: 'mood', seconds: 3, prompt: 'She does a confident fist pump with determined eyebrows and a bright confident smile.' },
  { id: 'agradecida', label: 'Agradecida', kind: 'mood', seconds: 4, prompt: 'She puts both hands on her glowing heart, closes her eyes with a warm grateful smile and rosy cheeks, the heart glows brighter.' },
  { id: 'preocupada', label: 'Preocupada', kind: 'mood', seconds: 3, prompt: 'She looks worried and caring: eyebrows raised in the middle, leans slightly forward, hands together near her chest.' },
  { id: 'wave', label: 'Saludar', kind: 'gesture', seconds: 3, prompt: 'She waves hello with one open hand and a big friendly smile.' },
  { id: 'giggle', label: 'Reír', kind: 'gesture', seconds: 3, prompt: 'She laughs cutely with eyes closed in happy arcs, shoulders shaking a little.' },
  { id: 'hop', label: 'Saltar', kind: 'gesture', seconds: 2, prompt: 'She does one small happy hop up in the air and lands softly back in place.' },
  { id: 'celebrate', label: 'Celebrar', kind: 'gesture', seconds: 4, prompt: 'She celebrates: raises both arms, jumps happily twice with closed happy eyes, glowing heart brighter.' },
  { id: 'stretch', label: 'Estirarse', kind: 'gesture', seconds: 4, prompt: 'She stretches both arms up with a cute small yawn, eyes closed, then relaxes.' },
  { id: 'look-around', label: 'Mirar alrededor', kind: 'gesture', seconds: 4, prompt: 'She curiously looks to the left, then to the right, turning her head, then back to the front.' },
  { id: 'swing', label: 'Columpiar pies', kind: 'gesture', seconds: 3, prompt: 'She happily swings her dangling feet back and forth while floating.' },
  { id: 'tilt', label: 'Ladear la cabeza', kind: 'gesture', seconds: 3, prompt: 'She tilts her head to one side curiously, cat ears twitch, then straightens.' },
  { id: 'breathe', label: 'Respirar', kind: 'gesture', seconds: 4, prompt: 'She breathes in slowly and deeply with eyes closed, then breathes out, relaxed.' },
];

export function clipSpec(id: string): AlmaClipSpec | null {
  return ALMA_CLIPS.find((c) => c.id === id) ?? null;
}

export function clipPrompt(c: AlmaClipSpec): string {
  return `${BASE}\n\nAction: ${c.prompt}`;
}

/** Un trabajo de video (una toma de un clip). */
export type AlmaVideoJob = {
  clip: string; take: string; model: string; seconds: number; jobId: string; pollingUrl: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed'; error?: string | null; cost?: number | null;
  createdAt: string; video?: string | null;
};
export type AlmaVideoState = { jobs: AlmaVideoJob[]; chosen: Record<string, string> };

/** El estado guardado, tolerante a lo que venga (nunca truena el panel). */
export function parseVideoState(v: unknown): AlmaVideoState {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<AlmaVideoState>;
  const jobs = Array.isArray(o.jobs) ? o.jobs.filter((j): j is AlmaVideoJob => Boolean(j && typeof j === 'object' && typeof j.clip === 'string' && typeof j.take === 'string')) : [];
  const chosen = o.chosen && typeof o.chosen === 'object' ? Object.fromEntries(Object.entries(o.chosen).filter(([, t]) => typeof t === 'string')) : {};
  return { jobs, chosen };
}

/** Lo que importa de una respuesta de OpenRouter (envío o consulta del trabajo). */
export function readJob(d: unknown): { id: string; status: string; pollingUrl: string; url: string | null; error: string | null; cost: number | null } {
  const o = (d ?? {}) as Record<string, unknown>;
  const urls = (o.unsigned_urls ?? o.urls) as unknown;
  const usage = (o.usage ?? {}) as Record<string, unknown>;
  const err = o.error as unknown;
  return {
    id: String(o.id ?? ''),
    status: String(o.status ?? ''),
    pollingUrl: String(o.polling_url ?? ''),
    url: Array.isArray(urls) && typeof urls[0] === 'string' ? urls[0] : null,
    error: typeof err === 'string' ? err : err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : null,
    cost: typeof usage.cost === 'number' ? usage.cost : typeof o.cost === 'number' ? o.cost : null,
  };
}

/** Solo se consulta o descarga de OpenRouter (nunca se manda la clave a otro dominio). */
export function isOpenRouterUrl(u: string): boolean {
  try { const h = new URL(u).hostname; return new URL(u).protocol === 'https:' && (h === 'openrouter.ai' || h.endsWith('.openrouter.ai')); } catch { return false; }
}
