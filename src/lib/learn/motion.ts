// How a volleyball player moves: body positions, the timing between them, and
// where each foot is planted. No three.js here; human.ts draws the result.
//
// Forearm pass and overhead set use the joint angles measured on NCAA Division
// I players by Ridgway & Hamilton (forearm pass) and Ridgway & Wilkerson (front
// set), 200 frames a second. Spike, serve and block follow coaching descriptions
// (right-left-right-left approach, arms back, bow and arrow, wrist snap; step
// with the opposite foot to serve). All players are right-handed.
//
// The arm swing of the spike and jump serve, and the whole jump float serve, are
// real: two professional players, followed frame by frame (24 a second) in free
// (CC0) match film of Paris Volley - Chaumont on Wikimedia Commons, and turned
// into these joint angles.

export type XZ = readonly [number, number];
export const THIGH = 0.47; export const SHIN = 0.46; export const ANKLE = 0.09;
const DEG = Math.PI / 180;
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const smooth = (v: number) => { const c = clamp01(v); return c * c * (3 - 2 * c); };
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

// ---- body positions ----
// Degrees. Each is one number, or [left, right].
type Pair = number | readonly [number, number];
interface Body {
  hip: Pair; knee: Pair;       // bend
  arm: Pair;                   // raise, from hanging (0) to overhead (180)
  out?: Pair;                  // away from the body
  roll?: Pair;                 // turn the forearm in towards the middle
  elbow: Pair; wrist?: Pair;   // bend; a negative wrist is cocked back
  palm?: Pair;                 // 0 palms face each other, 90 forward with the arms up, -90 up with an arm out
  lean?: number;               // trunk forward
  twist?: number;              // shoulders turned left (+) or right (-)
  turn?: number;               // hips, the same way
  tilt?: number;               // trunk to the left
}
export type Pose = readonly number[];
export const J = { hip: 0, knee: 2, arm: 4, out: 6, roll: 8, elbow: 10, wrist: 12, lean: 14, twist: 15, turn: 16, tilt: 17, palm: 18 } as const;
const body = (b: Body): Pose => {
  const two = (v: Pair = 0) => (typeof v === 'number' ? [v, v] : [...v]);
  const arm = two(b.arm); const elbow = two(b.elbow);
  // Unless told otherwise, palms turn forward as the hands go above the head.
  const palm = b.palm === undefined ? arm.map((a, i) => 90 * smooth((a + elbow[i] - (b.lean ?? 0) - 110) / 35)) : two(b.palm);
  return [...two(b.hip), ...two(b.knee), ...arm, ...two(b.out), ...two(b.roll), ...elbow, ...two(b.wrist), b.lean ?? 0, b.twist ?? 0, b.turn ?? 0, b.tilt ?? 0, ...palm].map((v) => v * DEG);
};

