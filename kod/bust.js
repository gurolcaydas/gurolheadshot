// Gürol'un büstü: hazır model veya resim dosyası yok, her parça Three.js ile burada kurulur.
// Yüz üzerindeki yerler 900 x 450'lik bir haritada verilir: x yatay açı (450 = tam ön), y dikey açı (0 = tepe).
import * as THREE from 'three';
import { COLS, ROWS, MIN, SPAN, DATA } from './olculer.js';

const CENTER = new THREE.Vector3(0.035, 0.30, -0.055);
const FRONT = 0.55; // below 1 packs more columns into the front of the face
const { clamp, lerp, smoothstep } = THREE.MathUtils;

let seed = 7;
const rnd = () => { // small fixed-seed generator, so every visit draws the same person
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const spread = () => rnd() + rnd() - 1;

/* ---------- head surface ---------- */

const bytes = Uint8Array.from(atob(DATA), c => c.charCodeAt(0));
const table = new Float32Array(COLS * ROWS);
for (let i = 0; i < table.length; i++) table[i] = MIN + SPAN * (bytes[2 * i] + 256 * bytes[2 * i + 1]) / 65535;

const angleOf = u => { const w = 2 * u - 1; return FRONT * w + (1 - FRONT) * w ** 3; }; // u 0..1 -> angle / pi
const mapToU = x => { // map x 0..900 -> u 0..1
  const s = x / 450 - 1;
  let w = s;
  for (let i = 0; i < 9; i++) w -= (angleOf((w + 1) / 2) - s) / (FRONT + 3 * (1 - FRONT) * w * w);
  return (w + 1) / 2;
};
const cubic = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

function radius(u, v) {
  const x = u * COLS - 0.5, y = clamp(v * ROWS - 0.5, 0, ROWS - 1);
  const xi = Math.floor(x), yi = Math.floor(y), line = [];
  for (let j = -1; j < 3; j++) {
    const row = clamp(yi + j, 0, ROWS - 1) * COLS;
    const at = i => table[row + ((xi + i + COLS) % COLS)];
    line.push(cubic(at(-1), at(0), at(1), at(2), x - xi));
  }
  return cubic(line[0], line[1], line[2], line[3], y - yi);
}
function surface(u, v, out = new THREE.Vector3()) {
  const a = angleOf(u) * Math.PI, b = v * Math.PI;
  // under the shirt the neck draws in, so that it never shows through the cloth
  const r = radius(u, v) * (1 - 0.3 * smoothstep(v, 0.81, 0.87) * smoothstep(Math.abs(a), 1.6, 2)), s = Math.sin(b) * r;
  return out.set(Math.sin(a) * s, Math.cos(b) * r, Math.cos(a) * s).add(CENTER);
}
// Point, outward normal and "down along the skin" direction at a map position.
function frame(x, y) {
  const u = mapToU(x), v = y / 450, e = 0.004;
  const p = surface(u, v);
  const du = surface(u + e, v).sub(surface(u - e, v)).normalize();
  const dv = surface(u, v + e).sub(surface(u, v - e)).normalize();
  const n = new THREE.Vector3().crossVectors(dv, du).normalize();
  return { p, n, side: du, down: dv };
}

function closeGrid(cols, rows, point, uvScale = [1, 1]) { // grid whose first and last columns meet
  const pos = [], uv = [], idx = [], p = new THREE.Vector3();
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    point(i / cols, j / rows, p);
    pos.push(p.x, p.y, p.z);
    uv.push(i / cols * uvScale[0], (1 - j / rows) * uvScale[1]);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + cols + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let j = 0; j <= rows; j++) {
    const a = j * (cols + 1), b = a + cols;
    p.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, p.x, p.y, p.z);
    n.setXYZ(b, p.x, p.y, p.z);
  }
  return g;
}

/* ---------- where the beard grows ---------- */

