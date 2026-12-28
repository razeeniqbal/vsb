// node scripts/build-human.mjs — sculpts the Learn page's human figure and
// writes public/assets/vsb/learn/human.bin. One smooth skin over soft-blended
// limbs, in a relaxed A-pose, already weighted to the bones in
// src/lib/learn/human.ts (same order, same sizes). Metres, facing -z.
import { writeFileSync } from 'node:fs';
const CELL = 0.0165;
const B = { pelvis: 0, chest: 1, head: 2, thighL: 3, thighR: 4, shinL: 5, shinR: 6, footL: 7, footR: 8, armL: 9, armR: 10, foreL: 11, foreR: 12, handL: 13, handR: 14, capL: 15, capR: 16 };
const HIP = 1.015, SPLAY = 0.85, LEG = 0.1; // pelvis height; arm and leg angle in the A-pose
const SH = [0.205, HIP + 0.53];
const prims = [];
const ease = (v) => { const c = Math.min(1, Math.max(0, v)); return c * c * (3 - 2 * c); };
const cone = (bone, a, b, ra, rb, k = 0.03, flat = 1) => prims.push({ t: 'c', bone, a, b, ra, rb, k, flat });
const egg = (bone, c, r, k = 0.03) => prims.push({ t: 'e', bone, c, r, k });
// Loose cloth: a cone cut off square at both ends, so sleeves and shorts have a hem.
// `deep` squashes it front to back.
const cloth = (bone, a, b, ra, rb, k = 0.02, deep = 1) => prims.push({ t: 'h', bone, a, b, ra, rb, k, deep });

// torso: wide shoulders, narrow waist, a sports jersey hanging just clear of it
egg(B.pelvis, [0, HIP - 0.01, 0.008], [0.155, 0.12, 0.115], 0.05);
cloth([B.chest, B.pelvis], [0, HIP + 0.46, 0.004], [0, HIP - 0.07, 0.004], 0, 0, 0.06, 0.72);
// chest → waist → hem, as one smooth line (h runs 0 at the chest to 1 at the hem)
prims.at(-1).shape = (h) => 0.15 + 0.04 * (1 - ease(h / 0.62)) + 0.013 * ease((h - 0.55) / 0.45);
egg(B.chest, [0, HIP + 0.42, 0.006], [0.195, 0.13, 0.126], 0.05);
for (const s of [-1, 1]) egg(B.chest, [s * 0.082, HIP + 0.425, -0.075], [0.09, 0.066, 0.055], 0.025); // chest
for (const s of [-1, 1]) egg(B.chest, [s * 0.1, HIP + 0.43, 0.078], [0.09, 0.11, 0.052], 0.035); // shoulder blades
for (const s of [-1, 1]) egg(B.chest, [s * 0.14, HIP + 0.34, 0.03], [0.062, 0.14, 0.078], 0.04); // lats
for (const s of [-1, 1]) cone(B.chest, [s * 0.05, HIP + 0.6, 0.03], [s * 0.17, HIP + 0.545, 0.02], 0.05, 0.05, 0.05); // traps
cone(B.chest, [-0.15, HIP + 0.53, 0.012], [0.15, HIP + 0.53, 0.012], 0.056, 0.056, 0.06);
cone(B.chest, [0, HIP + 0.53, 0.024], [0, HIP + 0.62, 0.008], 0.082, 0.058, 0.06);
// head: neck, skull, face, jaw, nose, ears, short hair
cone(B.head, [0, HIP + 0.585, 0.01], [0, HIP + 0.665, -0.004], 0.071, 0.064, 0.025);
egg(B.head, [0, HIP + 0.781, 0.01], [0.076, 0.098, 0.096], 0.03);
egg(B.head, [0, HIP + 0.720, -0.032], [0.056, 0.073, 0.06], 0.03);
egg(B.head, [0, HIP + 0.675, -0.058], [0.03, 0.02, 0.026], 0.025);
egg(B.head, [0, HIP + 0.739, -0.099], [0.011, 0.021, 0.014], 0.014);
egg(B.head, [0, HIP + 0.811, 0.018], [0.083, 0.083, 0.1], 0.012);
for (const s of [-1, 1]) egg(B.head, [s * 0.079, HIP + 0.750, 0.012], [0.01, 0.028, 0.017], 0.01);