const POSES = {
  stand: body({ hip: 4, knee: 8, arm: 5, out: 9, elbow: 18, lean: 2 }),
  ready: body({ hip: 50, knee: 66, arm: 46, out: 12, roll: 14, elbow: 62, lean: 30 }),
  // Defending a hit: hips low, weight forward, arms open.
  dig: body({ hip: 60, knee: 80, arm: 56, out: 18, roll: 8, elbow: 40, lean: 40 }),
  netReady: body({ hip: 22, knee: 36, arm: 62, out: 14, elbow: 112, wrist: -20, lean: 9 }),
  // Forearm pass, measured: the legs and trunk lift, the arms barely swing and stop at horizontal.
  passStart: body({ hip: 46, knee: 45, arm: 37.5, out: -14, roll: 10, elbow: 21, wrist: 12, lean: 28.5 }),
  passHit: body({ hip: 30.7, knee: 32.6, arm: 70.5, out: -19, elbow: 7.6, wrist: 18, lean: 19.8 }),
  passEnd: body({ hip: 18.8, knee: 21, arm: 105.7, out: -19, elbow: 9.8, wrist: 18, lean: 20 }),
  // Front set, measured: hands above the forehead, then everything extends.
  setStart: body({ hip: 37, knee: 65, arm: 80, out: 12, roll: 42, elbow: 79, wrist: -29, lean: 12 }),
  setIn: body({ hip: 17.7, knee: 41.7, arm: 113, out: 6, roll: 42, elbow: 38.4, wrist: -53, lean: 2.3 }),
  setOut: body({ hip: 9.5, knee: 29.5, arm: 130, out: 1, roll: 34, elbow: 20.4, wrist: -42, lean: 0.6 }),
  setEnd: body({ hip: 2, knee: 4, arm: 150, out: 5, roll: 20, elbow: 8, wrist: 14 }),
  // Spike. From `drive` to `after`: measured on a jump serve.
  stride: body({ hip: 24, knee: 42, arm: [35, 10], out: 10, elbow: 40, lean: 20 }),
  gather: body({ hip: 45, knee: 62, arm: -35, out: 10, elbow: 14, lean: 34 }),
  load: body({ hip: 62, knee: 78, arm: -66, out: 14, elbow: 6, lean: 42, turn: -18, twist: -6 }),
  drive: body({ hip: [4, -14], knee: [16, 34], arm: [112, 100], out: [6, 52], elbow: [62, 58], lean: -6, turn: -12, twist: -6, tilt: 4 }),
  rise: body({ hip: [-14, -10], knee: [24, 58], arm: [96, 126], out: [14, 54], elbow: [32, 66], wrist: [0, -20], lean: -20, turn: -20, twist: -4, tilt: 6 }),
  bow: body({ hip: [-18, -4], knee: [22, 94], arm: [74, 150], out: [22, 48], elbow: [26, 92], wrist: [0, -28], lean: -25, turn: -27, twist: -10, tilt: 6 }),
  whip: body({ hip: [-14, -10], knee: [32, 62], arm: [68, 172], out: [2, 22], elbow: [58, 76], wrist: [0, -32], lean: 0, turn: -22, twist: 10, tilt: 8 }),
  strike: body({ hip: [4, -6], knee: [28, 30], arm: [58, 176], out: [2, 10], elbow: [94, 5], wrist: [0, 8], lean: 7, turn: 2, twist: 32, tilt: 13 }),
  snap: body({ hip: [6, -4], knee: [14, 28], arm: [40, 132], out: [20, 24], elbow: [90, 12], wrist: [0, 44], lean: 24, turn: 6, twist: 34, tilt: 9 }),
  after: body({ hip: [16, 4], knee: [18, 22], arm: [16, 92], out: [28, 34], elbow: [66, 22], wrist: [0, 20], lean: 16, turn: 10, twist: 24, tilt: 4 }),
  land: body({ hip: 56, knee: 76, arm: [18, 30], out: [16, 4], elbow: 42, lean: 30, twist: 12 }),
  // Standing float serve
  serveReady: body({ hip: [12, 6], knee: [20, 16], arm: [66, 98], out: [18, 76], palm: [-90, 90], elbow: [22, 112], wrist: [-10, -15], lean: 2, turn: -16, twist: -24 }),
  serveDip: body({ hip: [18, 14], knee: [32, 30], arm: [52, 100], out: [20, 78], palm: [-90, 90], elbow: [24, 112], wrist: [-10, -15], lean: 5, turn: -18, twist: -26 }),
  toss: body({ hip: [4, 0], knee: [8, 12], arm: [122, 108], out: [32, 84], palm: [-90, 90], elbow: [6, 110], wrist: [0, -20], lean: -3, turn: -20, twist: -32 }),
  // Jump serve: both hands take the ball down, the hitting hand throws it high.
  jumpDip: body({ hip: 34, knee: 46, arm: 46, out: 1, roll: 8, elbow: 34, lean: 24 }),
  jumpToss: body({ hip: 2, knee: 6, arm: [96, 142], out: [14, 2], palm: [0, -90], elbow: [20, 6], lean: -5 }),
  serveLead: body({ hip: [16, -8], knee: [18, 14], arm: [96, 150], out: [0, 44], elbow: [48, 86], wrist: [0, -18], lean: 0, turn: 0, twist: 2 }),
  serveHit: body({ hip: [20, -12], knee: [18, 14], arm: [40, 170], out: [-8, 10], elbow: [92, 7], lean: 6, turn: 8, twist: 26, tilt: 7 }),
  serveHold: body({ hip: [24, -12], knee: [24, 20], arm: [26, 128], out: [4, 2], elbow: [74, 12], wrist: [0, -8], lean: 13, turn: 10, twist: 30, tilt: 4 }),
  // Jump float serve, measured: tossed low with both hands, off the left foot, short firm hit.
  floatDip: body({ hip: [52, 36], knee: [66, 58], arm: [50, 44], out: -6, roll: 12, elbow: [44, 46], lean: 36, turn: -10, twist: -6 }),
  floatToss: body({ hip: [44, 0], knee: [50, 24], arm: [66, 66], out: [-2, 0], roll: 14, palm: 0, elbow: [62, 62], lean: 8, turn: -16, twist: -10 }),
  floatRise: body({ hip: [38, -14], knee: [50, 38], arm: [88, 104], out: [24, 26], elbow: [98, 94], wrist: [0, -10], lean: -1, turn: -34, twist: -14 }),
  floatCock: body({ hip: [-4, -20], knee: [6, 38], arm: [138, 84], out: [12, 100], elbow: [70, 82], wrist: [0, -18], lean: -11, turn: -32, twist: -17 }),
  floatHigh: body({ hip: [-8, -15], knee: [6, 26], arm: [52, 108], out: [-14, 92], elbow: [90, 86], wrist: [0, -20], lean: -12, turn: -22, twist: -22 }),
  floatHit: body({ hip: [8, 2], knee: [16, 22], arm: [30, 170], out: [-10, 10], elbow: [102, 7], lean: 0, turn: -2, twist: 20, tilt: 7 }),
  floatHold: body({ hip: [22, 20], knee: [26, 26], arm: [18, 118], out: [-4, 12], elbow: [108, 14], wrist: [0, -8], lean: 6, turn: 4, twist: 22, tilt: 4 }),
  floatLand: body({ hip: [40, 40], knee: [58, 58], arm: [28, 36], out: [24, 26], elbow: [70, 40], lean: 14, turn: 4, twist: 8 }),
  // Underhand serve: the ball rests on the left hand, the right arm swings under it like a pendulum.
  underReady: body({ hip: [30, 16], knee: [34, 30], arm: [56, -8], out: [-20, 8], palm: [-90, 0], elbow: [16, 10], lean: 20, turn: -8, twist: -8 }),
  underBack: body({ hip: [34, 14], knee: [40, 36], arm: [58, -62], out: [-20, 10], palm: [-90, 0], elbow: [16, 6], lean: 24, turn: -12, twist: -16 }),
  underHit: body({ hip: [30, -6], knee: [30, 18], arm: [46, 52], out: [-6, -4], palm: [-90, 0], elbow: [14, 6], lean: 18, turn: 4, twist: 10 }),
  underEnd: body({ hip: [22, -12], knee: [22, 16], arm: [20, 122], out: [6, -2], elbow: [20, 10], lean: 8, turn: 8, twist: 16 }),
  // Block: hands stay high, short dip, press over the net.
  blockLoad: body({ hip: 48, knee: 78, arm: 72, out: 12, elbow: 118, wrist: -20, lean: 22 }),
  blockUp: body({ hip: 4, knee: 6, arm: 128, out: 4, elbow: 60, wrist: -10, lean: 4 }),
  block: body({ hip: 14, knee: 12, arm: 152, out: -3, elbow: 4, wrist: 16, lean: 10 }),
  // Saves: a long step under a wide ball, one arm for the ones out of reach.
  lunge: body({ hip: [44, 66], knee: [40, 84], arm: 64, out: -17, elbow: 9, wrist: 18, lean: 30, tilt: -14 }),
  oneArm: body({ hip: [40, 74], knee: [44, 84], arm: [10, 74], out: [30, 4], palm: [0, -90], elbow: [40, 6], wrist: [0, 6], lean: 38, twist: 16 }),
  // Warming up
  armsBack: body({ hip: 12, knee: 20, arm: -52, out: 14, elbow: 6, lean: 12 }),
  squat: body({ hip: 84, knee: 98, arm: 84, out: 2, elbow: 6, lean: 32 }),
  // Everything around the rally
  carry: body({ hip: 5, knee: 10, arm: 24, out: 9, roll: 10, elbow: 66, lean: 2 }),
  pickup: body({ hip: 88, knee: 104, arm: 78, out: -8, elbow: 8, lean: 46 }),
  cheer: body({ hip: 5, knee: 11, arm: 162, out: 20, elbow: 18, lean: -4 }),
  reach: body({ hip: 28, knee: 40, arm: 92, out: 3, elbow: 12, wrist: -40, lean: 20 }),
  wave: body({ hip: 4, knee: 8, arm: [5, 164], out: [9, 14], elbow: [18, 12], lean: 1 }),
  slump: body({ hip: 8, knee: 14, arm: 10, out: 6, elbow: 12, lean: 18 }),
} satisfies Record<string, Pose>;
export type PoseName = keyof typeof POSES;
export type Key = readonly [number, PoseName];
export const mixPose = (a: Pose, b: Pose, k: number): Pose => a.map((v, i) => lerp(v, b[i], k));