const interp = (list, x) => {
  if (x <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) if (x <= list[i][0]) {
    const [a, b] = [list[i - 1], list[i]];
    return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
  }
  return list[list.length - 1][1];
};
const TOP = [[222, 300], [234, 262], [252, 276], [300, 298], [350, 311], [385, 316], [400, 306], [415, 297], [440, 285], [452, 287], [465, 285], [490, 293], [508, 303], [520, 315], [560, 308], [610, 290], [650, 267], [670, 254], [682, 300]];
const BOTTOM = [[222, 325], [250, 352], [288, 398], [324, 412], [396, 422], [504, 422], [576, 412], [612, 397], [650, 350], [682, 325]];
const ell = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
function beardAt(x, y) { // 0..1 density
  if (x < 222 || x > 682) return 0;
  const edge = x > 385 && x < 520 ? 3 : 38;
  let d = smoothstep(y, interp(TOP, x) - edge * 0.4, interp(TOP, x) + edge) * (1 - smoothstep(y, interp(BOTTOM, x) - 4, interp(BOTTOM, x) + 3));
  if (y > 302 && y < 321) d *= smoothstep(ell(x, y, 452, 308.5 + ((x - 452) / 52) ** 2 * 11, 46, 5), 0.8, 1.3); // lips
  d *= 0.25 + 0.75 * smoothstep(Math.min(ell(x, y, 422, 323, 14, 7), ell(x, y, 482, 322, 14, 7)), 0.5, 1.4); // bare skin beside the soul patch
  return d;
}
const greyAt = (x, y) => { // the chin is almost white, the cheeks stay dark
  const chin = Math.exp(-(((x - 452) / 66) ** 4)) * smoothstep(y, 312, 336);
  const moustache = y < 312 && x > 392 && x < 514 ? 0.36 : 0;
  return clamp(Math.max(chin, moustache, 0.22 + 0.2 * smoothstep(y, 330, 395)), 0, 1);
};

/* ---------- painted skin ---------- */

