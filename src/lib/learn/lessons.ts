// Every lesson on the Learn tab. The first ones are staged in choreo.ts; the
// rest are here, mostly one attack staged different ways by `play`.
// Rules follow the FIVB Official Volleyball Rules 2025-2028.
import {
  AWAY_SET, BALL_R, MISTAKES, PASS_AT, RALLY_STEPS, ROTATION, RUN_FROM, SERVE_SPOT, SETTER, SET_AT, SPIKE_AT, WIDE,
  awayBase, awayTeam, hand, homeBase, homeTeam, none, ourServe, setBall, shot, stay, thrown, tossed, window01, zoneOf,
  type BallEvent, type Lesson, type P3, type Shot, type Step,
} from './choreo.ts';
import { SET_HOLD, blockAt, jumpServe, passAt, serve, setAt, spike, splitStep, throwAt, type Key, type Move, type Script, type XZ } from './motion.ts';

type Extra = Partial<Omit<Step, 'home' | 'away' | 'ball' | 'id'>>;
interface Play {
  r?: number;                                   // how often we have rotated
  spots?: Record<number, XZ>;                   // where each player starts, if not on their spot
  served?: boolean;                             // from a serve; otherwise an easy ball over the net
  passer: number; passAt?: XZ;
  setter: number; setAt?: XZ;
  hitter: number; from: XZ; hit: XZ; drift?: number;
  tempo: number;                                // seconds from the set to the hit
  lands: P3; flight?: number;
  blockers?: Record<number, XZ>;                // of the other team
  after?: (hit: number) => BallEvent[];         // instead of the ball landing at `lands`
  moves?: Record<number, (hit: number) => Partial<Script>>;
}
const AWAY_FLOAT: XZ = [-3, -10];