// Flow through the positions without stopping at each one, and without
// overshooting a joint (monotone cubic).
export function keyed(keys: readonly Key[] | undefined, t: number): Pose {
  if (!keys?.length) return POSES.ready;
  const n = keys.length;
  if (t <= keys[0][0]) return POSES[keys[0][1]];
  if (t >= keys[n - 1][0]) return POSES[keys[n - 1][1]];
  let i = 1; while (t >= keys[i][0]) i++;
  const at = (k: number) => POSES[keys[k][1]] as Pose; const T = (k: number) => keys[k][0];
  return at(i).map((_, j) => through(i, t, n, T, (k) => at(k)[j]));
}
function through(i: number, t: number, n: number, T: (k: number) => number, y: (k: number) => number): number {
  const h = T(i) - T(i - 1); const u = (t - T(i - 1)) / h; const u2 = u * u; const u3 = u2 * u;
  const slope = (k: number) => {
    if (k <= 0 || k >= n - 1) return 0;
    const a = (y(k) - y(k - 1)) / (T(k) - T(k - 1)); const b = (y(k + 1) - y(k)) / (T(k + 1) - T(k));
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  // A path that ends at time 0 is a run-up: it is still moving at the end.
  const only = (y(i) - y(i - 1)) / h; const free = n > 2 && T(n - 1) === 0;
  const m0 = slope(i - 1); const m1 = free && i === n - 1 ? only : slope(i);
  return (2 * u3 - 3 * u2 + 1) * y(i - 1) + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * y(i) + (u3 - u2) * h * m1;
}

// ---- moving about ----
interface Footfall { foot: 0 | 1; lift: number; land: number; at: XZ; yaw: number }
export interface Move {
  from: number; to: number; at: XZ;
  via?: XZ[];                   // curve through these on the way
  shuffle?: boolean;            // keep facing the net
  air?: boolean;                // drifting during a jump: feet leave and land together
  steps?: Footfall[];           // exact footwork; otherwise worked out from the distance
  path?: (readonly [number, number])[]; // where the body is along the move: [seconds before the end, 0..1]
  stagger?: number;             // finish with the right foot this far in front
}
export interface Script { start: XZ; face?: number; // turned this far left (+) of the net for their touches
  turned?: number; // stands facing this far left of the net the whole time
  faceFrom?: number; // only from this time, for a blocker who then sets
 
  moves?: Move[]; keys?: Key[]; jumps?: (readonly [number, number])[] } // jump: [middle, height]

const STANCE = 0.19; // half the distance between the feet

function along(path: readonly (readonly [number, number])[], t: number): number {
  if (t >= 0) return 1;
  if (t <= path[0][0]) return path[0][1];
  let i = 1; while (t >= path[i][0]) i++;
  return through(i, t, path.length, (k) => path[k][0], (k) => path[k][1]);
}

export function place(s: Script, t: number): { x: number; z: number; move: Move | null } {
  let [x, z] = s.start; let move: Move | null = null;
  for (const m of s.moves ?? []) {
    if (t <= m.from) break;
    const k = clamp01((t - m.from) / (m.to - m.from));
    // Gentle start and stop; a run-up keeps its speed into the jump; flight is even.
    const e = m.air ? k : m.path ? along(m.path, t - m.to) : smooth(k);
    if (m.via) { // Catmull-Rom through the points
      const q: XZ[] = [[x, z], ...m.via, m.at]; const u = e * (q.length - 1); const i = Math.min(q.length - 2, Math.floor(u)); const f = u - i;
      const [a, b, c, d] = [q[Math.max(0, i - 1)], q[i], q[i + 1], q[Math.min(q.length - 1, i + 2)]];
      const mix = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * f + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * f * f + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * f * f * f);
      x = mix(0); z = mix(1);
    } else { x = lerp(x, m.at[0], e); z = lerp(z, m.at[1], e); }
     move = t < m.to ? m : null;
  }
  return { x, z, move };
}