function paintSkin(W) {
  const H = W / 2;
  const make = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const color = make(), bump = make(), rough = make();
  const g = color.getContext('2d'), b = bump.getContext('2d'), r = rough.getContext('2d');
  const X = x => mapToU(x) * W, Y = y => y / 450 * H, sx = x => X(x + 0.5) - X(x - 0.5), sy = H / 450;
  const blob = (c, x, y, rx, ry, fill, alpha, core = 0) => {
    c.save();
    c.translate(X(x), Y(y));
    c.scale(rx * sx(x), ry * sy);
    const f = c.createRadialGradient(0, 0, core, 0, 0, 1);
    f.addColorStop(0, `rgba(${fill},${alpha})`);
    f.addColorStop(0.5, `rgba(${fill},${alpha * 0.55})`);
    f.addColorStop(1, `rgba(${fill},0)`);
    c.fillStyle = f;
    c.beginPath(); c.arc(0, 0, 1, 0, 7); c.fill();
    c.restore();
  };
  const curve = (c, pts) => {
    c.beginPath();
    const q = pts.map(([x, y]) => [X(x), Y(y)]);
    c.moveTo(...q[0]);
    for (let i = 0; i < q.length - 1; i++) {
      const a = q[i - 1] || q[i], m = q[i], n = q[i + 1], d = q[i + 2] || n;
      c.bezierCurveTo(m[0] + (n[0] - a[0]) / 6, m[1] + (n[1] - a[1]) / 6, n[0] - (d[0] - m[0]) / 6, n[1] - (d[1] - m[1]) / 6, n[0], n[1]);
    }
  };
  const line = (c, pts, w, stroke) => { curve(c, pts); c.lineWidth = w * sy; c.lineCap = c.lineJoin = 'round'; c.strokeStyle = stroke; c.stroke(); };

  g.fillStyle = 'rgb(186,140,117)'; g.fillRect(0, 0, W, H);
  b.fillStyle = 'rgb(128,128,128)'; b.fillRect(0, 0, W, H);
  r.fillStyle = 'rgb(0,150,0)'; r.fillRect(0, 0, W, H);

  // broad tones
  blob(g, 450, 120, 150, 70, '204,156,131', 0.4);
  for (const x of [385, 520]) blob(g, x, 262, 58, 42, '184,112,92', 0.55);
  blob(g, 452, 262, 26, 30, '204,136,116', 0.6);
  for (const x of [330, 575]) blob(g, x, 215, 70, 60, '176,130,110', 0.35);
  for (const x of [176, 726]) blob(g, x, 245, 40, 72, '196,112,96', 0.75, 0.3);
  // shaved hair: a soft grey horseshoe around the sides and the back
  for (const x of [0, 60, 120, 180, 235, 665, 720, 780, 840, 900]) blob(g, x, 205, 85, 105, '124,104,95', 0.26);
  for (const x of [255, 647]) blob(g, x, 235, 62, 75, '108,88,80', 0.3);

  // eye sockets
  for (const [x, k] of [[403, 1], [505, -1]]) {
    blob(g, x, 208, 48, 25, '150,96,80', 0.6);
    blob(g, x + 26 * k, 212, 18, 20, '122,72,60', 0.55);
    blob(g, x, 228, 36, 12, '158,104,92', 0.5);
  }
  for (const [x, y] of [[434, 256], [471, 256]]) blob(g, x, y, 8, 24, '150,92,76', 0.35);

  // forehead, eye and cheek creases
  const crease = (pts, w, a) => { // several faint wide strokes read as a fold, one thin stroke reads as ink
    for (const k of [1, 2, 3.4]) { line(g, pts, w * k, `rgba(126,76,60,${a * 0.42})`); line(b, pts, w * k, `rgba(50,50,50,${a * 0.5})`); }
  };
  crease([[395, 142], [425, 137], [455, 140], [485, 136], [512, 141]], 1.2, 0.12);
  crease([[400, 159], [430, 155], [460, 158], [500, 154]], 1.2, 0.12);
  crease([[446, 176], [444, 184], [446, 193]], 1.2, 0.2);
  crease([[459, 175], [461, 184], [459, 193]], 1.2, 0.18);
  for (const k of [-1, 1]) {
    const o = k < 0 ? 368 : 540;
    crease([[o + 3 * k, 214], [o + 14 * k, 210], [o + 24 * k, 209]], 0.7, 0.3);
    crease([[o + 3 * k, 218], [o + 14 * k, 220], [o + 24 * k, 224]], 0.7, 0.3);
    crease([[452 + 35 * k, 224], [452 + 48 * k, 230], [452 + 66 * k, 229]], 0.9, 0.38);
    crease([[452 + 27 * k, 268], [452 + 36 * k, 280], [452 + 47 * k, 292]], 1.8, 0.35);
  }

  // eyes
  const eyes = [
    { up: [[366, 216], [376, 211.5], [390, 206], [405, 203.5], [420, 206], [430, 210.5], [437, 215]], low: [[437, 215], [426, 218.5], [412, 220.5], [398, 220.5], [382, 218.5], [366, 216]], iris: [402.5, 209.5], inner: [434, 214] },
    { up: [[474, 214.5], [480, 209.5], [490, 204.5], [504, 202.5], [518, 204.5], [531, 208.5], [542, 214]], low: [[542, 214], [528, 217.5], [513, 219.3], [498, 219.3], [484, 217.5], [474, 214.5]], iris: [504, 208], inner: [477, 214] }
  ];
  for (const e of eyes) {
    for (const c of [g, r, b]) {
      c.save();
      curve(c, e.up);
      const q = e.low.map(([x, y]) => [X(x), Y(y)]);
      for (let i = 1; i < q.length; i++) c.lineTo(...q[i]);
      c.closePath(); c.clip();
      if (c === g) {
        g.fillStyle = 'rgb(178,158,149)'; g.fillRect(0, 0, W, H);
        blob(g, ...e.inner, 9, 7, '190,96,88', 0.9);
        blob(g, e.up[0][0] < 440 ? 370 : 538, 215, 11, 9, '150,96,86', 0.8);
        const [ix, iy] = e.iris, R = 8.8;
        g.save();
        g.translate(X(ix), Y(iy)); g.scale(R * sx(ix), R * sy);
        const f = g.createRadialGradient(0, 0, 0.3, 0, 0, 1);
        f.addColorStop(0, 'rgb(82,50,34)'); f.addColorStop(0.7, 'rgb(62,37,26)'); f.addColorStop(0.92, 'rgb(34,20,16)'); f.addColorStop(1, 'rgba(60,40,34,0)');
        g.fillStyle = f; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill();
        g.lineWidth = 0.025;
        for (let i = 0; i < 70; i++) {
          const a = rnd() * 6.283, l = 0.5 + rnd() * 0.35;
          g.strokeStyle = rnd() < 0.6 ? 'rgba(142,92,58,.45)' : 'rgba(30,16,12,.4)';
          g.beginPath(); g.moveTo(Math.cos(a) * 0.38, Math.sin(a) * 0.38); g.lineTo(Math.cos(a) * l, Math.sin(a) * l); g.stroke();
        }
        g.fillStyle = 'rgb(12,8,8)'; g.beginPath(); g.arc(0, 0, 0.4, 0, 7); g.fill();
        g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(-0.18, -0.36, 0.17, 0.13, 0, 0, 7); g.fill();
        g.restore();
        line(g, e.up.map(([x, y]) => [x, y + 1.6]), 6, 'rgba(40,22,20,.45)');
      } else if (c === r) { r.fillStyle = 'rgb(0,45,0)'; r.fillRect(0, 0, W, H); }
      else { b.fillStyle = 'rgb(128,128,128)'; b.fillRect(0, 0, W, H); }
      c.restore();
    }
    line(g, e.low, 1.3, 'rgba(176,100,88,.8)');
    line(g, e.up, 1.7, 'rgba(48,26,22,.9)');
    line(g, e.up.map(([x, y], i) => [x, y - [1, 4, 5.5, 6, 6, 5, 2][i]]), 1.2, 'rgba(112,64,52,.65)');
    line(b, e.up.map(([x, y], i) => [x, y - [1, 4, 5.5, 6, 6, 5, 2][i]]), 1.6, 'rgba(40,40,40,.7)');
  }

  // soft shadow of the brows
  for (const [x, y] of [[366, 196], [382, 193], [398, 193], [414, 195], [490, 193], [506, 190.5], [522, 189.5], [540, 191.5]]) blob(g, x, y, 14, 5.5, '104,76,64', 0.4);

  // nostrils and lips
  for (const [x, k] of [[441, -1], [463, 1]]) {
    blob(g, x, 273, 11, 7, '58,24,20', 0.95, 0.15);
    line(g, [[x + 11 * k, 262], [x + 16 * k, 268], [x + 14 * k, 276]], 1.6, 'rgba(140,76,62,.5)');
  }
  const lips = [[402, 320], [424, 311], [440, 305.5], [452, 305.5], [464, 305.5], [481, 310.5], [503, 319], [484, 315], [467, 312.6], [452, 312.4], [437, 312.6], [421, 315.5], [402, 320]];
  curve(g, lips); g.fillStyle = 'rgba(166,98,88,.92)'; g.fill();
  curve(r, lips); r.fillStyle = 'rgb(0,95,0)'; r.fill();
  line(g, [[397, 322], [424, 312], [440, 307.2], [452, 307], [464, 307.2], [481, 311.5], [508, 321]], 1.4, 'rgba(70,28,26,.85)');

  // ear hollows
  for (const [cx, k] of [[727, 1], [175, -1]]) {
    blob(g, cx - 16 * k, 250, 13, 24, '96,42,36', 0.85, 0.2);
    line(g, [[cx - 22 * k, 226], [cx - 8 * k, 212], [cx + 8 * k, 216], [cx + 13 * k, 236], [cx + 5 * k, 262]], 4, 'rgba(128,62,52,.45)');
  }

  // dark bed under the beard and the brows
  const step = Math.max(2, Math.round(W / 1500));
  for (let py = Y(240); py < Y(430); py += step) for (let px = X(222); px < X(682); px += step) {
    const x = (angleOf(px / W) + 1) * 450, y = py / H * 450, d = beardAt(x, y);
    if (d < 0.03) continue;
    const k = greyAt(x, y) * 0.62, n = 0.85 + rnd() * 0.3;
    g.fillStyle = `rgba(${lerp(44, 150, k) * n},${lerp(39, 146, k) * n},${lerp(37, 143, k) * n},${Math.min(0.9, d * d)})`;
    g.fillRect(px, py, step + 0.5, step + 0.5);
  }

  // pores, stubble, freckles
  const dots = W * 28;
  for (let i = 0; i < dots; i++) {
    const px = rnd() * W, py = Y(20 + rnd() * 400), l = rnd() < 0.5;
    g.fillStyle = l ? 'rgba(238,200,180,.13)' : 'rgba(120,70,54,.12)';
    const s = (0.4 + rnd() * 1.3) * W / 2048;
    g.fillRect(px, py, s, s);
    b.fillStyle = l ? 'rgba(165,165,165,.4)' : 'rgba(85,85,85,.4)';
    b.fillRect(px, py, s * 1.6, s * 1.6);
  }
  for (let i = 0; i < W * 14; i++) {
    const back = rnd() < 0.5, x = back ? rnd() * 285 : 900 - rnd() * 270, y = 105 + rnd() * 215;
    const keep = smoothstep(y, 100, 200) * (1 - smoothstep(y, 250, 320));
    if (rnd() > keep) continue;
    g.fillStyle = 'rgba(78,62,56,.22)';
    const s = (0.5 + rnd() * 0.5) * W / 2048;
    g.fillRect(X(x), Y(y), s, s * 1.5);
  }
  for (const [x, y, s] of [[490, 128, 1.6], [512, 116, 1.4], [498, 150, 1.1], [535, 152, 1.3], [420, 122, 0.9], [548, 236, 1.1], [365, 246, 1], [525, 258, 0.9], [392, 170, 0.8], [560, 178, 1]]) blob(g, x, y, s * 1.6, s * 1.6, '112,64,50', 0.42, 0.2);

  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  return { map: tex(color, true), bumpMap: tex(bump), roughnessMap: tex(rough) };
}