function play(id: string, p: Play, extra: Extra = {}): Step {
  const r = p.r ?? 0; const start = p.served ? 1.9 : 0.7; const pass = p.served ? 3.3 : 2.2; const set = pass + 1.3; const hit = set + SET_HOLD + p.tempo;
  const passAtXZ = p.passAt ?? PASS_AT; const setAtXZ = p.setAt ?? SET_AT; const home = (i: number) => p.spots?.[i] ?? homeBase(i, r);
  const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const go = (i: number, to: XZ, from: number, till: number, more: Partial<Move> = {}): Move[] => (far(home(i), to) < 0.05 ? [] : [{ from, to: till, at: to, shuffle: far(home(i), to) < 3.2, ...more }]);
  const run = spike(hit, p.from, p.hit, 1, p.drift);
  const runs = Math.min(...run.moves.map((m) => m.from));
  const end = hit + 2.3;
  return {
    id, duration: end, cut: true, rotations: stay(r), arrows: none, cam: shot(0, 3, 0.9), ...extra,
    home: homeTeam(r, (i) => {
      const base = { start: home(i) };
      if (i === p.passer) return { ...base, moves: go(i, passAtXZ, start + 0.05, pass - 0.55), keys: [[0, 'ready'], ...passAt(pass)], jumps: [splitStep(start)] };
      if (i === p.setter) return { ...base, face: SETTER, moves: go(i, setAtXZ, start - (p.served ? 0 : 0.6), set - 0.7, { stagger: 0.2 }), keys: [[0, 'ready'], ...setAt(set)] };
      if (i === p.hitter) return { ...base, moves: [...go(i, p.from, p.served ? start : 0.3, runs - 0.05), ...run.moves], keys: [[0, 'ready'], ...run.keys], jumps: run.jumps };
      return { ...base, keys: [[0, 'ready']], jumps: [splitStep(start)], ...p.moves?.[i]?.(hit) };
    }),
    away: SIX.map((i) => {
      const b = p.blockers?.[i];
      const first: Key[] = !p.served && i === 4 ? [[0, 'carry'], ...throwAt(start), [start + 1.4, 'netReady']] : [[0, 'netReady']]; // the thrower may block too
      if (b) return { start: awayBase(i), moves: [{ from: hit - 1.9, to: hit - 0.65, at: b, shuffle: true }], ...withKeys(first, blockAt(hit + 0.05)) };
      if (p.served && i === 0) { const s = serve(start, AWAY_FLOAT, -1); return { start: AWAY_FLOAT, moves: [...s.moves, { from: start + 0.7, to: start + 2.6, at: awayBase(0) }], keys: [[0, 'carry'], ...s.keys, [start + 2, 'ready']] }; }
      if (!p.served && i === 4) return { start: awayBase(4), keys: [[0, 'carry'], ...throwAt(start), [start + 1.1, 'ready']] };
      return { start: awayBase(i), keys: [[0, 'ready'], [hit - 0.7, 'ready'], [hit - 0.2, 'dig'], [hit + 0.6, 'dig'], [hit + 1.4, 'ready']], jumps: [splitStep(hit)] };
    }),
    ball: [
      { t: 0, held: { team: 'away', player: p.served ? 0 : 4 } },
      ...(p.served ? tossed(AWAY_FLOAT, start, -1) : thrown([0, -2], start, -1)),
      { t: pass, fly: hand(passAtXZ, 'pass') }, ...setBall(setAtXZ, set, 1, 0, SETTER),
      { t: hit, fly: hand(p.hit, 'spike') },
      ...(p.after?.(hit) ?? bounce(hit + (p.flight ?? 0.55), p.lands)),
    ],
  };
}
const SIX = [0, 1, 2, 3, 4, 5];
const withKeys = (first: Key[], b: { keys: Key[]; jumps: (readonly [number, number])[] }) => ({ keys: [...first, ...b.keys], jumps: b.jumps });
const bounce = (t: number, [x, , z]: P3): BallEvent[] => { const d = Math.sign(z) || 1; return [{ t, fly: [x, BALL_R, z] }, { t: t + 0.7, fly: [x * 1.25, BALL_R, z + d * 2.4] }, { t: t + 1.7, roll: [x * 1.35, BALL_R, z + d * 3.4] }]; };
// A stretch of a longer play, slowed down.
const part = (s: Step, id: string, a: number, b: number, duration: number, extra: Extra): Step => ({ ...s, id, duration, cut: true, warp: (t) => a + ((b - a) * Math.min(t, duration)) / duration, ...extra });
const still = (id: string, duration: number, home: Script[], extra: Extra = {}): Step => ({
  id, duration, cut: true, rotations: stay(0), arrows: none, home, away: awayTeam({ 0: { start: AWAY_FLOAT, keys: [[0, 'carry']] } }, { keys: [[0, 'ready']] }), ball: [{ t: 0, held: { team: 'away', player: 0 } }], ...extra,
});
// Everyone walks from where they stand to a new shape.
const into = (to: Record<number, XZ>, from = 0.8, till = 2.6, before: Record<number, XZ> = {}, r = 0, pose: Key[] = [[0, 'stand'], [2.4, 'stand'], [3, 'ready']]): Script[] =>
  homeTeam(r, (i) => ({ start: before[i] ?? homeBase(i, r), moves: to[i] ? [{ from, to: till, at: to[i], shuffle: true }] : [], keys: pose }));
const spinTo = (times: number, first = 1, each = 3): Script[] => homeTeam(0, (i) => ({ keys: [[0, 'stand']], moves: Array.from({ length: times }, (_, k) => ({ from: first + k * each, to: first + k * each + 2.3, at: homeBase(i, k + 1) })) }));
const turned = (times: number, first = 1, each = 3) => (t: number) => Math.min(times, Math.max(0, Math.floor((t - first - 2.3) / each) + 1));

// ---- hits, from our side ----
const LEFT = { from: RUN_FROM, hit: SPIKE_AT, tempo: 1.3, lands: [1.5, BALL_R, -5.6] as P3 };
const QUICK = { from: [-1.1, 3.7] as XZ, hit: [0.2, 1.2] as XZ, tempo: 0.42, lands: [-1.4, BALL_R, -5] as P3 };
const RIGHT = { from: [4.2, 3.9] as XZ, hit: [3.4, 1.15] as XZ, tempo: 1.2, lands: [-1.8, BALL_R, -6] as P3 };
const PIPE = { from: [-0.9, 6.1] as XZ, hit: [-0.7, 3.0] as XZ, drift: 0.55, tempo: 1.05, lands: [1.2, BALL_R, -7] as P3, flight: 0.62 };