export interface Foot { x: number; y: number; z: number; yaw: number }
interface Swing { lift: number; land: number; a: Foot; b: Foot; high: number }
// Where they turn and where each foot lands, worked out once for the whole
// script by walking through it in time. Reading it back at any `t` is then
// exact, in either direction.
interface Track { yaw: Float32Array; tall: Float32Array; swings: [Swing[], Swing[]] }
export type Look = (t: number) => XZ | null; // where the ball is, or null when they hold it
const HZ = 120;
const tracks = new WeakMap<Script, Track>();
const near = (a: number, to: number) => { while (a - to > Math.PI) a -= 2 * Math.PI; while (a - to < -Math.PI) a += 2 * Math.PI; return a; };
// A foot's place beside the body: side -1 left, 1 right; `ahead` towards where they face.
const beside = (x: number, z: number, yaw: number, side: number, wide: number, ahead: number): Foot => ({
  x: x + side * wide * Math.cos(yaw) - ahead * Math.sin(yaw), y: 0, z: z - side * wide * Math.sin(yaw) - ahead * Math.cos(yaw), yaw: yaw - side * 0.14,
});
// Positions that belong to a touch: they square up for these, whatever the ball does.
const SQUARE = /^(pass|lunge|oneArm|squat|armsBack|set|stride|gather|load|drive|rise|bow|whip|strike|snap|after|land|serve|float|under|toss|jump|block|pickup|reach)/;
const speedAt = (s: Script, t: number) => { const a = place(s, t - 0.04); const b = place(s, t + 0.04); return { x: (b.x - a.x) / 0.08, z: (b.z - a.z) / 0.08, v: Math.hypot(b.x - a.x, b.z - a.z) / 0.08 }; };

