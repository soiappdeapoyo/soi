/* eslint-disable @typescript-eslint/no-require-imports */
// Convierte el render de Alma (hero.webp) en un muñeco articulado: capas separadas con su pivote,
// lo que queda detrás de cada parte rellenado (push-pull) y la cara (boca, cejas) limpia para redibujarla.
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
const SRC = path.join(__dirname, '../public/alma/hero.webp');
const OUT = process.argv[2] || path.join(__dirname, '../public/alma/rig');
const SCALE = 0.75; // 432x640 → 324x480 (sobra para 150 px de alto a 2x)
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const { data, info } = await sharp(SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, N = W * H;
  const img = new Float32Array(N * 4);
  for (let i = 0; i < N * 4; i++) img[i] = data[i];

  const raster = async (shapes, blur = 0.7) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#000"/>${shapes}</svg>`;
    let p = sharp(Buffer.from(svg));
    if (blur) p = p.blur(blur);
    const r = await p.toColourspace('b-w').extractChannel(0).raw().toBuffer();
    const m = new Float32Array(N); for (let i = 0; i < N; i++) m[i] = r[i] / 255; return m;
  };
  const poly = (pts) => `<polygon fill="#fff" points="${pts.map((p) => p.join(',')).join(' ')}"/>`;
  const ell = (cx, cy, rx, ry, rot = 0) => `<ellipse fill="#fff" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${rot} ${cx} ${cy})"/>`;

  // ---------- 1) Limpieza: el hueco de la cola (fondo blanco encerrado) y motas sueltas ----------
  // el hueco blanco entre la cola, el puño y la manga: se vuelve transparente y los bordes pierden el blanco
  const hole = await raster(poly([[100, 350], [142, 350], [138, 364], [118, 372], [110, 386], [108, 422], [118, 442], [142, 456], [180, 468], [186, 506], [160, 514], [108, 512], [96, 490], [94, 420], [97, 378]]), 1);
  for (let i = 0; i < N; i++) {
    if (!hole[i]) continue;
    const r = img[i * 4], g = img[i * 4 + 1], b = img[i * 4 + 2];
    const mn = Math.min(r, g, b), mx = Math.max(r, g, b);
    if (mx - mn >= 40) continue; // piel y colores: se quedan
    // el borde claro (luz del fondo blanco en la orilla de la cola y la manga) también se va
    const lum = 0.3 * r + 0.59 * g + 0.11 * b;
    const f = 1 - hole[i] * (1 - Math.max(0, Math.min(1, (234 - lum) / 14)));
    if (f >= 1) continue;
    img[i * 4 + 3] *= f;
    for (let c = 0; c < 3; c++) img[i * 4 + c] = Math.max(0, Math.min(255, (img[i * 4 + c] - 252 * (1 - f)) / Math.max(f, 0.25)));
  }
  const dropSpecks = () => { // componentes pequeñas fuera
    const seen = new Uint8Array(N);
    for (let s0 = 0; s0 < N; s0++) {
      if (seen[s0] || img[s0 * 4 + 3] < 16) continue;
      const stack = [s0], comp = []; seen[s0] = 1;
      while (stack.length) { const p = stack.pop(); comp.push(p); const x = p % W, y = (p / W) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const q = ny * W + nx; if (!seen[q] && img[q * 4 + 3] >= 16) { seen[q] = 1; stack.push(q); } } }
      if (comp.length < 400) for (const p of comp) img[p * 4 + 3] = 0;
    }
    for (let i = 0; i < N; i++) if (img[i * 4 + 3] < 16) img[i * 4 + 3] = 0;
  };
  dropSpecks();

  // ---------- 2) Relleno push-pull: extiende los colores conocidos hacia lo desconocido ----------
  function fill(known /* Float32Array 0..1 */) {
    const levels = [];
    let w = W, h = H, buf = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) { const k = known[i]; buf[i * 4] = img[i * 4] * k; buf[i * 4 + 1] = img[i * 4 + 1] * k; buf[i * 4 + 2] = img[i * 4 + 2] * k; buf[i * 4 + 3] = k; }
    levels.push({ w, h, buf });
    while (w > 1 || h > 1) {
      const nw = Math.max(1, Math.ceil(w / 2)), nh = Math.max(1, Math.ceil(h / 2)), nb = new Float32Array(nw * nh * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (y * w + x) * 4, d = (((y >> 1) * nw) + (x >> 1)) * 4; for (let c = 0; c < 4; c++) nb[d + c] += buf[s + c]; }
      w = nw; h = nh; buf = nb; levels.push({ w, h, buf });
    }
    // normalizar y bajar: cada nivel toma del más grueso donde le falta peso
    for (let l = levels.length - 1; l >= 0; l--) {
      const L = levels[l];
      const col = new Float32Array(L.w * L.h * 3);
      for (let i = 0; i < L.w * L.h; i++) {
        const a = L.buf[i * 4 + 3];
        let cr = 0, cg = 0, cb = 0;
        if (l < levels.length - 1) {
          // bilineal desde el nivel grueso (sin cuadros)
          const U = levels[l + 1]; const x = i % L.w, y = (i / L.w) | 0;
          const fx = Math.min(U.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), fy = Math.min(U.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
          const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(U.w - 1, x0 + 1), y1 = Math.min(U.h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
          const g = (xx, yy, c) => U.col[(yy * U.w + xx) * 3 + c];
          const bl = (c) => (g(x0, y0, c) * (1 - tx) + g(x1, y0, c) * tx) * (1 - ty) + (g(x0, y1, c) * (1 - tx) + g(x1, y1, c) * tx) * ty;
          cr = bl(0); cg = bl(1); cb = bl(2);
        }
        const t = Math.min(1, a);
        const kr = a > 0 ? L.buf[i * 4] / a : 0, kg = a > 0 ? L.buf[i * 4 + 1] / a : 0, kb = a > 0 ? L.buf[i * 4 + 2] / a : 0;
        col[i * 3] = kr * t + cr * (1 - t); col[i * 3 + 1] = kg * t + cg * (1 - t); col[i * 3 + 2] = kb * t + cb * (1 - t);
      }
      L.col = col;
    }
    return levels[0].col;
  }

  // ---------- 2b) Sellar la silueta: al quitar el fondo se borró el brillo de las líneas de luz del traje y
  // quedaron ranuras transparentes (blancas sobre fondo claro, negras sobre oscuro) que se abren al mover las piezas.
  // Cierre morfológico + rellenar lo encerrado: dentro de la silueta todo es opaco; el color es el brillo que había
  // (si queda algo) mezclado con el peluche de alrededor. El hueco de verdad entre la cola y el puño se respeta.
  {
    const R = 6;
    const solid = new Uint8Array(N); for (let i = 0; i < N; i++) solid[i] = img[i * 4 + 3] > 128 ? 1 : 0;
    const morph = (src, grow) => {
      const tmp = new Uint8Array(N), out = new Uint8Array(N);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = grow ? 0 : 1; for (let k = -R; k <= R; k++) { const xx = x + k; const q = xx < 0 || xx >= W ? 0 : src[y * W + xx]; if (grow ? q : !q) { v = grow ? 1 : 0; break; } } tmp[y * W + x] = v; }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = grow ? 0 : 1; for (let k = -R; k <= R; k++) { const yy = y + k; const q = yy < 0 || yy >= H ? 0 : tmp[yy * W + x]; if (grow ? q : !q) { v = grow ? 1 : 0; break; } } out[y * W + x] = v; }
      return out;
    };
    // fuera de la imagen cuenta como fondo (si no, junto al borde el fondo quedaría «adentro»)
    const closed = morph(morph(solid, true), false);
    // lo que se alcanza desde el borde sin cruzar la silueta cerrada es fondo; lo demás, adentro
    const outside = new Uint8Array(N), stack = [];
    for (let x = 0; x < W; x++) for (const y of [0, H - 1]) { const q = y * W + x; if (!closed[q] && !outside[q]) { outside[q] = 1; stack.push(q); } }
    for (let y = 0; y < H; y++) for (const x of [0, W - 1]) { const q = y * W + x; if (!closed[q] && !outside[q]) { outside[q] = 1; stack.push(q); } }
    while (stack.length) { const q = stack.pop(); const x = q % W, y = (q / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = ny * W + nx; if (!outside[n] && !closed[n]) { outside[n] = 1; stack.push(n); } } }
    const known = new Float32Array(N); for (let i = 0; i < N; i++) known[i] = img[i * 4 + 3] > 230 ? 1 : 0;
    const col = fill(known);
    let sealed = 0;
    for (let i = 0; i < N; i++) {
      if (outside[i] || hole[i] > 0.3) continue;
      const x = i % W, y = (i / W) | 0; if (x < 86 && y < 104) continue; // los destellos van sueltos: no se unen
      const a = img[i * 4 + 3] / 255; if (a > 0.98) continue;
      const keep = Math.min(1, a * 2.2); // el brillo que quedó pesa según cuánto quedó
      for (let c = 0; c < 3; c++) img[i * 4 + c] = img[i * 4 + c] * keep + col[i * 3 + c] * (1 - keep);
      img[i * 4 + 3] = 255; sealed++;
    }
    console.error('sellados', sealed);
  }
  dropSpecks(); // lo que el sellado volvió opaco fuera de la silueta (motas)
  { // el render limpio (sin ranuras, motas ni el fondo del hueco de la cola): base de los microvideos (scripts/alma-clip-frame.cjs)
    const raw = Buffer.alloc(N * 4);
    for (let i = 0; i < N * 4; i++) raw[i] = Math.max(0, Math.min(255, Math.round(img[i])));
    await sharp(raw, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 90, alphaQuality: 95, effort: 6 }).toFile(`${OUT}/../hero-clean.webp`);
  }

  // ---------- 3) Partes (en coordenadas del render 432x640) ----------
  const P = {
    armL: poly([[111, 392], [116, 370], [138, 356], [176, 350], [214, 350], [246, 352], [266, 364], [272, 396], [266, 430], [250, 454], [222, 466], [190, 466], [156, 456], [126, 442], [112, 424]]),
    armR: poly([[368, 344], [392, 332], [418, 340], [432, 352], [432, 478], [424, 500], [404, 508], [382, 502], [376, 480], [380, 440], [372, 400]]),
    earL: poly([[12, 214], [12, 150], [26, 106], [58, 86], [106, 82], [140, 92], [146, 130], [130, 170], [100, 196], [62, 222], [28, 228]]),
    earR: poly([[248, 106], [250, 60], [274, 20], [310, 2], [362, 0], [386, 22], [400, 68], [402, 110], [352, 110], [300, 112]]),
    tail: poly([[0, 330], [96, 326], [99, 348], [93, 380], [86, 420], [96, 470], [130, 505], [178, 520], [182, 580], [120, 572], [60, 530], [30, 470], [10, 420], [0, 400]]),
    footL: poly([[140, 548], [150, 520], [200, 516], [256, 540], [262, 580], [240, 606], [196, 612], [160, 600], [142, 578]]),
    footR: poly([[232, 588], [252, 566], [300, 556], [346, 562], [352, 600], [330, 632], [290, 640], [250, 640], [234, 620]]),
    sparkle: poly([[8, 40], [80, 40], [80, 116], [8, 116]]),
  };
  // la cabeza: todo lo que está arriba del cuello (sin cola ni orejas)
  const headShape = `<path fill="#fff" d="M0 0 H432 V318 L410 328 C390 340 360 352 330 360 C300 366 260 368 228 366 C190 364 160 360 140 362 L112 363 L98 348 L60 324 L0 320 V0 Z"/>`;
  const M = {};
  for (const k of Object.keys(P)) M[k] = await raster(P[k]);
  M.head = await raster(headShape);
  // los destellos: solo los trazos violetas del recuadro (antes se llevaba un pedazo de la capucha)
  {
    // los destellos: lo del recuadro que NO está unido a la silueta principal (antes se llevaba capucha o dejaba
    // las orillas de los trazos en la cabeza y se veían dobles)
    const lab = new Int32Array(N).fill(-1); const sizes = [];
    for (let s0 = 0; s0 < N; s0++) {
      if (lab[s0] >= 0 || img[s0 * 4 + 3] < 8) continue;
      const id = sizes.length; let n = 0; const st = [s0]; lab[s0] = id;
      while (st.length) { const q = st.pop(); n++; const x = q % W, y = (q / W) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const r = ny * W + nx; if (lab[r] < 0 && img[r * 4 + 3] >= 8) { lab[r] = id; st.push(r); } } }
      sizes.push(n);
    }
    const main = sizes.indexOf(Math.max(...sizes));
    for (let i = 0; i < N; i++) if (M.sparkle[i]) M.sparkle[i] = lab[i] >= 0 && lab[i] !== main ? 1 : 0;
  }

  // dueño de cada píxel: de adelante hacia atrás
  const FRONT = ['sparkle', 'armL', 'earL', 'earR', 'head', 'armR', 'footL', 'footR', 'tail']; // body = resto
  const share = {}; const rest = new Float32Array(N).fill(1);
  for (const k of FRONT) {
    share[k] = new Float32Array(N);
    for (let i = 0; i < N; i++) { const s = Math.min(rest[i], M[k][i]); share[k][i] = s; rest[i] -= s; }
  }
  // orejas: solo lo que está dentro de la cabeza (las orejas son de la capucha)
  share.body = rest;
  // Costuras: en la orilla entre dos piezas las dos son semitransparentes y se asoma el fondo. La de atrás se
  // extiende unos píxeles por debajo de la de enfrente (opaca), así nunca queda una línea al moverlas.
  const ORDER = [...FRONT, 'body'];
  const owner = new Int8Array(N).fill(-1);
  for (let i = 0; i < N; i++) { let best = -1, bv = 0.0; ORDER.forEach((k, j) => { const v = share[k][i]; if (v > bv) { bv = v; best = j; } }); owner[i] = best; }
  const BAND = 4;
  const under = {};
  for (const [j, k] of ORDER.entries()) {
    const near = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (share[k][i] > 0.5) near[i] = 1;
    // dilatar (separable, cuadrado)
    const t = new Uint8Array(N), d = new Uint8Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let q = -BAND; q <= BAND && !v; q++) { const xx = x + q; if (xx >= 0 && xx < W && near[y * W + xx]) v = 1; } t[y * W + x] = v; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let q = -BAND; q <= BAND && !v; q++) { const yy = y + q; if (yy >= 0 && yy < H && t[yy * W + x]) v = 1; } d[y * W + x] = v; }
    const u = new Float32Array(N);
    for (let i = 0; i < N; i++) if (d[i] && owner[i] >= 0 && owner[i] < j && hole[i] < 0.05) u[i] = 1; // solo debajo de piezas de enfrente, nunca en el hueco de la cola
    under[k] = u;
  }

  // ---------- 4) Lo que queda detrás de cada parte se rellena en la capa de atrás ----------
  const EXT = {
    body: [
      poly([[196, 346], [276, 344], [282, 470], [196, 470]]), // detrás del puño/manga
      `<path fill="#fff" d="M120 300 H410 V372 C360 378 200 380 120 372 Z"/>`, // cuello detrás de la cabeza
      poly([[352, 336], [400, 336], [400, 505], [352, 505]]), // detrás del brazo derecho
      poly([[160, 500], [262, 500], [262, 572], [172, 572]]), // pierna izquierda
      poly([[244, 540], [340, 540], [340, 600], [256, 600]]), // pierna derecha
    ],
    head: [ell(110, 160, 40, 50), ell(322, 90, 60, 28)], // capucha detrás de las orejas
    tail: [poly([[120, 490], [200, 490], [200, 580], [120, 580]])],
  };
  const layers = {};
  async function makeLayer(name, own0, extShapes) {
    const own = own0.map((v, i) => Math.max(v, under[name] ? under[name][i] : 0));
    if (name === 'body') for (let i = 0; i < N; i++) if (hole[i] > 0.3) own[i] = 0; // el hueco de la cola es fondo
    const known = own.map((v, i) => v * (img[i * 4 + 3] / 255));
    let ext = new Float32Array(N);
    if (extShapes) {
      const e = await raster(extShapes.join(''), 1.2);
      // solo donde lo tapa otra parte (nunca sobre el fondo)
      for (let i = 0; i < N; i++) ext[i] = Math.min(e[i], Math.max(0, (img[i * 4 + 3] / 255) - own[i] * (img[i * 4 + 3] / 255)) > 0 ? e[i] : 0);
    }
    const col = extShapes ? fill(known) : null;
    const out = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      const a = (img[i * 4 + 3] / 255) * own[i];
      const ea = ext[i] * (1 - a);
      const A = a + ea;
      if (A <= 0) continue;
      for (let c = 0; c < 3; c++) out[i * 4 + c] = (img[i * 4 + c] * a + (col ? col[i * 3 + c] : 0) * ea) / A;
      out[i * 4 + 3] = A * 255;
    }
    layers[name] = out;
  }
  for (const k of ['tail', 'footL', 'footR', 'armR', 'earL', 'earR', 'armL', 'sparkle']) await makeLayer(k, share[k], EXT[k]);
  await makeLayer('body', share.body, EXT.body);
  await makeLayer('head', share.head, EXT.head);

  // ---------- 5) La cara: se borran boca y cejas (se dibujan vivas encima) ----------
  let faceCover;
  {
    const cover = faceCover = await raster(ell(297, 280, 22, 21, -20) + `<path fill="#fff" d="M170 220 L174 208 C186 192 200 184 216 182 L222 188 C210 196 196 206 184 222 Z"/>` + `<path fill="#fff" d="M298 160 C302 146 320 138 336 140 C346 142 350 148 350 152 L344 156 C330 152 316 154 304 162 Z"/>`, 1.5);
    const head = layers.head;
    const known = new Float32Array(N);
    for (let i = 0; i < N; i++) known[i] = (head[i * 4 + 3] / 255) * (1 - Math.min(1, cover[i] * 1.6));
    // fill() lee de img: lo copiamos temporalmente
    const keep = img.slice(); for (let i = 0; i < N * 4; i++) img[i] = head[i];
    const col = fill(known);
    for (let i = 0; i < N * 4; i++) img[i] = keep[i];
    for (let i = 0; i < N; i++) { const t = Math.min(1, cover[i] * 1.6); if (!t) continue; for (let c = 0; c < 3; c++) head[i * 4 + c] = head[i * 4 + c] * (1 - t) + col[i * 3 + c] * t; }
  }

  // ---------- 6) El interior de cada ojo (para mover la mirada) ----------
  const EYES = { eyeL: { cx: 218, cy: 269, rx: 32, ry: 29 }, eyeR: { cx: 350, cy: 218, rx: 31, ry: 28 } };
  for (const [k, e] of Object.entries(EYES)) {
    const inside = await raster(ell(e.cx, e.cy, e.rx - 2, e.ry - 2), 0.6);
    const col = fill(inside);
    const out = new Float32Array(N * 4);
    const zone = await raster(ell(e.cx, e.cy, e.rx + 10, e.ry + 10), 0);
    for (let i = 0; i < N; i++) { if (!zone[i]) continue; const t = inside[i]; for (let c = 0; c < 3; c++) out[i * 4 + c] = img[i * 4 + c] * t + col[i * 3 + c] * (1 - t); out[i * 4 + 3] = 255; }
    layers[k] = out;
  }

  // ---------- 6b) Párpados: piel real (el ojo y sus pestañas de la orilla rellenados con la piel de alrededor) ----------
  // El borde se difumina para fundirse con la cara; la línea del párpado y las pestañas se dibujan en vivo encima.
  const LIDS = {
    lidL: { rim: [216, 268, 39, 36], fringe: [[164, 246], [192, 244], [196, 304], [170, 306]] },
    lidR: { rim: [349, 216, 38, 35], fringe: [[368, 176], [398, 174], [400, 222], [372, 224]] },
  };
  for (const [k, l] of Object.entries(LIDS)) {
    const [cx, cy, rx, ry] = l.rim;
    const hole = await raster(ell(cx, cy, rx + 3, ry + 3) + poly(l.fringe), 0.8);
    const known = new Float32Array(N);
    const head = layers.head;
    for (let i = 0; i < N; i++) known[i] = (head[i * 4 + 3] / 255) * (1 - Math.min(1, hole[i] * 1.5));
    const keep = img.slice(); for (let i = 0; i < N * 4; i++) img[i] = head[i];
    const col = fill(known);
    for (let i = 0; i < N * 4; i++) img[i] = keep[i];
    const alpha = await raster(ell(cx, cy, rx + 4, ry + 4) + poly(l.fringe), 2.4);
    const out = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) { if (alpha[i] < 0.01) continue; for (let c = 0; c < 3; c++) out[i * 4 + c] = col[i * 3 + c]; out[i * 4 + 3] = 255 * Math.min(1, alpha[i] * 1.15); }
    layers[k] = out;
  }

  // ---------- 7) Exportar cada capa recortada a su caja ----------
  const manifest = {};
  for (const [k, buf] of Object.entries(layers)) {
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (buf[(y * W + x) * 4 + 3] > 2) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(H - 1, y1 + 1);
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const raw = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) raw[(y * w + x) * 4 + c] = Math.max(0, Math.min(255, Math.round(buf[((y + y0) * W + x + x0) * 4 + c])));
    await sharp(raw, { raw: { width: w, height: h, channels: 4 } }).resize(Math.round(w * SCALE), Math.round(h * SCALE)).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(`${OUT}/${k}.webp`);
    manifest[k] = [x0, y0, w, h];
  }
  // ---------- 8) Base para la malla (Alma deformable): el render limpio en UNA sola imagen (sin capas apiladas:
  // nunca hay costuras), con la cara sin boca ni cejas, sin destellos y, detrás del brazo izquierdo (que va en
  // su propia malla encima), la barriga rellenada; el hueco entre la cola y el puño sigue siendo fondo ----------
  {
    const base = img.slice();
    for (let i = 0; i < N; i++) if (M.sparkle[i]) base[i * 4 + 3] = 0;
    const head = layers.head;
    for (let i = 0; i < N; i++) { const t = Math.min(1, faceCover[i] * 1.6); if (!t) continue; for (let c = 0; c < 3; c++) base[i * 4 + c] = base[i * 4 + c] * (1 - t) + head[i * 4 + c] * t; }
    // la huella del brazo (un poco más grande) se rellena con lo de alrededor
    const arm = layers.armL, foot = new Uint8Array(N), R = 3;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v = 0; for (let dy = -R; dy <= R && !v; dy++) for (let dx = -R; dx <= R && !v; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && arm[(yy * W + xx) * 4 + 3] > 6) v = 1; }
      foot[y * W + x] = v;
    }
    const known = new Float32Array(N);
    for (let i = 0; i < N; i++) known[i] = foot[i] || hole[i] > 0.3 ? 0 : base[i * 4 + 3] / 255;
    const keep = img.slice(); for (let i = 0; i < N * 4; i++) img[i] = base[i];
    const col = fill(known);
    for (let i = 0; i < N * 4; i++) img[i] = keep[i];
    for (let i = 0; i < N; i++) {
      if (!foot[i]) continue;
      const open = Math.min(1, hole[i] * 1.4); // dentro del hueco: fondo
      for (let c = 0; c < 3; c++) base[i * 4 + c] = col[i * 3 + c];
      base[i * 4 + 3] = 255 * (1 - open);
    }
    const raw = Buffer.alloc(N * 4);
    for (let i = 0; i < N * 4; i++) raw[i] = Math.max(0, Math.min(255, Math.round(base[i])));
    await sharp(raw, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 84, alphaQuality: 92, effort: 6 }).toFile(`${OUT}/../mesh-base.webp`);
  }
  fs.writeFileSync(`${OUT}/../rig-manifest.json`, JSON.stringify(manifest)); // → copiar a src/config/alma-rig.ts
  // vista de control: todas las capas juntas (debe verse igual al original)
  console.log(JSON.stringify(manifest));
})();