// ---- positions ----
// Who plays what, by order of serve: the setter starts in spot 1.
const JOBS = ['setter', 'middle', 'outside', 'opposite', 'middle', 'outside'];
const jobs = (_t: number, i: number) => JOBS[i];
const SIDES: Record<number, XZ> = { 5: [-3.1, 2.6], 3: [3.7, 3.4], 4: [-0.4, 2.2], 2: [-3, 6.8], 1: [0, 6.8], 0: [3, 6.6] };
const near = (a: Shot, b: Shot, at: number) => (t: number) => (t < at ? a : b);
const POSITIONS: Step[] = [
  still('jobs', 8, homeTeam(0, (i) => { const at = { setter: 0.8, outside: 2.4, middle: 4, opposite: 5.6 }[JOBS[i]]!; return { keys: [[0, 'stand'], [at, 'stand'], [at + 0.25, 'wave'], [at + 1.1, 'wave'], [at + 1.5, 'stand']] }; }),
    { tags: jobs, focus: () => null, glow: (t) => SIX.filter((i) => ({ setter: 0.8, outside: 2.4, middle: 4, opposite: 5.6 }[JOBS[i]]! <= t && t < { setter: 2.4, outside: 4, middle: 5.6, opposite: 7.2 }[JOBS[i]]!)) }),
  play('setter', { spots: SIDES, passer: 1, setter: 0, hitter: 5, ...LEFT }, { tags: jobs, focus: () => 0, cam: shot(0.8, 3.4, 0.75) }),
  play('outside', { spots: SIDES, passer: 2, passAt: [-2.4, 6.6], setter: 0, hitter: 5, ...LEFT }, { tags: jobs, focus: () => 5, glow: () => [2], cam: shot(-1.4, 3, 0.75) }),
  play('middle', { spots: { ...SIDES, 4: QUICK.from }, passer: 1, setter: 0, hitter: 4, ...QUICK }, { tags: jobs, focus: () => 4, glow: () => [1], cam: shot(0, 2.4, 0.68) }),
  play('opposite', { spots: SIDES, passer: 1, setter: 0, hitter: 3, ...RIGHT }, { tags: jobs, focus: () => 3, cam: shot(1.6, 2.6, 0.72) }),
  still('pairs', 11, spinTo(3), { tags: jobs, pads: true, focus: () => null, rotations: turned(3), arrows: window01(0.4, 9.4), links: [{ a: 0, b: 3 }, { a: 1, b: 4 }, { a: 2, b: 5 }] }),
  (() => {
    const s = serve(2.2, SERVE_SPOT, 1);
    return {
      id: 'switch', duration: 7, cut: true, rotations: stay(0), arrows: none, tags: jobs, focus: () => null, glow: () => [3, 5], cam: near(WIDE, { x: 0, z: 3, near: 0.92 }, 2.3),
      home: homeTeam(0, (i) => (i === 0 ? { start: SERVE_SPOT, moves: [...s.moves, { from: 3.2, to: 4.8, at: homeBase(0, 0) }], keys: [[0, 'carry'], ...s.keys, [4.8, 'ready']] }
        : i === 3 ? { start: [-1.3, 2.4], moves: [{ from: 2.3, to: 4.8, at: [3, 1.6], via: [[0.6, 2.8]] }], keys: [[0, 'stand'], [1.6, 'ready'], [4.4, 'netReady']] }
          : i === 5 ? { start: [1.2, 1.4], moves: [{ from: 2.3, to: 4.8, at: [-3, 1.6], via: [[-0.6, 1.1]] }], keys: [[0, 'stand'], [1.6, 'ready'], [4.4, 'netReady']] }
            : i === 4 ? { start: [0, 4.2], moves: [{ from: 3.7, to: 4.9, at: [0, 1.8], shuffle: true }], keys: [[0, 'stand'], [1.6, 'ready'], [4.8, 'netReady']] }
              : { keys: [[0, 'stand'], [1.6, 'ready']] })),
      away: awayTeam({ 1: { keys: [[0, 'ready'], [3.4, 'ready'], [4, 'carry']] } }, { keys: [[0, 'ready']] }),
      ball: ourServe(2.2, [0.6, BALL_R, -5.4], 1.4, 4.2, 1).map((e) => ('held' in e && e.held.team === 'home' ? { ...e, held: { team: 'home' as const, player: 0 } } : e)),
    } satisfies Step;
  })(),
];

