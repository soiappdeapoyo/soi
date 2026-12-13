/* eslint-disable @typescript-eslint/no-require-imports */
// El primer y último cuadro de los microvideos de Alma: su render de reposo sobre verde croma, en la zona
// cuadrada CLIP_FRAME (del render limpio, public/alma/hero-clean.webp, que deja scripts/alma-rig.cjs) del render (src/config/alma-clips.ts: x -164, y -90, lado 760). → public/alma/clip-frame.jpg
const sharp = require('sharp');
const path = require('path');
const FRAME = { x: -164, y: -90, size: 760 };
const OUT = 1024, k = OUT / FRAME.size;
const GREEN = { r: 0, g: 177, b: 64 };

(async () => {
  const src = path.join(__dirname, '../public/alma/hero-clean.webp');
  const { width, height } = await sharp(src).metadata();
  const w = Math.round(width * k), h = Math.round(height * k);
  const hero = await sharp(src).resize(w, h).toBuffer();
  await sharp({ create: { width: OUT, height: OUT, channels: 3, background: GREEN } })
    .composite([{ input: hero, left: Math.round(-FRAME.x * k), top: Math.round(-FRAME.y * k) }])
    .flatten({ background: GREEN }).jpeg({ quality: 93 })
    .toFile(path.join(__dirname, '../public/alma/clip-frame.jpg'));
  console.log('public/alma/clip-frame.jpg', OUT, 'px');
})();