/* ---------- hair ---------- */

// Every hair is a thin three-sided tube through RINGS points that narrows to its tip.
const RINGS = 5;
class Hair {
  pos = []; nor = []; col = []; idx = [];
  add(path, width, shade) {
    const base = this.pos.length / 3, t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    path.forEach((p, i) => {
      t.subVectors(path[Math.min(i + 1, RINGS - 1)], path[Math.max(i - 1, 0)]).normalize();
      a.set(0.3, 0.2, 1).cross(t).normalize();
      b.crossVectors(t, a);
      const w = width * (i === RINGS - 1 ? 0.12 : 1 - 0.55 * (i / (RINGS - 1)) ** 2), k = 0.62 + 0.38 * Math.min(1, i / 2);
      for (let s = 0; s < 3; s++) {
        const q = s * 2.0944, c = Math.cos(q), d = Math.sin(q);
        const nx = a.x * c + b.x * d, ny = a.y * c + b.y * d, nz = a.z * c + b.z * d;
        this.pos.push(p.x + nx * w, p.y + ny * w, p.z + nz * w);
        this.nor.push(nx, ny, nz);
        this.col.push(shade.r * k, shade.g * k, shade.b * k);
        if (i < RINGS - 1) {
          const v = base + i * 3 + s, n = base + i * 3 + (s + 1) % 3;
          this.idx.push(v, n, v + 3, n, n + 3, v + 3);
        }
      }
    });
  }
  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide }));
  }
}
const DARK = new THREE.Color(0x24201f), BROWN = new THREE.Color(0x55463f), GREY = new THREE.Color(0xb9b6b1), WHITE = new THREE.Color(0xe9e6e0);