// ---- rotation styles ----
const onSpot = (zone: number, r: (t: number) => number) => (t: number, i: number) => (zoneOf(i, r(t)) === zone ? 'setter' : null);
const setters = (...who: number[]) => (_t: number, i: number) => (who.includes(i) ? 'setter' : null);
const MID_SETS: Record<number, XZ> = { 3: [-3.2, 2.8], 5: [3.2, 2.8] };
const STYLES: Step[] = [
  play('s66', { spots: MID_SETS, passer: 1, setter: 4, setAt: [0.4, 1], hitter: 3, ...LEFT }, { tags: onSpot(3, () => 0), focus: () => 4 }),
  still('s66turn', 8.2, spinTo(2), { tags: onSpot(3, turned(2)), pads: true, focus: (t) => [4, 3, 2][turned(2)(t)], rotations: turned(2), arrows: window01(0.4, 6.6) }),
  play('s42', { spots: { 3: [-3.2, 2.8] }, passer: 1, setter: 5, hitter: 3, ...LEFT }, { tags: setters(2, 5), focus: () => 5 }),
  still('s42turn', 6, spinTo(1, 1.2), { tags: setters(2, 5), pads: true, focus: (t) => (t < 3.5 ? 5 : 2), rotations: turned(1, 1.2), arrows: window01(0.4, 4) }),
  play('s62', { spots: { 3: [-3.2, 2.8], 5: [3.9, 3.6] }, passer: 1, setter: 0, hitter: 5, ...RIGHT, from: [4.1, 3.7] }, { tags: setters(0, 3), focus: () => 0 }),
  play('s51back', { spots: { ...SIDES, 4: QUICK.from }, passer: 1, setter: 0, hitter: 4, ...QUICK }, { tags: jobs, focus: () => 0, glow: (t) => (t > 2.6 ? [3, 4, 5] : []) }),
  play('s51front', { r: 5, spots: { 2: [-0.5, 6.6], 5: [-3.6, 2.8], 4: [-1.9, 1.3], 1: [2.6, 6.8] }, passer: 1, passAt: [1.9, 6.7], setter: 0, setAt: [1.5, 1], hitter: 2, ...PIPE }, { tags: jobs, focus: () => 0, glow: (t) => (t > 2.6 ? [2] : []) }),
];

