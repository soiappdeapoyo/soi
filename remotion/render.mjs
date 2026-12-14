// Procesa los microvideos elegidos en /panel/alma con Remotion → public/alma/clips/<clip>.mp4 + el manifiesto.
//   0) Una vez: npm run alma:clips:install (Remotion vive aparte, en remotion/package.json)
//   1) Bajar las tomas elegidas, o la más reciente si no hay (necesita `supabase login`): npm run alma:clips:fetch
//   2) Procesar lo que haya en tmp/alma-clips/raw/<clip>.mp4: npm run alma:clips
// Opcional: REMOTION_BROWSER=<ruta a Chrome> si Remotion no puede bajar el suyo.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW = path.join(ROOT, 'tmp/alma-clips/raw');
const OUT = path.join(ROOT, 'public/alma/clips');
const CLIPS = ['feliz', 'tranquila', 'coqueta', 'emocionada', 'pensativa', 'triste', 'motivada', 'agradecida', 'preocupada',
  'wave', 'giggle', 'hop', 'celebrate', 'stretch', 'look-around', 'swing', 'tilt', 'breathe']; // = ALMA_CLIPS (src/lib/admin/alma-videos.ts)

fs.mkdirSync(RAW, { recursive: true });
if (process.argv.includes('--fetch')) {
  // la toma elegida («Usar esta»); si no hay, la más reciente de ese clip
  const sb = (args) => execFileSync('supabase', [...args, '--linked', '--experimental'], { stdio: 'pipe', cwd: ROOT }).toString();
  const dir = (c) => `ss:///run-media/admin/alma/videos/${c}/`;
  for (const c of CLIPS) {
    const dest = path.join(RAW, `${c}.mp4`);
    let names = [];
    try { names = JSON.parse(sb(['storage', 'ls', dir(c)]).match(/\{[\s\S]*\}/)?.[0] ?? '{}').paths ?? []; } catch { /* sin carpeta */ }
    const takes = names.filter((n) => n.endsWith('.mp4') && n !== 'elegida.mp4').sort();
    const pick = names.includes('elegida.mp4') ? 'elegida.mp4' : takes.at(-1);
    if (!pick) { console.log('sin tomas:', c); continue; }
    try {
      sb(['storage', 'cp', dir(c) + pick, dest]);
      console.log('bajado', c, pick === 'elegida.mp4' ? '(elegida)' : `(${pick}, sin elegir)`);
    } catch (e) { fs.rmSync(dest, { force: true }); console.log('no se pudo bajar', c, String(e.stderr ?? e).slice(0, 200)); }
  }
  process.exit(0);
}

const raws = CLIPS.filter((c) => fs.existsSync(path.join(RAW, `${c}.mp4`)));
if (!raws.length) { console.log('No hay clips en', RAW, '(usa --fetch primero)'); process.exit(0); }
fs.mkdirSync(OUT, { recursive: true });
const serveUrl = await bundle({ entryPoint: path.join(ROOT, 'remotion/index.ts'), publicDir: path.join(ROOT, 'tmp/alma-clips') });
const browserExecutable = process.env.REMOTION_BROWSER || null;
const manifest = {};
for (const c of raws) {
  const inputProps = { src: `raw/${c}.mp4` };
  const composition = await selectComposition({ serveUrl, id: 'AlmaClip', inputProps, browserExecutable });
  const outputLocation = path.join(OUT, `${c}.mp4`);
  await renderMedia({
    composition, serveUrl, inputProps, codec: 'h264', crf: 26, pixelFormat: 'yuv420p', outputLocation, browserExecutable,
    muted: true, x264Preset: 'slow', concurrency: 2,
  });
  const ms = Math.round((composition.durationInFrames / composition.fps) * 1000);
  manifest[c] = { id: c, src: `/alma/clips/${c}.mp4`, ms };
  console.log('listo', c, `${(fs.statSync(outputLocation).size / 1024).toFixed(0)} KB`, `${ms} ms`);
}
// lo que ya estaba procesado y no se volvió a bajar se conserva
for (const f of fs.readdirSync(OUT)) {
  const c = f.replace(/\.mp4$/, '');
  if (!manifest[c] && CLIPS.includes(c)) manifest[c] = { id: c, src: `/alma/clips/${f}`, ms: null };
}
const prev = fs.readFileSync(path.join(ROOT, 'src/config/alma-clips.generated.ts'), 'utf8');
for (const [c, m] of Object.entries(manifest)) if (m.ms == null) m.ms = Number(new RegExp(`"${c}":\\{[^}]*"ms":(\\d+)`).exec(prev.replace(/\s/g, ''))?.[1] ?? 3000);
fs.writeFileSync(path.join(ROOT, 'src/config/alma-clips.generated.ts'),
  `// Generado por \`npm run alma:clips\` (remotion/render.mjs). No editar a mano.\nimport type { AlmaClip } from './alma-clips';\n\nexport const ALMA_CLIP_FILES: Record<string, AlmaClip> = ${JSON.stringify(manifest, null, 2)};\n`);
console.log('manifiesto:', Object.keys(manifest).join(', '));