// A hair that leaves the skin along `dir`, lies back down by `lay` and sags by `sag`.
function strand(f, dir, length, lift, sag, curl) {
  const path = [], bend = new THREE.Vector3(spread(), spread() * 0.4, spread()).multiplyScalar(curl * length);
  for (let i = 0; i < RINGS; i++) {
    const t = i / (RINGS - 1);
    path.push(f.p.clone()
      .addScaledVector(dir, length * t)
      .addScaledVector(f.n, lift * length * Math.sin(t * 2.2) - 0.002)
      .addScaledVector(bend, Math.sin(t * 3.1))
      .add(new THREE.Vector3(0, -sag * length * t * t, 0)));
  }
  return path;
}

function growBeard(hair, count) {
  const u0 = mapToU(222), u1 = mapToU(682), dir = new THREE.Vector3(), shade = new THREE.Color();
  for (let made = 0, tries = 0; made < count && tries < count * 12; tries++) {
    const u = lerp(u0, u1, rnd()), y = 250 + rnd() * 172, x = (angleOf(u) + 1) * 450;
    if (rnd() > beardAt(x, y) * Math.sin(y / 450 * Math.PI) ** 0.3) continue;
    made++;
    const f = frame(x, y), off = (x - 452) / 230, moustache = y < 309 && x > 388 && x < 518;
    const chin = Math.exp(-(((x - 452) / 80) ** 2)) * smoothstep(y, 325, 385);
    dir.copy(f.down);
    let length, lift, sag;
    if (moustache) {
      dir.multiplyScalar(0.75).addScaledVector(f.side, clamp((x - 452) / 30, -1.1, 1.1));
      length = 0.035 + rnd() * 0.035; lift = 0.22; sag = 0.1;
    } else {
      dir.addScaledVector(f.side, -off * 0.8 * smoothstep(y, 300, 380));
      length = lerp(0.016, 0.06, smoothstep(y, 270, 350)) + rnd() * 0.035 - chin * 0.01; lift = 0.3; sag = 0.1 + 0.3 * smoothstep(y, 360, 410);
    }
    dir.addScaledVector(f.side, spread() * 0.75).normalize();
    const grey = rnd() < greyAt(x, y) * 0.95;
    const pale = greyAt(x, y) > 0.5;
    if (grey) shade.copy(pale ? GREY : DARK).lerp(pale ? WHITE : GREY, pale ? rnd() * 0.45 : 0.35 + rnd() * 0.5); else shade.copy(DARK).lerp(BROWN, rnd() * 0.5);
    shade.multiplyScalar(0.6 + rnd() * 0.4);
    hair.add(strand(f, dir, length, lift, sag, 0.2), 0.0016 + rnd() * 0.0010, shade);
  }
}