// ---- where to stand before the serve ----
const inOrder = (a: number, b: number, good?: (t: number) => boolean) => ({ a, b, good });
const ROWS = [inOrder(3, 4), inOrder(4, 5), inOrder(2, 1), inOrder(1, 0)]; const COLS = [inOrder(3, 2), inOrder(4, 1), inOrder(5, 0)];
const LOOSE: Record<number, XZ> = { 3: [-3.9, 4], 4: [0.2, 1.1], 5: [2.4, 4.2], 2: [-1.9, 6.9], 1: [0.9, 7.2], 0: [1.9, 5.4] };
const awayServes = (at: number, lands: P3) => ({
  away: SIX.map((i): Script => { if (i) return { start: awayBase(i), keys: [[0, 'ready']] }; const s = serve(at, AWAY_FLOAT, -1); return { start: AWAY_FLOAT, moves: s.moves, keys: [[0, 'carry'], ...s.keys] }; }),
  ball: [{ t: 0, held: { team: 'away', player: 0 } }, ...tossed(AWAY_FLOAT, at, -1), ...bounce(at + 1.4, lands)] as BallEvent[],
});
const ORDER: Step[] = [
  still('sides', 5.5, homeTeam(0, () => ({ keys: [[0, 'stand']] })), { pads: true, focus: () => null, links: ROWS }),
  still('frontBack', 5.5, homeTeam(0, () => ({ keys: [[0, 'stand']] })), { pads: true, focus: () => null, links: COLS }),
  still('loose', 6.5, into(LOOSE), { focus: () => null, links: [...ROWS, ...COLS] }),
  {
    ...still('overlap', 6.4, homeTeam(0, (i) => ({ keys: [[0, 'stand'], [2.8, 'ready']], moves: i === 1 ? [{ from: 0.6, to: 2.6, at: [3.4, 5.6], via: [[1.7, 5.3]] }] : i === 0 ? [{ from: 0.6, to: 2.2, at: [1.9, 7.4], shuffle: true }] : [] })),
      { focus: () => null, glow: () => [0, 1], links: [inOrder(2, 1), inOrder(1, 0, (t) => t < 1.7)], hud: [[0, ''], [3.4, 'fault']], cam: shot(0.8, 4.6, 0.75) }),
    ...awayServes(3.4, [-1.2, BALL_R, 6]),
  },
  play('goAnywhere', {
    served: true, spots: LOOSE, passer: 2, passAt: [-1.9, 6.9], setter: 0, hitter: 3, ...LEFT,
    moves: { 5: () => ({ moves: [{ from: 2, to: 3.6, at: [3.9, 3.4], shuffle: true }] }), 4: () => ({ moves: [{ from: 2, to: 3.4, at: [-0.9, 2.6], shuffle: true }] }) },
  }, { focus: () => 0, tags: setters(0), hud: [[0, ''], [1.9, 'free']] }),
  (() => {
    const s = serve(3.8, SERVE_SPOT, 1); const to: Record<number, XZ> = { 3: [0.1, 1.1], 4: [-3, 1.2], 5: [3, 1.2], 2: [0.2, 7.4], 1: [-3, 6.4] };
    return {
      id: 'servingFree', duration: 7, cut: true, rotations: stay(0), arrows: none, focus: () => null, glow: (t) => (t > 0.6 ? [1, 2, 3, 4] : []), hud: [[0, ''], [1, 'free']],
      home: homeTeam(0, (i) => (i === 0 ? { start: SERVE_SPOT, moves: [...s.moves, { from: 4.8, to: 6.4, at: homeBase(0, 0) }], keys: [[0, 'carry'], ...s.keys, [6.2, 'ready']] }
        : { keys: [[0, 'stand'], [2.9, 'stand'], [3.5, i > 2 ? 'netReady' : 'ready']], moves: [{ from: 0.4, to: 3, at: to[i], ...(i === 3 ? { via: [[-1.6, 3.4]] as XZ[] } : i === 1 ? { via: [[-1.6, 5.2]] as XZ[] } : i === 2 ? { via: [[-1.4, 7.9]] as XZ[] } : {}) }] })),
      away: awayTeam({ 1: { keys: [[0, 'ready'], [5, 'ready'], [5.6, 'carry']] } }, { keys: [[0, 'ready']] }),
      ball: [{ t: 0, held: { team: 'home', player: 0 } }, ...tossed(SERVE_SPOT, 3.8), { t: 5.2, fly: [0.6, BALL_R, -5.4] }, { t: 5.8, held: { team: 'away', player: 1 } }],
    } satisfies Step;
  })(),
];