function track(s: Script, base: number, look: Look): Track {
  const old = tracks.get(s); if (old) return old;
  const moves = s.moves ?? []; const keys = s.keys ?? [];
  const end = Math.max(16, ...moves.map((m) => m.to), ...keys.map((k) => k[0])) + 2; const n = Math.ceil(end * HZ);
  const square = keys.filter(([, k]) => SQUARE.test(k)).map(([t]) => [t - 0.85, t + 0.12] as const);
  const front = (t: number) => base + (t >= (s.faceFrom ?? 0) ? s.face ?? 0 : 0);

  // Which way the body faces: along a run, square for a touch, otherwise at the ball.
  const yaw = new Float32Array(n); let y = base; let rate = 0; let aim = base;
  const want = (t: number) => {
    if (square.some(([a, b]) => t >= a && t <= b)) return front(t);
    const { move } = place(s, t); const go = speedAt(s, t);
    const soon = moves.find((m) => m.from > t && m.from < t + 0.4 && !m.shuffle && !m.steps && !m.air); // turn first, then run
    if (soon && !move && t > 0) { const q = place(s, soon.from); if (Math.hypot(soon.at[0] - q.x, soon.at[1] - q.z) > 0.5) return near(Math.atan2(q.x - soon.at[0], q.z - soon.at[1]), y); }
    if (move?.steps || move?.air) return front(t);
    if (move && !move.shuffle && go.v > 0.12) return near(Math.atan2(-go.x, -go.z), y);
    const ball = look(t); const me = place(s, t); if (!ball) return base;
    const dx = ball[0] - me.x; const dz = ball[1] - me.z; if (Math.hypot(dx, dz) < 1.1) return aim;
    const off = near(Math.atan2(-dx, -dz), y) - base; const ours = Math.cos(base) * ball[1] > 0;
    const most = ours ? 2.05 : 0.75; return base + Math.min(most, Math.max(-most, off * 0.9));
  };
  aim = want(0); y = aim;
  for (let i = 0; i < n; i++) {
    aim = want(i / HZ + 0.12); if (Math.abs(aim - y) > Math.PI + 0.3) aim = near(aim, y);
    rate += ((aim - y) * 64 - rate * 16) / HZ; rate = Math.min(3.6, Math.max(-3.6, rate)); y += rate / HZ; yaw[i] = y;
  }
  const yawAt = (t: number) => yaw[Math.min(n - 1, Math.max(0, Math.round(t * HZ)))];

  // Feet: one at a time, the one furthest from where it should be.
  const p0 = place(s, 0); const now: [Foot, Foot] = [beside(p0.x, p0.z, yawAt(0), -1, STANCE, 0), beside(p0.x, p0.z, yawAt(0), 1, STANCE, 0)];
  const swings: [Swing[], Swing[]] = [[{ lift: -2, land: -1, a: now[0], b: now[0], high: 0 }], [{ lift: -2, land: -1, a: now[1], b: now[1], high: 0 }]];
  const step = (f: 0 | 1, lift: number, land: number, b: Foot, high: number) => { swings[f].push({ lift, land, a: now[f], b, high }); now[f] = b; };
  const home = (f: 0 | 1, t: number) => {
    const q = place(s, t); const v = speedAt(s, t).v; const last = moves.filter((m) => m.from <= t).pop(); const stag = v < 0.4 ? (last?.stagger ?? 0) / 2 : 0;
    return beside(q.x, q.z, yawAt(t), f ? 1 : -1, last && !last.shuffle && !last.steps ? lerp(STANCE, 0.09, smooth(v / 1.2)) : STANCE, f ? stag : -stag);
  };
  const set = moves.filter((m) => m.steps || m.air).map((m) => ({ m, from: Math.min(m.from, ...(m.steps ?? []).map((q) => q.lift)), to: m.steps ? Math.max(...m.steps.map((q) => q.land)) : m.to }));
  let t = 0; let prev: 0 | 1 = 1;
  while (t < end - 1) {
    const fixed = set.find((q) => q.from <= t + 1e-6 && q.to > t);
    if (fixed) {
      if (fixed.m.air) for (const f of [0, 1] as const) step(f, fixed.m.from, fixed.m.to, beside(...fixed.m.at, yawAt(fixed.m.to), f ? 1 : -1, STANCE, f ? -0.05 : 0.05), 0);
      else for (const q of fixed.m.steps!) step(q.foot, q.lift, q.land, { x: q.at[0], y: 0, z: q.at[1], yaw: q.yaw }, 0.05 + 0.07 * Math.min(1, Math.hypot(q.at[0] - now[q.foot].x, q.at[1] - now[q.foot].z)));
      t = fixed.to; continue;
    }
    const v = speedAt(s, t + 0.12).v; const spin = Math.abs(yawAt(t + 0.15) - yawAt(t)) / 0.15;
    const swing = Math.max(0.19, Math.min(0.34, 0.36 - 0.05 * v) - 0.05 * Math.min(2.4, spin));
    const next = Math.min(...set.filter((q) => q.from > t).map((q) => q.from), Infinity);
    const inAir = (s.jumps ?? []).some(([mid, h]) => t + swing > mid - airtime(h) - 0.1 && t < mid + airtime(h) + 0.12);
    if (t + swing <= next && !inAir) {
      const off = ([0, 1] as const).map((f) => { const q = home(f, t + swing); return Math.hypot(q.x - now[f].x, q.z - now[f].z) + Math.abs(near(q.yaw - now[f].yaw, 0)) * 0.22; });
      const go = speedAt(s, t + 0.15); const right = go.x * Math.cos(yawAt(t)) - go.z * Math.sin(yawAt(t)) >= 0;
      const f: 0 | 1 = Math.abs(off[0] - off[1]) < 0.03 ? (v > 0.3 && right ? 1 : v > 0.3 ? 0 : prev === 1 ? 0 : 1) : off[0] > off[1] ? 0 : 1;
      if (off[f] > (v > 0.4 ? 0.12 : 0.09)) {
        const to = home(f, Math.min(next, t + swing * (v > 0.4 ? 1.5 : 1))); const far = Math.hypot(to.x - now[f].x, to.z - now[f].z);
        step(f, t, t + swing, to, 0.025 + 0.08 * Math.min(1, far)); prev = f; t += swing; continue;
      }
    }
    t += 1 / HZ;
  }
  // How tall they can stand with the feet where they are, smoothed so the hips
  // glide down into a long stride instead of dropping.
  const LEGS = THIGH + SHIN - 0.02; const limit = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const q = place(s, i / HZ); limit[i] = 1.03;
    if ((s.jumps ?? []).some(([mid, h]) => Math.abs(i / HZ - mid) < airtime(h))) continue;
    for (const f of [0, 1] as const) {
      const w = footAt(swings[f], i / HZ); if (w.y > 0.02) continue;
      const hx = q.x + (f ? 1 : -1) * 0.098 * Math.cos(yaw[i]) - (w.x - Math.sin(w.yaw) * 0.1); const hz = q.z - (f ? 1 : -1) * 0.098 * Math.sin(yaw[i]) - (w.z - Math.cos(w.yaw) * 0.1);
      limit[i] = Math.min(limit[i], 0.14 + Math.sqrt(Math.max(0.2, LEGS * LEGS - hx * hx - hz * hz)));
    }
  }
  const W = 9; const low = limit.map((_, i) => { let m = 2; for (let k = Math.max(0, i - W); k <= Math.min(n - 1, i + W); k++) m = Math.min(m, limit[k]); return m; });
  const blur = (a: Float32Array) => a.map((_, i) => { let m = 0; for (let k = i - W; k <= i + W; k++) m += a[Math.min(n - 1, Math.max(0, k))]; return m / (2 * W + 1); });
  const out = { yaw, tall: blur(low), swings }; tracks.set(s, out); return out;
}

function footAt(swings: Swing[], t: number): Foot {
  let i = swings.length - 1; while (i > 0 && t < swings[i].lift) i--;
  const w = swings[i]; if (t >= w.land) return w.b;
  const k = clamp01((t - w.lift) / (w.land - w.lift)); const e = lerp(k, smooth(k), 0.8);
  return { x: lerp(w.a.x, w.b.x, e), z: lerp(w.a.z, w.b.z, e), y: w.high * Math.sin(Math.PI * Math.pow(k, 0.8)), yaw: w.a.yaw + near(w.b.yaw - w.a.yaw, 0) * e };
}