function growBrows(hair, count) {
  const shade = new THREE.Color(), dir = new THREE.Vector3();
  const brows = [
    { k: -1, mid: [[352, 200], [364, 195.5], [380, 192.5], [400, 192.5], [423, 196]] },
    { k: 1, mid: [[481, 194.5], [502, 190.5], [522, 188.5], [540, 190.5], [555, 196]] }
  ];
  for (const { k, mid } of brows) {
    const a = mid[0][0], b = mid[4][0];
    for (let i = 0; i < count; i++) {
      const x = lerp(a, b, rnd()), t = k < 0 ? (b - x) / (b - a) : (x - a) / (b - a); // 0 at the nose, 1 at the temple
      const f = frame(x, interp(mid, x) + spread() * lerp(4.2, 1.6, t));
      dir.copy(f.side).multiplyScalar(k).addScaledVector(f.down, lerp(-0.9, 0.25, Math.min(1, t * 1.7)) + spread() * 0.35).normalize();
      shade.copy(BROWN).lerp(rnd() < 0.55 ? GREY : DARK, rnd() * 0.5);
      hair.add(strand(f, dir, 0.026 + rnd() * 0.022, 0.1, 0, 0.08), 0.0009, shade);
    }
  }
  const lashes = [[[366, 216], [376, 211.5], [390, 206], [405, 203.5], [420, 206], [434, 213]], [[476, 213], [490, 204.5], [504, 202.5], [518, 204.5], [531, 208.5], [542, 214]]];
  for (const lid of lashes) for (let i = 0; i < 70; i++) {
    const x = lerp(lid[0][0], lid[5][0], rnd()), f = frame(x, interp(lid, x));
    dir.copy(f.n).addScaledVector(f.down, 0.35).addScaledVector(f.side, (x - (lid[0][0] + lid[5][0]) / 2) / 60 + spread() * 0.2).normalize();
    hair.add(strand(f, dir, 0.014 + rnd() * 0.008, 0, -0.5, 0), 0.0008, DARK);
  }
}