// ---- receiving serve ----
const W: Record<number, XZ> = { 3: [-3.1, 4.6], 1: [0, 5], 5: [3.1, 4.6], 2: [-1.6, 7.2], 0: [1.6, 7.2], 4: [1.1, 1] };
const THREE: Record<number, XZ> = { 4: [-3.9, 1.7], 5: [-2.9, 5.9], 0: [1.5, 1], 3: [-1.7, 8.4], 2: [0, 6.3], 1: [2.9, 6.2] };
const RECEIVE: Step[] = [
  still('wShape', 6, into(W), { focus: () => null, glow: (t) => (t > 1 ? [0, 1, 2, 3, 5] : []), tags: (_t, i) => (i === 4 ? 'setter' : null) }),
  play('wPass', { served: true, spots: W, passer: 2, passAt: [-1.4, 7.1], setter: 4, setAt: [1.1, 1], hitter: 3, ...LEFT }, { focus: () => 2, tags: setters(4) }),
  play('mine', { served: true, spots: W, passer: 0, passAt: [0.3, 7.2], setter: 4, setAt: [1.1, 1], hitter: 5, ...RIGHT, moves: { 2: () => ({ moves: [{ from: 2.5, to: 3.4, at: [-2.4, 7.6], shuffle: true }] }) } }, { focus: () => 0, tags: (t, i) => (i === 4 ? 'setter' : i === 0 && t > 2.3 && t < 4 ? 'mine' : null) }),
  play('three', { r: 5, served: true, spots: THREE, passer: 2, passAt: [0, 6.3], setter: 0, setAt: [1.5, 1], hitter: 4, from: [-4, 3.9], hit: SPIKE_AT, tempo: 1.3, lands: [1.5, BALL_R, -5.6] }, { focus: () => 2, glow: () => [1, 5], tags: setters(0) }),
  play('hidden', { served: true, spots: { 0: [2.2, 3.4], 5: [3.7, 2.4], 4: [-1.1, 1.6], 3: [-3.2, 4.4], 2: [-1.7, 6.7], 1: [0.9, 6.7] }, passer: 1, passAt: [0.8, 6.7], setter: 0, hitter: 5, ...RIGHT }, { focus: () => 0, tags: setters(0) }),
];

// ---- defence ----
const BASE: Record<number, XZ> = { 3: [-2.7, 1], 4: [0, 1], 5: [2.7, 1], 2: [-3, 6], 1: [0, 7.7], 0: [3, 6] };
const DIG_AT: XZ = [-3.1, 6.1];
const guard = (i: number): Key[] => [[0, i > 2 ? 'netReady' : 'ready']];
const DEFENCE: Step[] = [
  still('ready', 5, homeTeam(0, (i) => ({ start: BASE[i], keys: i > 2 ? [[0, 'stand'], [1, 'stand'], [1.6, 'netReady']] : [[0, 'stand'], [1, 'stand'], [1.7, 'dig']], jumps: [[2.8, 0.05], [3.9, 0.05]] })), { focus: () => 1, glow: () => [0, 2], cam: shot(0, 5, 0.72) }),
  still('base', 5.5, into(BASE, 0.8, 2.3, {}, 0, [[0, 'stand'], [2, 'stand'], [2.7, 'ready']]), { focus: () => null, pads: true }),
  {
    id: 'perimeter', duration: 6.4, cut: true, rotations: stay(0), arrows: none, focus: (t) => (t > 2.6 ? 2 : null), glow: (t) => (t > 1 && t < 2.7 ? [4, 5] : []), cam: shot(0, 3.4, 0.9),
    warp: (t) => (t < 1.8 ? t : t < 5 ? 1.8 + (t - 1.8) * 0.55 : 3.56 + (t - 5)), hud: [[0, ''], [2.6, 'block'], [4.4, 'dig']],
    home: homeTeam(0, (i) => {
      const start = BASE[i]; const low: Key[] = [[0, 'ready'], [2.1, 'ready'], [2.5, 'dig'], [3.6, 'dig'], [4.3, 'ready']];
      if (i === 5) return { start, ...withKeys([[0, 'netReady']], blockAt(2.8)), moves: [{ from: 1.3, to: 2.15, at: [3.75, 0.6], shuffle: true }] };
      if (i === 4) return { start, ...withKeys([[0, 'netReady']], blockAt(2.8)), moves: [{ from: 0.75, to: 2.15, at: [2.95, 0.6], shuffle: true }] };
      if (i === 3) return { start, keys: [...guard(3), ...low.slice(1)], moves: [{ from: 1.3, to: 2.35, at: [-2.5, 3.4], shuffle: true }] };
      if (i === 2) return { start, keys: [[0, 'ready'], [2, 'ready'], ...passAt(3.25).slice(1)], moves: [{ from: 1.4, to: 2.3, at: DIG_AT, shuffle: true }], jumps: [] };
      return { start, keys: low, moves: [{ from: 1.3, to: 2.4, at: i === 1 ? [0.4, 8.2] : [3.8, 6.4], shuffle: true }] };
    }),
    away: awayTeam({ 5: { face: SETTER, start: AWAY_SET, keys: [[0, 'carry'], ...throwAt(1.2)] }, 3: { start: [3.8, -4.3], ...spike(2.75, [3.8, -4.3], [3, -1.5], -1) } }, { keys: [[0, 'ready']] }),
    ball: [
      { t: 0, held: { team: 'away', player: 5 } }, ...thrown(AWAY_SET, 1.2, -1, SETTER), { t: 2.75, fly: hand([3, -1.5], 'spike', -1) },
      { t: 3.25, fly: hand(DIG_AT, 'pass') }, { t: 4.6, fly: [0.8, BALL_R, 2.6] }, { t: 5.2, roll: [1.2, BALL_R, 2] },
    ],
  },
  play('cover', {
    spots: SIDES, passer: 1, setter: 0, hitter: 5, ...LEFT, blockers: { 5: [-3.05, -0.6], 4: [-2.2, -0.6] },
    moves: {
      4: (h) => ({ moves: [{ from: h - 1.2, to: h - 0.2, at: [-1.5, 2.3], shuffle: true }], keys: [[0, 'ready'], [h - 0.5, 'ready'], [h - 0.1, 'dig'], [h + 1, 'dig'], [h + 1.6, 'ready']] }),
      2: (h) => ({ moves: [{ from: h - 1.1, to: h + 0.05, at: [-3.3, 4.2], shuffle: true }], keys: [[0, 'ready'], ...passAt(h + 0.62)], jumps: [] }),
    },
    after: (h) => [{ t: h + 0.09, fly: [-2.98, 2.86, 0.1] }, { t: h + 0.62, fly: hand([-3.3, 4.2], 'pass') }, { t: h + 1.9, fly: [-0.6, BALL_R, 2.9] }, { t: h + 2.3, roll: [-0.4, BALL_R, 2.6] }],
  }, { focus: () => 2, glow: () => [4], cam: shot(-1.2, 2.8, 0.72), hud: [[0, ''], [5, 'covered']] }),
];