// ---- skills. `t` is always the moment of contact. ----
export const passAt = (t: number): Key[] => [[t - 0.75, 'ready'], [t - 0.24, 'passStart'], [t, 'passHit'], [t + 0.22, 'passEnd'], [t + 0.42, 'passEnd'], [t + 1, 'ready']];
export const setAt = (t: number): Key[] => [[t - 0.75, 'ready'], [t - 0.26, 'setStart'], [t, 'setIn'], [t + SET_HOLD, 'setOut'], [t + 0.24, 'setEnd'], [t + 0.5, 'setEnd'], [t + 1.05, 'ready']];
export const SET_HOLD = 0.08; // the ball is in the fingers for about 0.07 to 0.09 s
export const throwAt = (t: number): Key[] => [[t - 0.5, 'carry'], [t - 0.2, 'setStart'], [t, 'setIn'], [t + SET_HOLD, 'setOut'], [t + 0.24, 'setEnd'], [t + 0.8, 'stand']];
export const cheerAt = (t: number, len = 1.3): Key[] => [[t, 'ready'], [t + 0.3, 'cheer'], [t + len, 'cheer'], [t + len + 0.4, 'stand']];

const airtime = (h: number) => Math.sqrt(h / 4.9);
export const SPIKE_JUMP = 0.85;
const DRIFT = 0.3; // how far they float forward on the way up, and again on the way down

// Four-step approach (right, left, right, left: slow to fast, short to long),
// jump off both feet, land on both. `hit` is where the body is at contact.
export function spike(t: number, start: XZ, hit: XZ, team: 1 | -1, drift = DRIFT): Required<Omit<Script, 'start' | 'face' | 'faceFrom' | 'turned'>> {
  const base = team === 1 ? 0 : Math.PI; const up = airtime(SPIKE_JUMP);
  const len = Math.hypot(hit[0] - start[0], hit[1] - start[1]); const d: XZ = [(hit[0] - start[0]) / len, (hit[1] - start[1]) / len];
  const off: XZ = [hit[0] - d[0] * drift, hit[1] - d[1] * drift]; const run = len - drift;
  const down: XZ = [hit[0] + d[0] * drift, hit[1] + d[1] * drift];
  const yaw = Math.atan2(-d[0], -d[1]);
  const spot = (along: number, side: number, wide: number): XZ => { const f = beside(start[0] + d[0] * along, start[1] + d[1] * along, yaw, side, wide, 0); return [f.x, f.z]; };
  const plant = base - 0.7; // both feet turned towards the right at the plant
  const go = t - up; const long = run - 1.2; // take-off, and where the long last stride begins
  return {
    moves: [
      { from: go - 1.35, to: go, at: off, path: [[-1.35, 0], [-1.02, (long * 0.3) / run], [-0.66, (long - 0.2) / run], [-0.4, (long + 0.45) / run], [-0.3, (long + 0.72) / run], [-0.16, (long + 1.02) / run], [0, 1]], steps: [
        { foot: 1, lift: go - 1.32, land: go - 1.02, at: spot(long * 0.55, 1, 0.1), yaw },
        { foot: 0, lift: go - 0.98, land: go - 0.66, at: spot(long, -1, 0.1), yaw },
        { foot: 1, lift: go - 0.64, land: go - 0.3, at: spot(run + 0.02, 1, 0.17), yaw: plant },
        { foot: 0, lift: go - 0.38, land: go - 0.15, at: spot(run + 0.2, -1, 0.17), yaw: plant - 0.15 },
      ] },
      { from: go, to: t + up, at: down, air: true },
    ],
    keys: [[go - 1.4, 'ready'], [go - 0.85, 'stride'], [go - 0.45, 'gather'], [go - 0.19, 'load'], [go, 'drive'], [t - 0.3, 'rise'], [t - 0.19, 'bow'], [t - 0.08, 'whip'], [t, 'strike'], [t + 0.11, 'snap'], [t + up - 0.06, 'after'], [t + up + 0.14, 'land'], [t + 1.1, 'ready']],
    jumps: [[t, SPIKE_JUMP]],
  };
}

// Jump serve: throw it high and forward, then the spike approach. Take off
// behind the line, land inside the court.
export const JUMP_TOSS = 1.62;
export function jumpServe(t: number, start: XZ, hit: XZ, team: 1 | -1): Required<Omit<Script, 'start' | 'face' | 'faceFrom' | 'turned'>> {
  const run = spike(t, start, hit, team, 0.65);
  return { ...run, keys: [[t - 2.3, 'carry'], [t - 1.95, 'jumpDip'], [t - JUMP_TOSS, 'jumpToss'], [t - 1.45, 'jumpToss'], ...run.keys.slice(1)] };
}

// Block: short dip, straight up, hands over the net. `t` is the top of the jump.
export const BLOCK_JUMP = 0.7;
export const blockAt = (t: number): Required<Pick<Script, 'keys' | 'jumps'>> => ({
  keys: [[t - 0.9, 'netReady'], [t - 0.6, 'blockLoad'], [t - airtime(BLOCK_JUMP), 'blockUp'], [t - 0.18, 'block'], [t + 0.24, 'block'], [t + 0.5, 'blockLoad'], [t + 1, 'netReady']],
  jumps: [[t, BLOCK_JUMP]],
});
// The little hop defenders time to the other side's hit, landing ready to push off.
export const splitStep = (t: number): readonly [number, number] => [t - 0.06, 0.045];