/* ---------- T-shirt ---------- */

const COLLAR = [ // angle from the front in degrees, then x, y, z; the other side is mirrored
  [0, 0, -0.55, 0.085], [30, 0.15, -0.51, 0.06], [55, 0.27, -0.43, -0.01], [80, 0.345, -0.345, -0.12], [105, 0.365, -0.30, -0.25], [130, 0.31, -0.32, -0.40], [155, 0.18, -0.385, -0.52], [180, 0, -0.42, -0.56]
];
function collar(turn, out) {
  let d = ((turn % 1) + 1) % 1 * 360, m = 1;
  if (d > 180) { d = 360 - d; m = -1; }
  let i = 0;
  while (i < COLLAR.length - 2 && d > COLLAR[i + 1][0]) i++;
  const mirror = r => [r[0], -r[1], r[2], r[3]], n = COLLAR.length;
  const at = j => j < 0 ? mirror(COLLAR[-j]) : j >= n ? mirror(COLLAR[2 * n - 2 - j]) : COLLAR[j];
  const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)], t = (d - b[0]) / (c[0] - b[0]);
  return out.set(0.035 + m * cubic(a[1], b[1], c[1], e[1], t), cubic(a[2], b[2], c[2], e[2], t), cubic(a[3], b[3], c[3], e[3], t));
}
function shirtPoint(turn, s, out) {
  const a = turn * 2 * Math.PI, S = Math.sin(a), C = Math.cos(a);
  const edge = (Math.abs(S / 0.84) ** 2.9 + Math.abs(C / (C > 0 ? 0.36 : 0.35)) ** 2.9) ** (-1 / 2.9);
  const ex = S * edge, ez = -0.21 + C * edge, side = Math.abs(S) ** 3;
  collar(turn, out);
  const cy = out.y, t = Math.min(1, s / 0.8), fall = Math.max(0, (s - 0.8) / 0.2);
  const reach = Math.sin(t * Math.PI / 2), drop = 1 - Math.sqrt(Math.max(0, 1 - reach ** 2.6));
  const rim = lerp(-0.72, -0.80, side);
  out.x = lerp(out.x, ex, reach);
  out.z = lerp(out.z, ez, reach);
  out.y = lerp(cy + (lerp(-0.60, -0.42, side) - cy) * reach, rim, drop);
  out.y = lerp(out.y, -0.95, fall);
  // folds: diagonal pulls from the armpits and slow waves in the cloth
  const w = smoothstep(s, 0.15, 0.6), f = (0.006 * Math.sin(a * 9 + s * 5) + 0.004 * Math.sin(a * 17 - s * 6 + 1.3) + 0.006 * Math.sin(a * 5 + 3 * s)) * (1 - 0.7 * fall);
  out.x += S * f * w; out.z += C * f * w * 1.2;
  return out;
}
function buildShirt() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  for (let y = 0; y < 128; y += 4) for (let x = 0; x < 128; x += 4) {
    const v = 110 + ((x + y) / 4 % 2) * 40 + rnd() * 30;
    g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 4, 4);
  }
  const weave = new THREE.CanvasTexture(c);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.anisotropy = 8;
  const cloth = new THREE.MeshStandardMaterial({ color: 0x3b3a40, roughness: 0.95, bumpMap: weave, bumpScale: 0.6, side: THREE.DoubleSide });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(closeGrid(260, 90, shirtPoint, [44, 14]), cloth));
  // ribbed neckband: a flattened tube that follows the collar line
  const p = new THREE.Vector3(), q = new THREE.Vector3(), mid = new THREE.Vector3(0.035, 0, -0.23), o = new THREE.Vector3();
  group.add(new THREE.Mesh(closeGrid(260, 14, (turn, v, out) => {
    const k = v * 2 * Math.PI;
    collar(turn, p); shirtPoint(turn, 0.16, q);
    o.set(p.x - mid.x, 0, p.z - mid.z).normalize();
    const along = q.sub(p).normalize();
    out.copy(p).addScaledVector(along, 0.024 + 0.030 * Math.cos(k)).addScaledVector(o, 0.009 * Math.sin(k));
    out.y += 0.009 * Math.sin(k) + 0.004;
  }, [90, 1]), cloth));
  // flat base that closes the bust
  const base = new THREE.Shape();
  for (let i = 0; i <= 160; i++) { shirtPoint(i / 160, 1, p); base[i ? 'lineTo' : 'moveTo'](p.x, -p.z); }
  const floor = new THREE.Mesh(new THREE.ShapeGeometry(base), cloth);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.95;
  group.add(floor);
  return group;
}