for (const [s, L] of [[-1, 'L'], [1, 'R']]) {
  // arms, hanging out at SPLAY
  const dir = [s * Math.sin(SPLAY), -Math.cos(SPLAY)];
  const at = (d, z = 0, n = 0) => [s * SH[0] + dir[0] * d - dir[1] * n * s, SH[1] + dir[1] * d + dir[0] * n * s, 0.01 + z];
  egg(B['cap' + L], at(0.02, 0, 0.004), [0.074, 0.074, 0.076], 0.045);            // deltoid
  cone(B['arm' + L], at(0.05, 0, 0.008), at(0.13, 0, 0.004), 0.07, 0.056, 0.035);
  cone(B['arm' + L], at(0.12), at(0.24), 0.056, 0.05, 0.03);
  egg(B['arm' + L], at(0.185, -0.026), [0.05, 0.075, 0.046], 0.014);             // biceps
  egg(B['arm' + L], at(0.165, 0.026, 0.004), [0.056, 0.082, 0.046], 0.014);      // triceps
  cone(B['arm' + L], at(0.16), at(0.31), 0.05, 0.041, 0.02);
  cone(B['fore' + L], at(0.31), at(0.38, -0.006), 0.042, 0.052, 0.02);
  egg(B['fore' + L], at(0.375, -0.02), [0.042, 0.065, 0.04], 0.015);             // forearm
  cone(B['fore' + L], at(0.38, -0.004), at(0.58), 0.05, 0.028, 0.02);
  // hand: palm, open fingers, thumb. Flat side faces the body.
  cone(B['hand' + L], at(0.595), at(0.645), 0.028, 0.033, 0.015, 0.6);
  [-0.032, -0.011, 0.011, 0.031].forEach((z, i) => cone(B['hand' + L], at(0.655, z), at([0.745, 0.76, 0.752, 0.725][i], z * 1.65), 0.0125, 0.0095, 0.008));
  cone(B['hand' + L], at(0.61, -0.03), at(0.668, -0.07), 0.015, 0.011, 0.012);
  // legs: strong thighs, high calves
  const hip = [s * 0.098, HIP]; const ld = [s * Math.sin(LEG), -Math.cos(LEG)];
  const leg = (d, z = 0, n = 0) => [hip[0] + ld[0] * d + s * n, hip[1] + ld[1] * d, z];
  cone(B['thigh' + L], leg(0.03, 0.01), leg(0.27, -0.008), 0.096, 0.086, 0.03);
  egg(B['pelvis'], [s * 0.075, HIP - 0.06, 0.07], [0.085, 0.09, 0.07], 0.04);
  cloth(B['thigh' + L], leg(0, 0.004), leg(0.27, 0), 0.105, 0.108, 0.035);
  egg(B['thigh' + L], leg(0.3, -0.038, 0.026), [0.046, 0.11, 0.046], 0.016);           // outer front of the thigh
  egg(B['thigh' + L], leg(0.33, -0.036, -0.03), [0.04, 0.09, 0.042], 0.016);           // the teardrop above the knee
  cone(B['thigh' + L], leg(0.2, 0.026), leg(0.42, 0.014), 0.074, 0.05, 0.02);         // back of the thigh
  cone(B['thigh' + L], leg(0.38), leg(0.47, -0.002), 0.06, 0.054, 0.02);
  cone(B['shin' + L], leg(0.43, -0.012), leg(0.52, -0.012), 0.059, 0.056, 0.015);     // knee pad
  egg(B['shin' + L], leg(0.605, 0.034, 0.02), [0.046, 0.105, 0.05], 0.014);           // calf, outer
  egg(B['shin' + L], leg(0.62, 0.034, -0.02), [0.046, 0.115, 0.05], 0.014);           // calf, inner
  cone(B['shin' + L], leg(0.5, 0), leg(0.88, 0.006), 0.053, 0.038, 0.03);
  const f = leg(0.93);
  cone(B['foot' + L], [f[0], f[1] + 0.0, 0.012], [f[0], f[1] - 0.045, 0.045], 0.043, 0.042, 0.02);
  cone(B['foot' + L], [f[0], f[1] - 0.022, 0], [f[0] + s * 0.008, f[1] - 0.056, -0.15], 0.045, 0.034, 0.03);
  cone(B['foot' + L], [f[0], f[1] - 0.062, 0.04], [f[0] + s * 0.008, f[1] - 0.066, -0.14], 0.03, 0.028, 0.02, 1);
}

const len = Math.hypot;
function dist(p, x, y, z) {
  if (p.t === 'e') {
    const dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2]; const [a, b, c] = p.r;
    const k0 = len(dx / a, dy / b, dz / c), k1 = len(dx / (a * a), dy / (b * b), dz / (c * c));
    return k1 < 1e-6 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
  }
  const bx = p.b[0] - p.a[0], by = p.b[1] - p.a[1], bz = p.b[2] - p.a[2];
  const px = x - p.a[0], py = y - p.a[1], pz = z - p.a[2];
  if (p.t === 'h') {
    const L = len(bx, by, bz), al = (px * bx + py * by + pz * bz) / L, h = Math.min(1, Math.max(0, al / L));
    const qx = px - (bx * al) / L, qy = py - (by * al) / L, qz = pz - (bz * al) / L;
    const side = (len(qx, qy, qz / p.deep) - (p.shape ? p.shape(h) : p.ra + (p.rb - p.ra) * h)) * p.deep, end = Math.max(-al, al - L) + 0.008;
    return Math.min(Math.max(side + 0.008, end), 0) + len(Math.max(side + 0.008, 0), Math.max(end, 0)) - 0.008;
  }
  const h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  const qx = px - bx * h, qy = py - by * h, qz = pz - bz * h; const r = p.ra + (p.rb - p.ra) * h;
  // flat < 1 thins the part across its width (palms), keeping z
  return p.flat === 1 ? len(qx, qy, qz) - r : (len(len(qx, qy) / p.flat, qz) - r) * p.flat;
}
function field(x, y, z) {
  let d = 9;
  for (const p of prims) { const e = dist(p, x, y, z); if (e - d > p.k) continue; const h = Math.max(p.k - Math.abs(d - e), 0) / p.k; d = Math.min(d, e) - h * h * p.k * 0.25; }
  return d;
}