// ---- skills up close ----
const DRILL = play('drill', { passer: 1, setter: 5, hitter: 3, spots: { 3: [-3.2, 2.8] }, ...LEFT });
const jump = jumpServe(2.4, [3, 12.4], [3, 9.1], 1);
const close = (x: number, z: number, n = 0.42) => shot(x, z, n);
const oneServer = (s: Partial<Script>, start: XZ) => homeTeam(0, (i) => (i === 0 ? { ...s, start } : { keys: [[0, 'ready']] }));
const SKILLS: Step[] = [
  part({
    ...still('x', 6, oneServer({ ...serve(2, SERVE_SPOT, 1) }, SERVE_SPOT)), away: awayTeam({}, { keys: [[0, 'ready']] }),
    ball: [{ t: 0, held: { team: 'home', player: 0 } }, ...tossed(SERVE_SPOT, 2), ...bounce(3.4, [-1, BALL_R, -5.6])],
  }, 'floatServe', 0.2, 3, 7, { focus: () => 0, cam: close(2.6, 9.2) }),
  part({
    ...still('x', 6, oneServer({ ...jump, keys: jump.keys }, [3, 12.4])), away: awayTeam({}, { keys: [[0, 'ready']] }),
    ball: [{ t: 0, held: { team: 'home', player: 0 } }, { t: 0.1, roll: hand([3, 12.4], 'hold') }, { t: 0.45, roll: hand([3, 12.4], 'jumpDip') }, { t: 0.78, fly: hand([3, 12.4], 'jumpToss') }, { t: 2.4, fly: hand([3, 9.1], 'spike') }, ...bounce(3.35, [-1, BALL_R, -7.5])],
  }, 'jumpServe', 0, 3.3, 7.5, { focus: () => 0, cam: close(3, 10.4, 0.5) }),
  part(DRILL, 'passUp', 1.2, 2.9, 6, { focus: () => 1, cam: close(0, 6.6) }),
  part(DRILL, 'setUp', 2.5, 4.2, 6, { focus: () => 5, cam: close(1.2, 1.4) }),
  part(DRILL, 'approach', 2.9, 5.6, 9, { focus: () => 3, cam: close(-3, 2.2, 0.48) }),
  part(RALLY_STEPS[5], 'blockUp', 1.2, 3.7, 7, { focus: () => 5, cam: close(2.6, 0.8, 0.45), hud: [] }),
];