/* ---------- neck ---------- */

function neckPoint(turn, v, out) {
  const a = turn * 2 * Math.PI, y = lerp(0.12, -0.5, v), flare = smoothstep(y, -0.6, -0.15);
  const rx = lerp(0.40, 0.325, flare), rz = lerp(0.283, 0.262, flare);
  return out.set(0.035 + Math.sin(a) * rx, y, lerp(-0.25, -0.225, flare) + Math.cos(a) * rz);
}

/* ---------- all together ---------- */

export async function buildBust({ small = false, onStep = () => {} } = {}) {
  const pause = text => { onStep(text); return new Promise(r => setTimeout(r, 30)); };
  const bust = new THREE.Group();

  await pause('Kafa kuruluyor…');
  const skin = new THREE.MeshPhysicalMaterial({ ...paintSkin(small ? 2048 : 4096), roughness: 1, bumpScale: 1.2, sheen: 0.1, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xd98a70) });
  bust.add(new THREE.Mesh(closeGrid(small ? 400 : 560, small ? 230 : 320, surface), skin));

  bust.add(new THREE.Mesh(closeGrid(96, 24, neckPoint), new THREE.MeshStandardMaterial({ color: 0xb4866e, roughness: 0.6 })));

  await pause('Sakal uzuyor…');
  const hair = new Hair();
  growBeard(hair, small ? 13000 : 24000);
  growBrows(hair, small ? 330 : 460);
  bust.add(hair.mesh());

  await pause('Tişört giyiliyor…');
  bust.add(buildShirt());

  const silver = new THREE.MeshStandardMaterial({ color: 0xc9c9cc, metalness: 1, roughness: 0.22 });
  for (const x of [204, 697]) {
    const f = frame(x, 298), ring = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0075, 12, 36), silver);
    ring.position.copy(f.p).addScaledVector(f.n, 0.004);
    ring.rotation.y = x < 450 ? 0.5 : -0.5;
    ring.scale.set(1, 1.15, 1.4);
    bust.add(ring);
  }
  return bust;
}