// Surface nets
const lo = [-0.88, -0.03, -0.26], hi = [0.88, 2.0, 0.22]; const n = lo.map((v, i) => Math.ceil((hi[i] - v) / CELL) + 1);
const id = (i, j, k) => i + n[0] * (j + n[1] * k); const val = new Float32Array(n[0] * n[1] * n[2]);
for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) val[id(i, j, k)] = field(lo[0] + i * CELL, lo[1] + j * CELL, lo[2] + k * CELL);
const vid = new Int32Array(val.length).fill(-1); const pos = []; const tri = [];
for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
  let m = 0, cx = 0, cy = 0, cz = 0; const c = [];
  for (let q = 0; q < 8; q++) c.push(val[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]);
  for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) { if (a & bit) continue; const b = a | bit; if (c[a] < 0 === c[b] < 0) continue; const t = c[a] / (c[a] - c[b]); cx += (a & 1) + (bit === 1 ? t : 0); cy += ((a >> 1) & 1) + (bit === 2 ? t : 0); cz += (a >> 2) + (bit === 4 ? t : 0); m++; }
  if (!m) continue;
  vid[id(i, j, k)] = pos.length; pos.push([lo[0] + (i + cx / m) * CELL, lo[1] + (j + cy / m) * CELL, lo[2] + (k + cz / m) * CELL]);
}
const quad = (a, b, c, d, flip) => { if (flip) tri.push(a, c, b, a, d, c); else tri.push(a, b, c, a, c, d); };
for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
  const s = val[id(i, j, k)] < 0;
  if (s !== val[id(i + 1, j, k)] < 0) quad(vid[id(i, j - 1, k - 1)], vid[id(i, j, k - 1)], vid[id(i, j, k)], vid[id(i, j - 1, k)], !s);
  if (s !== val[id(i, j + 1, k)] < 0) quad(vid[id(i - 1, j, k - 1)], vid[id(i - 1, j, k)], vid[id(i, j, k)], vid[id(i, j, k - 1)], !s);
  if (s !== val[id(i, j, k + 1)] < 0) quad(vid[id(i - 1, j - 1, k)], vid[id(i, j - 1, k)], vid[id(i, j, k)], vid[id(i - 1, j, k)], !s);
}
const V = pos.length; if (V > 65535 || tri.includes(-1)) throw new Error('bad mesh');
const P = new Int16Array(V * 3), N = new Int8Array(V * 4), J = new Uint8Array(V * 4), W = new Uint8Array(V * 4);
pos.forEach(([x, y, z], v) => {
  // settle onto the true surface, take the normal from the field
  let g; for (let r = 0; r < 2; r++) { const e = 0.003; g = [field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)]; const l = len(...g) || 1; g = g.map((q) => q / l); const d = field(x, y, z); x -= g[0] * d * 0.7; y -= g[1] * d * 0.7; z -= g[2] * d * 0.7; }
  P.set([x, y, z].map((q) => Math.round(q * 16000)), v * 3);
  const w = new Array(17).fill(0);
  for (const p of prims) { const d = dist(p, x, y, z); const f = Math.exp(-Math.max(0, d + 0.004) * 75); const add = (b, q) => { w[b] = Math.max(w[b], q); };
    // The jersey bends gradually from the chest down to the hips.
    if (Array.isArray(p.bone)) { const h = Math.min(1, Math.max(0, (HIP + 0.26 - y) / 0.28)), e = h * h * (3 - 2 * h); add(p.bone[0], f * (1 - e)); add(p.bone[1], f * e); } else add(p.bone, f);
  }
  N.set([...g.map((q) => Math.round(q * 127)), 0], v * 4);
  const top = w.map((q, i) => [q, i]).sort((a, b) => b[0] - a[0]).slice(0, 4); const sum = top.reduce((a, q) => a + q[0], 0);
  const iw = top.map((q) => Math.round((q[0] / sum) * 255)); iw[0] += 255 - iw.reduce((a, b) => a + b, 0);
  top.forEach((q, i) => { J[v * 4 + i] = q[1]; W[v * 4 + i] = iw[i]; });
});
const pad = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
writeFileSync(new URL('../public/assets/vsb/learn/human.bin', import.meta.url), Buffer.concat([Buffer.from(new Uint32Array([V, tri.length]).buffer), pad(Buffer.from(P.buffer)), Buffer.from(N.buffer), Buffer.from(J.buffer), Buffer.from(W.buffer), Buffer.from(new Uint16Array(tri).buffer)]));
console.log(V, 'vertices', tri.length / 3, 'triangles');