// ---- ways to attack ----
const ATTACKS: Step[] = [
  play('high', { spots: SIDES, passer: 1, setter: 0, hitter: 5, ...LEFT }, { focus: () => 5, cam: shot(-1, 2.6, 0.75) }),
  play('quick', { spots: { ...SIDES, 4: QUICK.from }, passer: 1, setter: 0, hitter: 4, ...QUICK }, { focus: () => 4, cam: shot(0.2, 2.4, 0.62) }),
  play('backSet', { spots: SIDES, passer: 1, setter: 0, hitter: 3, ...RIGHT }, { focus: () => 3, cam: shot(1.8, 2.4, 0.68) }),
  play('backRow', { spots: { ...SIDES, 1: [-0.5, 6.6], 2: [-3, 6.4], 4: [-2.1, 1.5], 5: [-3.7, 3.4] }, passer: 2, passAt: [-2.8, 6.4], setter: 0, hitter: 1, ...PIPE }, { focus: () => 1, cam: shot(-0.2, 3.6, 0.7) }),
  play('tip', { spots: SIDES, passer: 1, setter: 0, hitter: 5, ...LEFT, lands: [-2, BALL_R, -2.9], flight: 0.98, blockers: { 5: [-3.4, -0.6], 4: [-2.5, -0.6] } }, { focus: () => 5, cam: shot(-1.4, 1, 0.68) }),
  play('wipe', {
    spots: SIDES, passer: 1, setter: 0, hitter: 5, ...LEFT, blockers: { 5: [-3.15, -0.6] },
    after: (h) => [{ t: h + 0.09, fly: [-3.25, 2.88, 0.08] }, { t: h + 0.95, fly: [-6.6, BALL_R, 1.6] }, { t: h + 1.6, fly: [-8, BALL_R, 2.2] }, { t: h + 2.3, roll: [-8.6, BALL_R, 2.4] }],
  }, { focus: () => 5, cam: shot(-2.4, 1, 0.75), hud: [[0, ''], [5.9, 'point']] }),
];

// ---- points and sets ----
const ace = (id: string, extra: Extra): Step => ({ ...ROTATION[4], id, cut: true, focus: () => null, cam: (t) => (t < 2.6 ? WIDE : { x: 0, z: 0.5, near: 1 }), ...extra });
const POINTS: Step[] = [
  ace('everyRally', { hud: [[0, '0 – 0'], [3.8, '1 – 0']] }),
  { ...ROTATION[1], id: 'winServe', cut: true, focus: () => null, cam: shot(0, 1, 1), hud: [[0, '1 – 1'], [6.5, '2 – 1']] },
  ace('to25', { hud: [[0, '24 – 20'], [3.8, '25 – 20']] }),
  ace('twoAhead', { hud: [[0, '25 – 24'], [3.8, '26 – 24']] }),
  ace('sets', { hud: [[0, '14 – 13'], [3.8, '15 – 13']] }),
];

export const LESSONS: Lesson[] = [
  { id: 'rotation', zones: true, steps: ROTATION },
  { id: 'rally', zones: false, steps: RALLY_STEPS },
  { id: 'points', zones: false, steps: POINTS },
  { id: 'positions', zones: false, steps: POSITIONS },
  { id: 'styles', zones: false, steps: STYLES },
  { id: 'order', zones: false, steps: ORDER },
  { id: 'receive', zones: false, steps: RECEIVE },
  { id: 'defence', zones: false, steps: DEFENCE },
  { id: 'skills', zones: false, steps: SKILLS },
  { id: 'attacks', zones: false, steps: ATTACKS },
  { id: 'mistakes', zones: false, steps: MISTAKES },
];
export const GROUPS = [
  { id: 'start', lessons: ['rotation', 'rally', 'points'] },
  { id: 'team', lessons: ['positions', 'styles', 'order', 'receive', 'defence'] },
  { id: 'better', lessons: ['skills', 'attacks', 'mistakes'] },
] as const;