// Standing float serve: toss, step with the left foot, firm hand, short finish.
export const SERVE_STEP = 0.3;
export const TOSS = 0.8; // seconds from letting go to contact
export function serve(t: number, spot: XZ, team: 1 | -1): Required<Pick<Script, 'moves' | 'keys'>> {
  const base = team === 1 ? 0 : Math.PI; const at: XZ = [spot[0], spot[1] - SERVE_STEP * team];
  const left = beside(...at, base, -1, 0.13, 0.27);
  return {
    moves: [{ from: t - 0.55, to: t + 0.08, at, steps: [{ foot: 0, lift: t - 0.5, land: t - 0.14, at: [left.x, left.z], yaw: base + 0.05 }] }],
    keys: [[t - 1.7, 'carry'], [t - 1.25, 'serveReady'], [t - 1.05, 'serveDip'], [t - TOSS, 'toss'], [t - 0.24, 'toss'], [t - 0.08, 'serveLead'], [t, 'serveHit'], [t + 0.13, 'serveHold'], [t + 0.5, 'serveHold'], [t + 1.1, 'stand']],
  };
}

// Jump float serve: walk in, toss with both hands, a small jump off the left
// foot, land on both and carry on into the court.
export const FLOAT_JUMP = 0.3; export const FLOAT_TOSS = 0.68;
export function floatServe(t: number, start: XZ, hit: XZ, team: 1 | -1): Required<Pick<Script, 'moves' | 'keys' | 'jumps'>> {
  const base = team === 1 ? 0 : Math.PI; const up = airtime(FLOAT_JUMP); const go = t - up; const z = (ahead: number) => hit[1] - ahead * team;
  const off: XZ = [hit[0], z(-0.25)]; const run = Math.abs(start[1] - off[1]); const foot = (ahead: number, side: -1 | 1): XZ => { const f = beside(off[0], off[1] - ahead * team, base, side, 0.1, 0); return [f.x, f.z]; };
  return {
    moves: [
      { from: go - 1.25, to: go, at: off, path: [[-1.25, 0], [-0.85, 0.36], [-0.42, 0.78], [0, 1]], steps: [
        { foot: 1, lift: go - 1.2, land: go - 0.82, at: foot(-run * 0.5, 1), yaw: base - 0.1 },
        { foot: 0, lift: go - 0.74, land: go - 0.38, at: foot(0.02, -1), yaw: base - 0.25 },
        { foot: 1, lift: go - 0.3, land: go - 0.04, at: foot(-0.12, 1), yaw: base - 0.3 },
      ] },
      { from: go, to: t + up, at: [hit[0], z(0.35)], air: true },
    ],
    keys: [[t - 1.6, 'carry'], [t - 1, 'floatDip'], [t - FLOAT_TOSS, 'floatToss'], [t - 0.44, 'floatRise'], [t - 0.26, 'floatCock'], [t - 0.12, 'floatHigh'], [t, 'floatHit'], [t + 0.12, 'floatHold'], [t + up + 0.1, 'floatLand'], [t + 0.9, 'stand']],
    jumps: [[t, FLOAT_JUMP]],
  };
}

// Underhand serve: the same step, no toss, a long swing from behind.
export function underServe(t: number, spot: XZ, team: 1 | -1): Required<Pick<Script, 'moves' | 'keys'>> {
  return {
    moves: serve(t, spot, team).moves,
    keys: [[t - 1.6, 'carry'], [t - 1.05, 'underReady'], [t - 0.75, 'underReady'], [t - 0.32, 'underBack'], [t, 'underHit'], [t + 0.24, 'underEnd'], [t + 0.6, 'underEnd'], [t + 1.2, 'stand']],
  };
}

const moving = (s: Script, t: number) => (s.moves ?? []).some((m) => t > m.from - 0.2 && t < m.to + 0.2);

// ---- one player at one moment ----
// `dip` is how far the hips give before a take-off and after a landing.
export interface PlayerState {
  x: number; z: number; jump: number; dip: number; tall: number; yaw: number; pose: Pose; feet: [Foot, Foot];
  shift: number;                // weight over one foot: hips this far to the right
  drop: number;                 // the hip on the lifted leg sinks
  curl: number;                 // fingers: 0 spread for the ball, 1 loosely closed
  grip?: Grip;
}
// The ball these hands are on, and how firmly (0..1) each one follows it.
export interface Grip { at: readonly [number, number, number]; L: number; R: number; arms: boolean }

// Hands open for the ball, and for these the pose is exact: nothing is added.
const OPEN = /^(set|block|whip|strike|serve|float|toss|jump|under|reach|cheer|wave|pickup)/;
const EXACT = /^(pass|lunge|oneArm|squat|armsBack|set|stride|gather|load|drive|rise|bow|whip|strike|snap|after|serve|float|under|toss|jump|block|pickup|carry|wave)/;
// 0..1 between keys, for whatever the pattern picks out.
function share(keys: readonly Key[] | undefined, t: number, which: RegExp): number {
  if (!keys?.length) return 0; const on = (i: number) => (which.test(keys[i][1]) ? 1 : 0);
  if (t <= keys[0][0]) return on(0); if (t >= keys[keys.length - 1][0]) return on(keys.length - 1);
  let i = 1; while (t >= keys[i][0]) i++; return lerp(on(i - 1), on(i), smooth((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])));
}
// Slow, never quite repeating drift, different for every player.
const drift = (t: number, seed: number, k: number) => Math.sin(t * (0.9 + 0.23 * k) + seed * (1.3 + k)) * 0.6 + Math.sin(t * (1.9 + 0.31 * k) + seed * (2.1 + 0.7 * k)) * 0.4;

export function sampleScript(s: Script, t: number, base: number, sway: number, look: Look): PlayerState {
  const p = place(s, t); const v = speedAt(s, t).v; const tr = track(s, base, look);
  const i = Math.min(tr.yaw.length - 1.001, Math.max(0, t * HZ)); const read = (a: Float32Array) => lerp(a[Math.floor(i)], a[Math.floor(i) + 1], i % 1); const yaw = read(tr.yaw);
  const f: [Foot, Foot] = [footAt(tr.swings[0], t), footAt(tr.swings[1], t)];
  let jump = 0; let dip = 0; let ground = 1; // ground: fades to 0 around a jump
  for (const [mid, h] of s.jumps ?? []) {
    jump = Math.max(jump, h - 4.9 * (t - mid) ** 2);
    // Leaves and lands at the speed the jump needs, so nothing snaps.
    ground = Math.min(ground, smooth((Math.abs(t - mid) - airtime(h)) / 0.22));
    const u = airtime(h); const speed = 9.8 * u; const before = mid - u - t; const after = t - mid - u;
    if (before > 0) dip += speed * before * Math.exp(-before / 0.065); else if (after > 0) dip += speed * after * Math.exp(-after / 0.085);
  }
  // Between touches the body is loose: the arms trail the trunk, each player
  // has their own stance, and nobody holds still.
  const free = (1 - share(s.keys, t, EXACT)) * ground;
  let pose = keyed(s.keys, t);
  if (free > 0) {
    const late = keyed(s.keys, t - 0.05); const later = keyed(s.keys, t - 0.1); const own = (k: number) => Math.sin(sway * (3.7 + k) + k * 2.4);
    const low = clamp01((pose[J.hip] + pose[J.hip + 1]) / 1.4); // 1 when crouched and waiting
    const bounce = Math.sin(t * (7.2 + own(1)) + sway * 5) * (0.5 + 0.5 * drift(t, sway, 9)) * low * (1 - clamp01(v / 1.5));
    pose = pose.map((q, j) => {
      const left = j % 2 === 0; let to = q;
      if (j >= J.arm && j < J.roll) to = late[j]; else if (j >= J.roll && j < J.lean) to = later[j];
      if (j < J.knee) to += (0.05 * own(2) + 0.025 * bounce) * low + 0.015 * drift(t, sway, 1);
      else if (j < J.arm) to += (0.09 * own(2) + 0.055 * bounce) * low + 0.03 * drift(t, sway, 1);
      else if (j < J.out) to += 0.13 * own(left ? 3 : 4) * (0.4 + low) + 0.07 * drift(t, sway, left ? 2 : 3) - 0.03 * bounce;
      else if (j < J.roll) to += 0.05 * own(left ? 5 : 6) + 0.025 * drift(t, sway, left ? 4 : 5);
      else if (j >= J.elbow && j < J.wrist) to = Math.max(0.12, to + 0.2 * own(left ? 7 : 8) * (0.4 + low) + 0.09 * drift(t, sway, left ? 6 : 7));
      else if (j === J.lean) to += 0.06 * own(9) * low + 0.02 * drift(t, sway, 8);
      else if (j === J.twist) to += 0.05 * drift(t, sway, 3); else if (j === J.turn) to += 0.04 * drift(t, sway, 5);
      return lerp(q, to, free);
    });
  }
  // Leaning into a start, back out of a stop, and into a bend.
  const run = p.move && (p.move.steps || p.move.air) ? 0 : ground; let push = 0; let bank = 0;
  if (run && (p.move || moving(s, t))) {
    const a = speedAt(s, t - 0.09); const b = speedAt(s, t + 0.13); const ax = (b.x - a.x) / 0.22; const az = (b.z - a.z) / 0.22;
    push = Math.max(-0.16, Math.min(0.2, 0.034 * (-ax * Math.sin(yaw) - az * Math.cos(yaw)))) * (0.35 + 0.65 * free) * run;
    bank = Math.max(-0.16, Math.min(0.16, -0.03 * (ax * Math.cos(yaw) - az * Math.sin(yaw)))) * (0.35 + 0.65 * free) * run;
    pose = pose.map((q, j) => (j === J.lean ? q + push : j === J.tilt ? q + bank : q));
  }
  const walk = p.move && !p.move.shuffle && !p.move.air && !p.move.steps && jump === 0 ? smooth(v / 1.2) : 0;
  if (walk > 0) {
    // Arms swing against the legs.
    const ahead = (q: Foot) => -(q.x - p.x) * Math.sin(yaw) - (q.z - p.z) * Math.cos(yaw);
    const swing = Math.max(-1, Math.min(1, (ahead(f[0]) - ahead(f[1])) * 1.3)); const fast = clamp01(v / 3.5);
    const holding = s.keys?.some(([k, n], j) => n === 'carry' && k <= t && !(s.keys![j + 1] && s.keys![j + 1][0] < t)) ?? false;
    const go = body({ tilt: bank / DEG, hip: 12 + fast * 10, knee: 20 + fast * 18, arm: [8 - swing * 34, 8 + swing * 34], out: 8, roll: 14, elbow: 35 + fast * 50, lean: 3 + fast * 10 + push / DEG, twist: -swing * 14, turn: swing * 9 });
    pose = mixPose(pose, holding ? go.map((q, j) => (j >= J.arm && j < J.lean ? pose[j] : q)) : go, walk);
  }
  // Over the standing foot while the other is in the air; otherwise from one to the other now and then.
  const lifted = clamp01(f[1].y / 0.06) - clamp01(f[0].y / 0.06);
  const shift = ground * (-0.028 * lifted * (1 - 0.5 * clamp01(v / 3)) + 0.04 * drift(t * 0.8, sway, 2) * free * (1 - clamp01(v / 0.6)));
  const drop = ground * 0.07 * lifted * clamp01(0.3 + v / 2);
  return { x: p.x, z: p.z, jump, dip, tall: read(tr.tall), yaw, pose, feet: f, shift, drop, curl: 1 - share(s.keys, t, OPEN) };
}
