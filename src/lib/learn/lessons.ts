// Every lesson on the Learn tab. The first ones are staged in choreo.ts; the
// rest are here, mostly one attack staged different ways by `play`.
// Rules follow the FIVB Official Volleyball Rules 2025-2028.
import {
  AWAY_RUN, AWAY_SET, AWAY_SPIKE, BALL_R, BLOCK_AT, JUMP_SET, MISTAKES, PASS_AT, RALLY_STEPS, ROTATION, RUN_FROM, SERVE_SPOT, SETTER, SET_AT, SPIKE_AT, WIDE,
  awayBase, awayTeam, hand, homeBase, homeTeam, lifted, none, ourServe, setBall, shot, stay, thrown, tossed, touches, window01, zoneOf,
  type BallEvent, type Lesson, type P3, type Shot, type Step,
} from './choreo.ts';
import { FLOAT_TOSS, SET_HOLD, blockAt, floatServe, jumpServe, passAt, place, serve, setAt, spike, splitStep, throwAt, underServe, type Key, type Move, type Script, type XZ } from './motion.ts';

type Extra = Partial<Omit<Step, 'home' | 'away' | 'ball' | 'id'>>;
interface Play {
  r?: number;                                   // how often we have rotated
  spots?: Record<number, XZ>;                   // where each player starts, if not on their spot
  served?: boolean;                             // from a serve; otherwise an easy ball over the net
  passer: number; passAt?: XZ;
  setter: number; setAt?: XZ; lift?: number;    // seconds from the pass to the set
  bump?: boolean;                               // sets with the forearms
  hitter: number; from: XZ; hit: XZ; drift?: number;
  tempo: number;                                // seconds from the set to the hit
  lands: P3; flight?: number;
  blockers?: Record<number, XZ>;                // of the other team
  after?: (hit: number) => BallEvent[];         // instead of the ball landing at `lands`
  moves?: Record<number, (hit: number) => Partial<Script>>;
}
const AWAY_FLOAT: XZ = [-3, -10];
const NET_TOP = 2.47; // a ball brushing the tape

function play(id: string, p: Play, extra: Extra = {}): Step {
  const r = p.r ?? 0; const start = p.served ? 1.9 : 0.7; const pass = p.served ? 3.3 : 2.2; const set = pass + (p.lift ?? 1.3); const hit = set + SET_HOLD + p.tempo;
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
      if (i === p.passer && i === p.hitter) return { ...base, moves: [...go(i, passAtXZ, start + 0.05, pass - 0.55), { from: pass + 0.3, to: runs - 0.02, at: p.from, shuffle: true }, ...run.moves], keys: [[0, 'ready'], ...passAt(pass).slice(0, 4), ...run.keys], jumps: [splitStep(start), ...run.jumps] };
      if (i === p.passer) return { ...base, moves: go(i, passAtXZ, start + 0.05, pass - 0.55), keys: [[0, 'ready'], ...passAt(pass)], jumps: [splitStep(start)] };
      if (i === p.setter) return { ...base, face: SETTER, moves: go(i, setAtXZ, start - (p.served ? 0 : 0.6), set - 0.7, { stagger: 0.2 }), keys: [[0, 'ready'], ...(p.bump ? passAt(set) : setAt(set))] };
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
      { t: pass, fly: hand(passAtXZ, 'pass') }, ...(p.bump ? [{ t: set, fly: hand(setAtXZ, 'pass', 1, SETTER) }] : setBall(setAtXZ, set, 1, 0, SETTER)),
      { t: hit, fly: hand(p.hit, 'spike') },
      ...(p.after?.(hit) ?? bounce(hit + (p.flight ?? 0.55), p.lands)),
    ],
  };
}
const SIX = [0, 1, 2, 3, 4, 5];
const says = (who: number, word: string, from: number, to: number) => (t: number, i: number) => (i === who && t >= from && t < to ? word : null);
const slide = (at: XZ, from: number, to: number): Move => ({ from, to, at, shuffle: true });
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
const SIDES: Record<number, XZ> = { 5: [-3.1, 2.6], 3: [3.7, 3.4], 4: [-0.4, 2.2], 2: [-3, 6.8], 1: [0, 6.8], 0: [3, 6.6] };
const near = (a: Shot, b: Shot, at: number) => (t: number) => (t < at ? a : b);
const POSITIONS: Step[] = [
  still('jobs', 8, homeTeam(0, (i) => { const at = { setter: 0.8, outside: 2.4, middle: 4, opposite: 5.6 }[JOBS[i]]!; return { keys: [[0, 'stand'], [at, 'stand'], [at + 0.25, 'wave'], [at + 1.1, 'wave'], [at + 1.5, 'stand']] }; }),
    { focus: () => null, glow: (t) => SIX.filter((i) => ({ setter: 0.8, outside: 2.4, middle: 4, opposite: 5.6 }[JOBS[i]]! <= t && t < { setter: 2.4, outside: 4, middle: 5.6, opposite: 7.2 }[JOBS[i]]!)) }),
  play('setter', { spots: SIDES, passer: 1, setter: 0, hitter: 5, ...LEFT }, { focus: () => 0, cam: shot(0.8, 3.4, 0.75) }),
  play('outside', { spots: SIDES, passer: 2, passAt: [-2.4, 6.6], setter: 0, hitter: 5, ...LEFT }, { focus: () => 5, glow: () => [2], cam: shot(-1.4, 3, 0.75) }),
  play('middle', { spots: { ...SIDES, 4: QUICK.from }, passer: 1, setter: 0, hitter: 4, ...QUICK }, { focus: () => 4, glow: () => [1], cam: shot(0, 2.4, 0.68) }),
  play('opposite', { spots: SIDES, passer: 1, setter: 0, hitter: 3, ...RIGHT }, { focus: () => 3, cam: shot(1.6, 2.6, 0.72) }),
  still('pairs', 11, spinTo(3), { pads: true, focus: () => null, rotations: turned(3), arrows: window01(0.4, 9.4), links: [{ a: 0, b: 3 }, { a: 1, b: 4 }, { a: 2, b: 5 }] }),
  (() => {
    const s = serve(2.2, SERVE_SPOT, 1);
    return {
      id: 'switch', duration: 7, cut: true, rotations: stay(0), arrows: none, focus: () => null, glow: () => [3, 5], cam: near(WIDE, { x: 0, z: 3, near: 0.92 }, 2.3),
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
  play('s66', { spots: MID_SETS, passer: 1, setter: 4, setAt: [0.4, 1], hitter: 3, ...LEFT }, { names: onSpot(3, () => 0), focus: () => 4 }),
  still('s66turn', 8.2, spinTo(2), { names: onSpot(3, turned(2)), pads: true, focus: (t) => [4, 3, 2][turned(2)(t)], rotations: turned(2), arrows: window01(0.4, 6.6) }),
  play('s42', { spots: { 3: [-3.2, 2.8] }, passer: 1, setter: 5, hitter: 3, ...LEFT }, { names: setters(2, 5), focus: () => 5 }),
  still('s42turn', 6, spinTo(1, 1.2), { names: setters(2, 5), pads: true, focus: (t) => (t < 3.5 ? 5 : 2), rotations: turned(1, 1.2), arrows: window01(0.4, 4) }),
  play('s62', { spots: { 3: [-3.2, 2.8], 5: [3.9, 3.6] }, passer: 1, setter: 0, hitter: 5, ...RIGHT, from: [4.1, 3.7] }, { names: setters(0, 3), focus: () => 0 }),
  play('s51back', { spots: { ...SIDES, 4: QUICK.from }, passer: 1, setter: 0, hitter: 4, ...QUICK }, { focus: () => 0, glow: (t) => (t > 2.6 ? [3, 4, 5] : []) }),
  play('s51front', { r: 5, spots: { 2: [-0.5, 6.6], 5: [-3.6, 2.8], 4: [-1.9, 1.3], 1: [2.6, 6.8] }, passer: 1, passAt: [1.9, 6.7], setter: 0, setAt: [1.5, 1], hitter: 2, ...PIPE }, { focus: () => 0, glow: (t) => (t > 2.6 ? [2] : []) }),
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
  }, { focus: () => 0, hud: [[0, ''], [1.9, 'free']] }),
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
  still('wShape', 6, into(W), { focus: () => null, glow: (t) => (t > 1 ? [0, 1, 2, 3, 5] : []) }),
  play('wPass', { served: true, spots: W, passer: 2, passAt: [-1.4, 7.1], setter: 4, setAt: [1.1, 1], hitter: 3, ...LEFT }, { focus: () => 2 }),
  play('mine', { served: true, spots: W, passer: 0, passAt: [0.3, 7.2], setter: 4, setAt: [1.1, 1], hitter: 5, ...RIGHT, moves: { 2: () => ({ moves: [{ from: 2.5, to: 3.4, at: [-2.4, 7.6], shuffle: true }] }) } }, { focus: () => 0, tags: says(0, 'mine', 2.3, 4) }),
  play('three', { r: 5, served: true, spots: THREE, passer: 2, passAt: [0, 6.3], setter: 0, setAt: [1.5, 1], hitter: 5, from: [-4, 3.9], hit: SPIKE_AT, tempo: 1.3, lands: [1.5, BALL_R, -5.6], moves: { 4: () => ({ moves: [slide([-0.9, 2.5], 2.2, 3.6)] }) } }, { focus: () => 2, glow: () => [1, 5] }),
  play('hidden', { served: true, spots: { 0: [2.2, 3.4], 5: [3.7, 2.4], 4: [-1.1, 1.6], 3: [-3.2, 4.4], 2: [-1.7, 6.7], 1: [0.9, 6.7] }, passer: 1, passAt: [0.8, 6.7], setter: 0, hitter: 5, ...RIGHT }, { focus: () => 0 }),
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
const float = floatServe(2.2, [3, 11.2], [3, 9.35], 1);
const jump = jumpServe(2.4, [3, 12.4], [3, 9.1], 1);
const close = (x: number, z: number, n = 0.42) => shot(x, z, n);
const oneServer = (s: Partial<Script>, start: XZ) => homeTeam(0, (i) => (i === 0 ? { ...s, start } : { keys: [[0, 'ready']] }));
const SKILLS: Step[] = [
  part({
    ...still('x', 6, oneServer({ ...serve(2, SERVE_SPOT, 1) }, SERVE_SPOT)), away: awayTeam({}, { keys: [[0, 'ready']] }),
    ball: [{ t: 0, held: { team: 'home', player: 0 } }, ...tossed(SERVE_SPOT, 2), ...bounce(3.4, [-1, BALL_R, -5.6])],
  }, 'floatServe', 0.2, 3, 7, { focus: () => 0, cam: close(2.6, 9.2) }),
  part({
    ...still('x', 6, oneServer({ ...float, moves: [...float.moves, { from: 2.75, to: 4.5, at: BASE[0] }], keys: [...float.keys.slice(0, -1), [2.9, 'stand'], [4.7, 'ready']] }, [3, 11.2])), away: awayTeam({}, { keys: [[0, 'ready']] }),
    ball: [{ t: 0, held: { team: 'home', player: 0 } }, { t: 0.6, roll: hand([3, 11.2], 'hold') }, { t: 1.2, roll: hand([3, 10.5], 'floatDip') }, { t: 2.2 - FLOAT_TOSS, fly: hand([3, 9.97], 'floatToss') }, { t: 2.2, fly: hand([3, 9.35], 'floatHit') }, ...bounce(3.45, [-1, BALL_R, -6.2])],
  }, 'jumpFloat', 0.4, 3.9, 8, { focus: () => 0, cam: near({ x: 2.8, z: 9.6, near: 0.46 }, { x: 1.6, z: 6.4, near: 0.8 }, 5) }),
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
  play('backRow', { spots: { ...SIDES, 2: [-0.5, 6.6], 1: [-3, 6.4], 4: [-2.1, 1.5], 5: [-3.7, 3.4] }, passer: 1, passAt: [-2.8, 6.4], setter: 0, hitter: 2, ...PIPE }, { focus: () => 2, cam: shot(-0.2, 3.6, 0.7) }),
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

// ---- your first game ----
const watch: Key[] = [[0, 'ready']];
const easy = (): Script[] => awayTeam({ 4: { keys: [[0, 'carry'], ...throwAt(0.7), [1.8, 'ready']] } }, { keys: watch });
const easyBall: BallEvent[] = [{ t: 0, held: { team: 'away', player: 4 } }, ...thrown([0, -2], 0.7, -1)];
const FIRST: Step[] = [
  part({
    ...still('x', 6, oneServer(underServe(2.2, SERVE_SPOT, 1), SERVE_SPOT)), away: awayTeam({}, { keys: watch }),
    ball: [{ t: 0, held: { team: 'home', player: 0 } }, ...lifted(SERVE_SPOT, 2.2), ...bounce(3.95, [-0.9, BALL_R, -5.6])],
  }, 'underServe', 0.3, 4.4, 8, { focus: () => 0, cam: near({ x: 2.6, z: 9.2, near: 0.42 }, WIDE, 4.6) }),
  play('highPass', { passer: 1, setter: 5, hitter: 3, spots: { 3: [-3.2, 2.8] }, lift: 1.75, ...LEFT }, { focus: () => 1, cam: shot(0, 4, 0.8) }),
  {
    ...still('easyOver', 6.6, homeTeam(0, (i) => (i === 1 ? { moves: [{ from: 0.8, to: 1.6, at: PASS_AT, shuffle: true }], keys: [[0, 'ready'], ...passAt(2.2)] }
      : i === 2 ? { moves: [{ from: 2.3, to: 3.1, at: [-3.7, 6], shuffle: true }], keys: [[0, 'ready'], ...passAt(3.7)] } : { keys: watch })), { focus: (t) => (t < 2.3 ? 1 : 2), cam: near({ x: -1, z: 4.4, near: 0.85 }, WIDE, 3.9) }),
    away: easy().map((s, i) => (i === 1 ? { ...s, moves: [{ from: 4, to: 4.8, at: [0.7, -7.2], shuffle: true }], keys: [[0, 'ready'], ...passAt(5.5)] } : s)),
    ball: [...easyBall, { t: 2.2, fly: hand(PASS_AT, 'pass') }, { t: 3.7, fly: hand([-3.7, 6], 'pass') }, { t: 5.5, fly: hand([0.7, -7.2], 'pass', -1) }, { t: 7.1, fly: [-0.8, BALL_R, -1.8] }],
  },
  {
    ...still('rollBack', 7.4, homeTeam(0, (i) => (i === 4 ? { start: [-0.6, 3.2], moves: [{ from: 0.3, to: 1.4, at: [-1.4, 2.1], shuffle: true }], keys: [[0, 'carry'], [1.5, 'carry'], [2.1, 'pickup'], [2.35, 'pickup'], [3, 'stand']] } : { keys: [[0, 'stand']] })), { focus: () => 4, cam: near({ x: -1, z: 1.6, near: 0.7 }, { x: -1.4, z: -2.4, near: 0.9 }, 2.6) }),
    away: awayTeam({ 0: { moves: [{ from: 2.6, to: 3.6, at: [-2.9, -6.5], shuffle: true }], keys: [[0, 'stand'], [4.4, 'stand'], [5, 'pickup'], [5.2, 'pickup'], [5.8, 'carry']] } }, { keys: [[0, 'stand']] }),
    ball: [{ t: 0, held: { team: 'home', player: 4 } }, { t: 1.6, roll: hand([-1.4, 2.1], 'hold') }, { t: 2.15, roll: [-1.42, BALL_R + 0.1, 1.45] }, { t: 2.35, roll: [-1.45, BALL_R, 1.2] }, { t: 5, roll: [-2.85, BALL_R + 0.1, -5.85] }, { t: 5.8, held: { team: 'away', player: 0 } }],
  },
  {
    ...still('stopBall', 7.6, homeTeam(0, (i) => (i === 0 ? { keys: [[0, 'ready'], [1.1, 'ready'], [1.5, 'cheer'], [2.7, 'cheer'], [3.2, 'stand']] }
      : i === 1 ? { moves: [{ from: 3, to: 4.4, at: [0.2, 5.4], shuffle: true }], keys: [[0, 'ready'], [1.6, 'ready'], [2.1, 'stand'], [4.6, 'stand'], [5.2, 'pickup'], [5.4, 'pickup'], [6, 'carry']] }
        : { keys: [[0, 'ready'], [1.6, 'ready'], [2.1, 'stand']] })), { focus: (t) => (t < 3 ? 0 : 1), tags: (t, i) => (i === 0 && t > 1.2 && t < 3.4 ? 'stop' : null), hud: [[0, ''], [2, 'replay']], cam: shot(1.6, 4.4, 0.88) }),
    away: awayTeam({}, { keys: [[0, 'ready'], [1.8, 'ready'], [2.4, 'stand']] }),
    ball: [{ t: 0, roll: [9.4, BALL_R, 3.6] }, { t: 1.4, roll: [5.2, BALL_R, 4] }, { t: 3, roll: [1.9, BALL_R, 4.4] }, { t: 5.2, roll: [0.2, BALL_R + 0.1, 4.75] }, { t: 6, held: { team: 'home', player: 1 } }],
  },
];

// ---- they attack, we answer. The other team hits at 2.75 s. ----
const theyHit = (id: string, duration: number, home: (i: number) => Partial<Script>, after: BallEvent[], extra: Extra = {}): Step => ({
  id, duration, cut: true, rotations: stay(0), arrows: none, home: homeTeam(0, home), ...extra,
  away: awayTeam({ 5: { face: SETTER, start: AWAY_SET, keys: [[0, 'carry'], ...throwAt(1.2), [2.6, 'ready']] }, 3: { start: AWAY_RUN, ...spike(2.75, AWAY_RUN, AWAY_SPIKE, -1) } }, { keys: watch }),
  ball: [{ t: 0, held: { team: 'away', player: 5 } }, ...thrown(AWAY_SET, 1.2, -1, SETTER), { t: 2.75, fly: hand(AWAY_SPIKE, 'spike', -1) }, ...after],
});
const slowly = (from: number, till: number, by: number) => (t: number) => (t < from ? t : t < till ? from + (t - from) * by : from + (till - from) * by + (t - till));
const lowFor = (t: number): Key[] => [[0, 'ready'], [t - 0.65, 'ready'], [t - 0.25, 'dig'], [t + 0.8, 'dig'], [t + 1.5, 'ready']];
const WALL = withKeys([[0, 'netReady']], blockAt(2.93));
const attackLeft = (hit: number) => spike(hit, RUN_FROM, SPIKE_AT, 1);
// Dug by the back left, set by the front right after blocking, hit from the left.
const COUNTER = theyHit('digAttack', 9.2, (i) => {
  const start = BASE[i]; const run = attackLeft(6.6);
  if (i === 5) return { start, face: SETTER, faceFrom: 3.6, jumps: WALL.jumps, moves: [slide(BLOCK_AT[5], 1.25, 2.25), { ...slide(SET_AT, 3.55, 4.6), stagger: 0.2 }], keys: [...WALL.keys.slice(0, -1), [3.9, 'ready'], ...setAt(5.2).slice(1)] };
  if (i === 4) return { start, ...WALL, keys: [...WALL.keys, [4.8, 'ready']], moves: [slide(BLOCK_AT[4], 0.95, 2.25), { from: 3.45, to: 5.2, at: [0.1, 3.2] }] };
  if (i === 3) return { start, moves: [slide([-2.5, 3], 1, 2.4), slide(RUN_FROM, 3.4, 4.5), ...run.moves], keys: [[0, 'netReady'], [2.1, 'ready'], [2.5, 'dig'], [3.2, 'dig'], [3.9, 'ready'], ...run.keys], jumps: run.jumps };
  if (i === 2) return { start, moves: [slide(DIG_AT, 1.4, 2.3)], keys: [[0, 'ready'], ...passAt(3.25)] };
  return { start, keys: lowFor(2.75), moves: [slide(i === 1 ? [0.4, 8.2] : [3.8, 6.4], 1.3, 2.4)] };
}, [{ t: 3.25, fly: hand(DIG_AT, 'pass') }, ...setBall(SET_AT, 5.2, 1, 0, SETTER), { t: 6.6, fly: hand(SPIKE_AT, 'spike') }, ...bounce(7.15, LEFT.lands)], { focus: (t) => (t < 3.5 ? 2 : t < 5.4 ? 5 : 3), hud: [[0, ''], [3.25, 'touch1'], [5.2, 'touch2'], [6.6, 'touch3'], [7.15, 'point']], cam: shot(-0.4, 3, 0.9) });
const TURN: Step[] = [
  play('offNet', { spots: { ...BASE, 3: [-2.8, 1.2], 5: [2.4, 1] }, passer: 1, setter: 5, hitter: 3, ...LEFT, moves: { 4: () => ({ keys: [[0, 'netReady'], [1.2, 'ready']], jumps: [], moves: [slide([-0.6, 3.3], 0.4, 2)] }) } }, { focus: () => null, glow: () => [3, 4], cam: shot(-0.8, 3, 0.8) }),
  part(COUNTER, 'digHigh', 2, 5.3, 6.6, { focus: () => 2, hud: [[0, ''], [2.6, 'dig']], cam: shot(-1, 3.8, 0.72) }),
  COUNTER,
  (() => {
    const s = play('backToBase', {
      passer: 1, setter: 5, hitter: 3, spots: { 3: [-3.2, 2.8] }, ...LEFT,
      moves: { 4: (h) => ({ moves: [slide([-1.5, 2.6], h - 1.2, h - 0.2)] }), 2: (h) => ({ moves: [slide([-3.2, 4.5], h - 1.3, h - 0.1)] }) },
      after: (h) => [{ t: h + 0.6, fly: hand([1.5, -6.2], 'pass', -1) }, { t: h + 2.5, fly: [0.4, BALL_R, -2.4] }],
    });
    const hit = 4.88;
    return { ...s, duration: hit + 2.2, focus: () => null, glow: (t) => (t > hit + 0.6 ? SIX : []), cam: shot(0, 3.4, 1),
      home: s.home.map((p, i) => ({ ...p, moves: [...(p.moves ?? []), slide(BASE[i], hit + 0.65, hit + 1.9)] })),
      away: s.away.map((p, i) => (i === 2 ? { start: [1.9, -6.5], moves: [slide([1.5, -6.2], hit - 0.5, hit + 0.2)], keys: [[0, 'ready'], ...passAt(hit + 0.6)] } : p)) };
  })(),
];

// ---- talking on court ----
const TIP_AT: XZ = [1.9, 4.4]; const RING = SIX.map((i): XZ => [1.05 * Math.cos((i * Math.PI) / 3 + 0.5), 4.6 + 1.05 * Math.sin((i * Math.PI) / 3 + 0.5)]);
const TALK: Step[] = [
  play('callFree', { passer: 1, setter: 5, hitter: 3, spots: { 3: [-3.2, 2.8] }, ...LEFT }, { focus: () => 1, tags: says(1, 'free', 0.6, 2.1), cam: shot(0, 3.4, 0.85) }),
  {
    ...still('callOut', 6, homeTeam(0, (i) => ({ keys: i === 1 ? [[0, 'ready'], [2.5, 'ready'], [2.85, 'cheer'], [3.9, 'cheer'], [4.4, 'stand']] : [[0, 'ready'], [3.2, 'ready'], [3.8, 'stand']] })), { focus: () => 1, tags: says(1, 'out', 2.6, 4.2), hud: [[0, ''], [3.5, 'out'], [4.4, 'point']], marks: [{ from: 3.5, to: 6, at: [1.6, 0, 9.8], good: false }], cam: shot(0.8, 6.2, 0.8) }),
    ...awayServes(2, [1.6, BALL_R, 9.8]), ball: [{ t: 0, held: { team: 'away', player: 0 } }, ...tossed(AWAY_FLOAT, 2, -1), ...bounce(3.5, [1.6, BALL_R, 9.8])],
  },
  play('helpSet', { spots: { ...SIDES, 4: [-0.2, 2.4] }, passer: 0, passAt: [2.8, 6.3], setter: 4, setAt: [0.7, 1.6], lift: 1.5, hitter: 5, ...LEFT }, { focus: () => 4, tags: says(4, 'iSet', 1.7, 3.3), cam: shot(0, 3.2, 0.82) }),
  theyHit('callTip', 5.4, (i) => {
    const start = BASE[i];
    if (i === 5 || i === 4) return { start, ...WALL, moves: [slide(BLOCK_AT[i], i === 4 ? 0.95 : 1.25, 2.25)] };
    if (i === 0) return { start, moves: [slide(TIP_AT, 2.65, 3.7)], keys: [[0, 'ready'], ...passAt(3.85)] };
    return { start, keys: lowFor(2.75), moves: i === 3 ? [slide([-2.5, 3], 1, 2.4)] : [] };
  }, [{ t: 3.85, fly: hand(TIP_AT, 'pass') }, { t: 5.5, fly: [0.4, BALL_R, 1.6] }], { focus: () => 0, tags: says(1, 'tip', 2.75, 4.2), cam: shot(1.2, 3.2, 0.78) }),
  still('huddle', 6.4, homeTeam(0, (i) => ({ moves: [{ from: 0.5, to: 2.3, at: RING[i], shuffle: true }], keys: [[0, 'slump'], [1, 'stand'], [2.4, 'stand'], [2.9, 'cheer'], [4.3, 'cheer'], [4.9, 'stand']], jumps: [[3.2, 0.15]] })), { focus: () => null, glow: (t) => (t > 2.2 ? SIX : []), cam: shot(0, 4.4, 0.62) }),
];

// ---- where to serve ----
const aimed = (id: string, at: P3, flight: number, away: Record<number, Partial<Script>>, extra: Partial<Step> = {}): Step => {
  const s = serve(2.2, SERVE_SPOT, 1);
  return {
    ...still(id, 6.4, oneServer({ ...s }, SERVE_SPOT)), focus: () => 0, cam: near({ x: 0.8, z: 4.6, near: 1 }, { x: 0, z: -2.4, near: 1 }, 2.4), hud: [[0, ''], [2.2 + flight, 'point']],
    marks: [{ from: 0.4, to: 2.2 + flight + 0.8, at: [at[0], 0, at[2]], good: true }],
    away: awayTeam(away, { keys: [[0, 'ready'], [2.2 + flight, 'ready'], [3 + flight, 'slump']], jumps: [splitStep(2.2)] }),
    ball: [{ t: 0, held: { team: 'home', player: 0 } }, ...tossed(SERVE_SPOT, 2.2), ...bounce(2.2 + flight, at)], ...extra,
  };
};
const SERVING: Step[] = [
  aimed('serveDeep', [-1.4, BALL_R, -8.3], 1.45, { 1: { moves: [slide([-0.6, -7.5], 2.7, 3.5)] }, 0: { moves: [slide([-2.8, -7.4], 2.7, 3.5)] } }),
  aimed('serveShort', [1.5, BALL_R, -3.6], 1.65, { 1: { moves: [slide([0.7, -5.3], 2.9, 3.8)] }, 2: { moves: [slide([2.3, -5.2], 2.9, 3.8)] } }),
  aimed('serveBetween', [1.5, BALL_R, -6.7], 1.4, { 1: { moves: [slide([0.6, -6.8], 2.6, 3.2)] }, 2: { moves: [slide([2.4, -6.8], 2.6, 3.2)] } }),
  aimed('serveNet', [0.9, BALL_R, -1.9], 1.75, { 4: { moves: [slide([0.2, -2.7], 3.2, 3.8)] } }, {
    marks: [], hud: [[0, ''], [3.95, 'point']],
    ball: [{ t: 0, held: { team: 'home', player: 0 } }, ...tossed(SERVE_SPOT, 2.2), { t: 3.2, fly: [1.4, NET_TOP, 0] }, ...bounce(3.95, [0.9, BALL_R, -1.4])],
  }),
  (() => {
    const s = aimed('serveRun', [0, BALL_R, -6.4], 1.4, {}); const sv = serve(2.2, SERVE_SPOT, 1);
    return { ...s, duration: 6.2, marks: [], hud: [], cam: shot(0.8, 4.4, 1),
      home: oneServer({ moves: [...sv.moves, { from: 2.75, to: 4.6, at: BASE[0] }], keys: [...sv.keys.slice(0, -2), [2.8, 'stand'], [4.5, 'ready'], [5.2, 'ready'], [5.6, 'dig']] }, SERVE_SPOT),
      away: awayTeam({ 1: { keys: [[0, 'ready'], ...passAt(3.6)] }, 5: { face: SETTER, moves: [slide([-1.2, -1.2], 2.4, 3.9)], keys: [[0, 'ready'], ...setAt(5)] } }, { keys: watch }),
      ball: [{ t: 0, held: { team: 'home', player: 0 } }, ...tossed(SERVE_SPOT, 2.2), { t: 3.6, fly: hand([0, -6.8], 'pass', -1) }, ...setBall([-1.2, -1.2], 5, -1, 0, SETTER), { t: 6.7, fly: [2.4, BALL_R, -1.6] }] };
  })(),
];

// ---- choosing who to set ----
const SETTING: Step[] = [
  play('options', { spots: { ...SIDES, 4: QUICK.from }, passer: 1, setter: 0, hitter: 4, ...QUICK }, { focus: () => 0, glow: () => [3, 4, 5], links: [{ a: 0, b: 5 }, { a: 0, b: 4 }, { a: 0, b: 3 }], cam: shot(0.2, 3, 0.8) }),
  play('farPass', { spots: { ...SIDES, 4: [2.1, 1.3] }, passer: 1, setter: 0, setAt: [0.5, 4.1], hitter: 5, ...LEFT, tempo: 1.55 }, { focus: () => 0, glow: (t) => (t > 3.5 ? [5] : []), cam: shot(-0.4, 3.2, 0.8) }),
  play('bumpSet', { spots: { ...SIDES, 4: [2.1, 1.3] }, passer: 1, setter: 0, setAt: [0.6, 3.8], bump: true, lift: 1.05, hitter: 5, ...LEFT, tempo: 1.6 }, { focus: () => 0, cam: shot(-0.4, 3.2, 0.75) }),
  (() => {
    const s = play('dump', { passer: 1, setter: 5, hitter: 3, spots: { 3: [-3.2, 2.8] }, ...LEFT }); const set = 3.5;
    return { ...s, duration: 6.4, focus: () => 5, hud: [[0, ''], [set + 1.03, 'point']], cam: shot(0.8, 1.4, 0.68),
      home: s.home.map((p, i) => (i === 5 ? { ...p, jumps: [[set, JUMP_SET]] } : p)),
      ball: [...s.ball.filter((e) => e.t < set - 0.01), ...setBall(SET_AT, set, 1, JUMP_SET, SETTER), ...bounce(set + 1.03, [-0.9, BALL_R, -2.6])] };
  })(),
];

// ---- blocking well ----
const digging = (skip: number[], t = 2.75) => (i: number): Partial<Script> => (skip.includes(i) ? {} : { start: BASE[i], keys: lowFor(t), moves: i === 3 ? [slide([-2.5, 3], 1, 2.4)] : [] });
const stuffed: BallEvent[] = [{ t: 2.95, fly: [2.86, 2.86, -0.08] }, { t: 3.37, fly: [1.9, BALL_R, -2.5] }, { t: 4, fly: [1.2, BALL_R, -5] }, { t: 5.4, roll: [0.9, BALL_R, -6] }];
const BLOCKING: Step[] = [
  theyHit('lineUp', 7, (i) => (i === 5 ? { start: BASE[5], ...WALL, moves: [slide(BLOCK_AT[5], 1.4, 2.2)] } : i === 4 ? { start: BASE[4], keys: [[0, 'netReady']] } : digging([])(i)), stuffed,
    { focus: () => 5, warp: slowly(1.2, 4.6, 0.55), hud: [[0, ''], [4.4, 'block']], cam: shot(2, 0, 0.6) }),
  theyHit('closeGap', 7, (i) => (i === 5 ? { start: BASE[5], ...WALL, moves: [slide(BLOCK_AT[5], 1.2, 1.8)] } : i === 4 ? { start: BASE[4], ...WALL, moves: [slide(BLOCK_AT[4], 1, 2.25)] } : digging([])(i)), stuffed,
    { focus: () => 4, glow: () => [5], links: [{ a: 4, b: 5 }], warp: slowly(1, 4.4, 0.55), hud: [[0, ''], [4.5, 'block']], cam: shot(1.8, 0.2, 0.62) }),
  (() => {
    const D: XZ = [0.2, 6.9]; const from: XZ = [3.6, -6]; const at: XZ = [3.1, -4.4]; const S: XZ = [-1, -3];
    const s = theyHit('dropOff', 6.2, (i) => (i > 2 ? { start: BASE[i], keys: [[0, 'netReady'], [1.9, 'ready'], [2.5, 'dig'], [3.6, 'dig'], [4.4, 'ready']], moves: [slide([BASE[i][0], 3], 1.1, 2.55)] }
      : i === 1 ? { start: BASE[1], moves: [slide(D, 2.6, 3.3)], keys: [[0, 'ready'], ...passAt(3.75)] } : { start: BASE[i], keys: lowFor(2.75) }), []);
    return { ...s, focus: () => null, glow: () => [3, 4, 5], cam: shot(0.4, 1.6, 0.95),
      away: awayTeam({ 5: { face: SETTER, start: S, keys: [[0, 'carry'], ...throwAt(1.2), [2.6, 'ready']] }, 4: { start: [-2.6, -5] }, 3: { start: from, ...spike(2.75, from, at, -1) }, 2: { start: [1.3, -7.4] }, 1: { start: [-1, -7.4] } }, { keys: watch }),
      ball: [{ t: 0, held: { team: 'away', player: 5 } }, ...thrown(S, 1.2, -1, SETTER), { t: 2.75, fly: hand(at, 'spike', -1) }, { t: 3.75, fly: hand(D, 'pass') }, { t: 5.7, fly: [1, BALL_R, 1.6] }, { t: 6.2, roll: [1.2, BALL_R, 1.3] }] };
  })(),
  theyHit('blockTouch', 9.6, (i) => {
    const start = BASE[i]; const run = attackLeft(7.1);
    if (i === 5) return { start, face: SETTER, faceFrom: 3.8, jumps: WALL.jumps, moves: [slide(BLOCK_AT[5], 1.25, 2.25), { ...slide(SET_AT, 3.8, 5), stagger: 0.2 }], keys: [...WALL.keys, ...setAt(5.7)] };
    if (i === 4) return { start, ...WALL, keys: [...WALL.keys, [4.8, 'ready']], moves: [slide(BLOCK_AT[4], 0.95, 2.25), { from: 3.5, to: 5.4, at: [-0.2, 3.2] }] };
    if (i === 3) return { start, moves: [slide([-2.5, 3], 1, 2.4), slide(RUN_FROM, 3.6, 4.8), ...run.moves], keys: [...lowFor(2.75), ...run.keys], jumps: run.jumps };
    if (i === 1) return { start, moves: [slide([0.4, 6.6], 3, 3.8)], keys: [[0, 'ready'], ...passAt(4.4)] };
    return { start, keys: lowFor(2.75) };
  }, [{ t: 2.95, fly: [2.86, 2.86, -0.08] }, { t: 4.4, fly: hand([0.4, 6.6], 'pass') }, ...setBall(SET_AT, 5.7, 1, 0, SETTER), { t: 7.1, fly: hand(SPIKE_AT, 'spike') }, ...bounce(7.65, LEFT.lands)],
  { focus: (t) => (t < 3.2 ? 5 : t < 4.6 ? 1 : t < 5.9 ? 5 : 3), hud: [[0, ''], [2.95, 'block'], [4.4, 'touch1'], [5.7, 'touch2'], [7.1, 'touch3']], cam: shot(0, 2.8, 0.92) }),
];

// ---- more rules ----
const RULES: Step[] = [
  play('netBall', { passer: 1, setter: 5, hitter: 3, spots: { 3: [-3.2, 2.8] }, ...LEFT, after: (h) => [{ t: h + 0.16, fly: [-2.7, NET_TOP, 0] }, ...bounce(h + 0.9, [-2, BALL_R, -1.3])] }, { focus: () => 3, hud: [[0, ''], [5.04, 'playOn'], [5.78, 'point']], cam: shot(-1.6, 1, 0.68) }),
  {
    ...still('touchedOut', 6.4, homeTeam(0, (i) => ({ keys: i === 0 ? [[0, 'ready'], ...passAt(3.4)] : [[0, 'ready'], [4.4, 'ready'], [5, 'slump']] })), { focus: () => 0, hud: [[0, ''], [3.4, 'touch1'], [4.7, 'out']], marks: [{ from: 4.7, to: 6.4, at: [6.4, 0, 8.4], good: false }], cam: shot(2.4, 5.6, 0.85) }),
    ...awayServes(2, [0, 0, 0]), ball: [{ t: 0, held: { team: 'away', player: 0 } }, ...tossed(AWAY_FLOAT, 2, -1), { t: 3.4, fly: hand([3, 6.8], 'pass') }, { t: 4.7, fly: [6.4, BALL_R, 8.4] }, { t: 5.4, fly: [7.8, BALL_R, 9] }, { t: 6.4, roll: [8.6, BALL_R, 9.3] }],
  },
  {
    ...still('chase', 8.4, homeTeam(0, (i) => (i === 1 ? { moves: [slide(PASS_AT, 0.8, 1.6)], keys: [[0, 'ready'], ...passAt(2.2)] }
      : i === 0 ? { moves: [{ from: 2.25, to: 3.9, at: [6.2, 7.4] }], keys: [[0, 'ready'], ...passAt(4.4)] }
        : i === 4 ? { moves: [slide([0.7, 3.9], 4.4, 5.6)], keys: [[0, 'ready'], ...passAt(6.2)] } : { keys: watch })), { focus: (t) => (t < 2.3 ? 1 : t < 4.6 ? 0 : 4), hud: [[0, ''], [2.2, 'touch1'], [4.4, 'touch2'], [6.2, 'touch3']], cam: shot(2, 4.4, 1) }),
    away: easy(), ball: [...easyBall, { t: 2.2, fly: hand(PASS_AT, 'pass') }, { t: 4.4, fly: hand([6.2, 7.4], 'pass') }, { t: 6.2, fly: hand([0.7, 3.9], 'pass') }, ...bounce(7.8, [1.5, BALL_R, -6.6])],
  },
  play('backFault', { spots: { 1: [-0.7, 5.4], 2: [-3, 6.4], 4: [-1.9, 1.3] }, passer: 2, passAt: [-2.8, 6.4], setter: 5, hitter: 1, from: [-0.7, 4.7], hit: [-0.4, 1.7], tempo: 1.05, lands: [1.2, BALL_R, -6] }, { focus: () => 1, hud: [[0, ''], [4.63, 'fault']], marks: [{ from: 4.63, to: 7, at: [-0.5, 0, 2.2], good: false }], cam: shot(-0.2, 2.8, 0.66) }),
  {
    ...still('serveBlock', 6, homeTeam(0, (i) => (i === 3 ? { start: [-2.9, 1.4], moves: [slide([-2.9, 0.6], 0.8, 1.8)], ...withKeys([[0, 'netReady']], blockAt(2.93)) } : { keys: watch })), { focus: () => 3, hud: [[0, ''], [2.95, 'fault']], marks: [{ from: 2.95, to: 6, at: [-2.9, 0, 0.6], good: false }], cam: shot(-1.8, 0, 0.8) }),
    ...awayServes(2, [0, 0, 0]), ball: [{ t: 0, held: { team: 'away', player: 0 } }, ...tossed(AWAY_FLOAT, 2, -1), { t: 2.95, fly: [-2.99, 2.86, -0.08] }, ...bounce(3.6, [-2.2, BALL_R, -3.6])],
  },
];

// ---- warming up ----
const lap = (radius: number, i: number, from: number, to: number): Partial<Script> => {
  const at = (k: number): XZ => { const a = (i * Math.PI) / 3 + (k * Math.PI) / 6; return [radius * Math.cos(a), 4.7 + 0.85 * radius * Math.sin(a)]; }; const T = to - from;
  return { start: at(0), moves: [{ from, to, at: at(12), via: Array.from({ length: 11 }, (_, k) => at(k + 1)), path: [[-T, 0], [-T + 0.7, 0.05], [-0.7, 0.95], [0, 1]] }], keys: [[0, 'stand']] };
};
const LINES = (i: number): XZ => [(i % 3) * 2.6 - 2.6, i < 3 ? 6.4 : 3.6];
const repeat = (from: number, each: number, times: number, pose: (t: number) => Key[]): Key[] => [[0, 'stand'], ...Array.from({ length: times }, (_, k) => pose(from + k * each)).flat(), [from + each * times + 0.2, 'stand']];
const facingUs = awayTeam({}, { keys: [[0, 'stand']] });
const drill = (id: string, duration: number, home: (i: number) => Partial<Script>, extra: Partial<Step> = {}): Step => ({ ...still(id, duration, homeTeam(0, home)), away: facingUs, ball: [{ t: 0, roll: [6.6, BALL_R, 8.6] }], focus: () => null, glow: () => SIX, cam: shot(0, 4.6, 0.85), ...extra });
const WARMUP: Step[] = [
  drill('jog', 9, (i) => lap(2.9, i, 0.4, 8.2)),
  drill('armCircles', 7, (i) => ({ start: LINES(i), keys: repeat(0.8 + 0.09 * i, 1.7, 3, (t) => [[t, 'armsBack'], [t + 0.85, 'cheer']]) })),
  drill('squats', 7.4, (i) => ({ start: LINES(i), keys: repeat(0.9 + 0.08 * i, 1.8, 3, (t) => [[t, 'stand'], [t + 0.85, 'squat'], [t + 1.05, 'squat']]) })),
  drill('landTwo', 7.4, (i) => { const at = [1.7 + 0.07 * i, 4.6 + 0.07 * i]; return { start: LINES(i), jumps: at.map((t) => [t, 0.42] as const), keys: [[0, 'stand'], ...at.flatMap((t): Key[] => [[t - 0.75, 'ready'], [t - 0.55, 'load'], [t + 0.02, 'cheer'], [t + 0.22, 'cheer'], [t + 0.48, 'land'], [t + 0.95, 'land'], [t + 1.5, 'stand']])] }; }, { warp: slowly(1, 7.4, 0.85) }),
];

// ---- practising together ----
const passes = (who: { i: number; at: XZ; face: number; set?: boolean }[], first: number, each: number) => {
  const keys: Record<number, Key[]> = {}; const ball: BallEvent[] = [];
  who.forEach((w, n) => { const t = first + n * each; (keys[w.i] ??= [[0, 'ready']]).push(...(w.set ? setAt(t) : passAt(t))); ball.push(...(w.set ? setBall(w.at, t, 1, 0, w.face) : [{ t, fly: hand(w.at, 'pass', 1, w.face) }])); });
  return { keys, ball };
};
const PRACTICE: Step[] = [
  (() => {
    const A: XZ = [-2.2, 4.4]; const B: XZ = [2.2, 4.4]; const right = -Math.PI / 2; const spots: Record<number, XZ> = { 3: A, 5: B, 2: [-3.6, 7.6], 1: [0, 8.2], 0: [3.6, 7.6], 4: [0, 1.4] };
    const go = passes([{ i: 5, at: B, face: -right }, { i: 3, at: A, face: right }, { i: 5, at: B, face: -right, set: true }, { i: 3, at: A, face: right, set: true }, { i: 5, at: B, face: -right }], 2.2, 1.35);
    return drill('partner', 8.6, (i) => ({ start: spots[i], turned: i === 3 ? right : i === 5 ? -right : undefined, keys: i === 3 ? [[0, 'carry'], ...throwAt(0.9), ...go.keys[3].slice(1)] : go.keys[i] ?? [[0, 'stand']] }),
      { glow: () => [3, 5], cam: shot(0, 4.4, 0.7), ball: [{ t: 0, held: { team: 'home', player: 3 } }, ...thrown(A, 0.9, 1, right), ...go.ball, { t: 9.2, fly: [-1.8, BALL_R, 4.4] }] });
  })(),
  (() => {
    const R = 2.5; const spot = (i: number): XZ => [R * Math.cos((i * Math.PI) / 3), 4.8 + R * Math.sin((i * Math.PI) / 3)]; const face = (i: number) => Math.atan2(Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3));
    const go = passes([3, 1, 5, 2, 4].map((i, n) => ({ i, at: spot(i), face: face(i), set: n % 2 === 1 })), 2.3, 1.4);
    return drill('circle', 9, (i) => ({ start: spot(i), turned: face(i), keys: i === 0 ? [[0, 'carry'], ...throwAt(0.9), [2.2, 'ready']] : go.keys[i] }),
      { tags: (t, i) => { const n = [3, 1, 5, 2, 4].indexOf(i); return n >= 0 && t > 1.6 + n * 1.4 && t < 2.6 + n * 1.4 ? 'mine' : null; }, cam: shot(0, 4.8, 0.82), ball: [{ t: 0, held: { team: 'home', player: 0 } }, ...thrown(spot(0), 0.9, 1, face(0)), ...go.ball, { t: 9.4, fly: [0, BALL_R, 4.8] }] });
  })(),
  (() => {
    const at: XZ = [1.6, 5.4]; const away: Record<number, XZ> = { 1: [-0.6, 7.6], 2: [-3.4, 6.8], 0: [3.9, 7.6], 4: [-1.6, 2.2], 3: [-3.5, 4.2] };
    return drill('closeServe', 6.4, (i) => (i === 5 ? { start: at, ...underServe(2.2, at, 1) } : { start: away[i], keys: [[0, 'stand']] }), {
      focus: () => 5, glow: () => [], cam: near({ x: 1.2, z: 4.8, near: 0.6 }, { x: 0, z: 0.6, near: 0.95 }, 2.6), marks: [{ from: 0.4, to: 5, at: [0.2, 0, -5], good: true }], away: awayTeam({}, { keys: watch }),
      ball: [{ t: 0, held: { team: 'home', player: 5 } }, ...lifted(at, 2.2), ...bounce(3.8, [0.2, BALL_R, -5])],
    });
  })(),
  (() => {
    const run = (hit: number) => attackLeft(hit); const a = run(2.9);
    return drill('dryRun', 6.2, (i) => (i === 3 ? { start: RUN_FROM, ...a, keys: [[0, 'ready'], ...a.keys] } : i === 2 ? { start: [-3.9, 6.6], keys: [[0, 'stand']] } : i === 1 ? { start: [-2.4, 7.4], keys: [[0, 'stand']] } : { keys: [[0, 'stand']] }), { focus: () => 3, glow: () => [], cam: shot(-2.6, 2.6, 0.55), warp: slowly(1, 5.4, 0.6) });
  })(),
];

// ---- difficult balls ----
const wide = (id: string, i: number, start: XZ, at: XZ, touch: P3, pose: 'lunge' | 'oneArm', flight: number, extra: Partial<Step> = {}): Step => {
  const t = 2 + flight;
  return {
    ...still(id, t + 2.6, homeTeam(0, (p) => (p === i ? { start, moves: [{ from: 2.1, to: t - 0.02, at, shuffle: true, stagger: 0.34 }], keys: [[0, 'ready'], [2, 'ready'], [t - 0.3, 'dig'], [t, pose], [t + 0.35, pose], [t + 1, 'ready']] } : { keys: [[0, 'ready']] }))),
    ...awayServes(2, [0, 0, 0]), focus: () => i, hud: [[0, ''], [t, 'touch1']], cam: shot(at[0] * 0.5, 5, 0.7), warp: slowly(1.6, 4.4, 0.6), duration: t + 3.2,
    ball: [{ t: 0, held: { team: 'away', player: 0 } }, ...tossed(AWAY_FLOAT, 2, -1), { t, fly: touch }, { t: t + 1.7, fly: [0.6, BALL_R, 2.4] }, { t: t + 2.4, fly: [0.9, BALL_R, 1.7] }], ...extra,
  };
};
const SAVES: Step[] = [
  wide('lungeSave', 1, [0, 6.6], [1.1, 6.3], [1.44, 0.98, 5.78], 'lunge', 1.35),
  theyHit('runUnder', 6, (i) => (i === 1 ? { start: [0.6, 6.4], moves: [slide([1.4, 4.3], 2.6, 3.75)], keys: [[0, 'ready'], ...passAt(3.85)] } : i > 3 ? { start: BASE[i], ...WALL, moves: [slide(BLOCK_AT[i], i === 4 ? 0.95 : 1.25, 2.25)] } : { start: BASE[i], keys: lowFor(2.75) }),
    [{ t: 3.85, fly: hand([1.4, 4.3], 'pass') }, { t: 5.6, fly: [0.4, BALL_R, 1.8] }, { t: 6.4, roll: [0.2, BALL_R, 1.3] }], { focus: () => 1, hud: [[0, ''], [3.85, 'dig']], cam: shot(1, 3.6, 0.72) }),
  {
    ...still('handsFirst', 6, homeTeam(0, (i) => (i === 1 ? { moves: [slide([0, 7.4], 2.2, 2.9)], keys: [[0, 'ready'], ...setAt(3.6)] } : { keys: watch })), { focus: () => 1, hud: [[0, ''], [3.6, 'touch1']], cam: shot(0, 5, 0.72) }),
    ...awayServes(2, [0, 0, 0]), ball: [{ t: 0, held: { team: 'away', player: 0 } }, ...tossed(AWAY_FLOAT, 2, -1), ...setBall([0, 7.4], 3.6), { t: 5.5, fly: [0.8, BALL_R, 1.8] }, { t: 6.2, fly: [1.1, BALL_R, 1] }],
  },
  wide('oneArmSave', 0, [2.6, 6.8], [3.5, 5.9], [3.78, 0.88, 5.12], 'oneArm', 1.4),
];

// ---- how to play each role ----
// Changes one of our players in a finished step.
const also = (s: Step, i: number, more: (p: Script) => Partial<Script>): Step => ({ ...s, home: s.home.map((p, k) => (k === i ? { ...p, ...more(p) } : p)) });
const ON_SERVE: Record<number, XZ> = { 0: [2.2, 3.4], 5: [3.7, 2.4], 4: [-1.1, 1.6], 3: [-3.2, 4.4], 2: [-1.7, 6.7], 1: [0.9, 6.7] };
const HIT_AT = 4.88; // when the hitter meets a high set to the left in `play`
const PLAY_SETTER: Step[] = [
  play('setRun', { served: true, spots: ON_SERVE, passer: 1, passAt: [0.8, 6.7], setter: 0, hitter: 4, ...QUICK, from: [-0.9, 3.7], hit: [0.2, 1.2], lift: 1.5 }, { focus: () => 0, cam: shot(0.8, 3.4, 0.82) }),
  part(play('x', { spots: SIDES, passer: 1, setter: 0, hitter: 5, ...LEFT }), 'setEarly', 1.7, 4.2, 6.5, { focus: () => 0, cam: close(1, 1.8, 0.5) }),
  play('setSame', { spots: { ...SIDES, 4: QUICK.from }, passer: 1, setter: 0, hitter: 3, ...RIGHT }, { focus: () => 0, glow: (t) => (t > 3.7 ? [3] : []), cam: shot(1.4, 2.4, 0.66) }),
  (() => {
    const h = 5.23; const C: XZ = [-0.9, 2.5];
    return also(play('setCover', {
      spots: { ...SIDES, 4: [-0.6, 4.2] }, passer: 1, setter: 0, hitter: 5, ...LEFT, tempo: 1.65, blockers: { 5: [-3.05, -0.6], 4: [-2.2, -0.6] },
      moves: { 4: () => ({ moves: [slide([-2.3, 4.4], h - 1.2, h - 0.1)] }) },
      after: () => [{ t: h + 0.09, fly: [-2.98, 2.86, 0.1] }, { t: h + 0.75, fly: hand(C, 'pass') }, { t: h + 2.1, fly: [0.9, BALL_R, 3.2] }],
    }, { focus: () => 0, cam: shot(-0.6, 2.4, 0.7), hud: [[0, ''], [h + 0.75, 'covered']] }), 0, (p) => ({ moves: [...(p.moves ?? []), slide(C, 3.8, h + 0.1)], keys: [...p.keys!.slice(0, -2), [4.5, 'ready'], ...passAt(h + 0.75).slice(1)] }));
  })(),
  part(COUNTER, 'setBlock', 1, 5.6, 7.6, { focus: () => 5, hud: [], cam: shot(1.4, 1.6, 0.68) }),
];

// Their other attack: from their right, so it comes at our left.
const theirRight = (id: string, home: (i: number) => Partial<Script>, after: BallEvent[], extra: Extra): Step => {
  const S: XZ = [0.6, -1.3]; const from: XZ = [-3.2, -4.5]; const at: XZ = [-3, -1.5];
  return {
    id, duration: 7, cut: true, rotations: stay(0), arrows: none, home: homeTeam(0, home), ...extra,
    away: awayTeam({ 4: { face: SETTER, start: S, keys: [[0, 'carry'], ...throwAt(1.2), [2.6, 'ready']] }, 5: { start: from, ...spike(2.75, from, at, -1) } }, { keys: watch }),
    ball: [{ t: 0, held: { team: 'away', player: 4 } }, ...thrown(S, 1.2, -1, SETTER), { t: 2.75, fly: hand(at, 'spike', -1) }, ...after],
  };
};
const LINE_HIT: P3 = [-3.7, BALL_R, -6.8];
const PLAY_OUTSIDE: Step[] = [
  play('outPass', { r: 4, served: true, spots: { 5: [-3, 5.7], 0: [0.6, 1.5], 1: [2.7, 2.4], 4: [-0.9, 7.6], 3: [1.2, 6.8], 2: [3.3, 6.3] }, passer: 5, passAt: [-2.6, 6], setter: 0, lift: 1.65, hitter: 5, ...LEFT }, { focus: () => 5, hud: [[0, ''], [3.3, 'touch1'], [4.95, 'touch2'], [6.33, 'touch3']], cam: shot(-1.4, 3.8, 0.85) }),
  part(play('x', { spots: SIDES, passer: 1, setter: 0, hitter: 5, ...LEFT }), 'outWide', 2.4, 5.5, 8, { focus: () => 5, cam: shot(-2.4, 2.4, 0.52) }),
  play('outLine', { spots: SIDES, passer: 1, setter: 0, hitter: 5, ...LEFT, lands: LINE_HIT, blockers: { 5: [-2.1, -0.6], 4: [-1.3, -0.6] } }, { focus: () => 5, hud: [[0, ''], [HIT_AT + 0.55, 'point']], cam: shot(-1.6, 0, 0.8) }),
  play('outCross', { spots: SIDES, passer: 1, setter: 0, hitter: 5, ...LEFT, lands: [2.8, BALL_R, -4.6], blockers: { 5: [-3.6, -0.6] } }, { focus: () => 5, hud: [[0, ''], [HIT_AT + 0.55, 'point']], cam: shot(-0.8, 0, 0.8) }),
  theirRight('outBlock', (i) => (i === 3 ? { start: BASE[3], ...WALL, moves: [slide([-2.95, 0.6], 1.3, 2.1)] } : i === 4 ? { start: BASE[4], ...WALL, moves: [slide([-2.1, 0.6], 1, 2.25)] } : i === 5 ? { start: BASE[5], keys: lowFor(2.75), moves: [slide([2.3, 3], 1, 2.4)] } : { start: BASE[i], keys: lowFor(2.75) }),
    [{ t: 2.95, fly: [-2.9, 2.86, -0.08] }, { t: 3.37, fly: [-1.9, BALL_R, -2.5] }, { t: 4, fly: [-1.2, BALL_R, -5] }, { t: 5.4, roll: [-0.9, BALL_R, -6] }],
    { focus: () => 3, glow: () => [], warp: slowly(1.2, 4.6, 0.55), hud: [[0, ''], [4.4, 'block']], cam: shot(-1.8, 0, 0.62) }),
];

const PLAY_MIDDLE: Step[] = [
  part(play('x', { spots: { ...SIDES, 4: QUICK.from }, passer: 1, setter: 0, hitter: 4, ...QUICK }), 'midEarly', 2, 4.5, 7.5, { focus: () => 4, cam: close(0.4, 1.8, 0.5) }),
  (() => {
    const fake = spike(4, QUICK.from, [0.1, 1.25], 1);
    const s = play('midFake', { spots: { ...SIDES, 4: QUICK.from }, passer: 1, setter: 0, hitter: 5, ...LEFT, moves: { 4: () => ({ moves: fake.moves, keys: [[0, 'ready'], ...fake.keys], jumps: fake.jumps }) } }, { focus: () => 4, glow: (t) => (t > 4.4 ? [5] : []), hud: [[0, ''], [HIT_AT + 0.55, 'point']], cam: shot(-0.8, 1.4, 0.75) });
    return { ...s, away: s.away.map((p, i) => (i === 4 ? { ...p, ...withKeys([...p.keys!.slice(0, -1), [2.6, 'netReady']], blockAt(4.05)), moves: [slide([-0.1, -0.6], 2.3, 3.1)] } : p)) };
  })(),
  theyHit('midRead', 7, (i) => (i === 5 ? { start: BASE[5], ...WALL, moves: [slide(BLOCK_AT[5], 1.2, 1.9)] } : i === 4 ? { start: BASE[4], ...WALL, moves: [slide(BLOCK_AT[4], 1.25, 2.3)] } : digging([])(i)), stuffed,
    { focus: () => 4, warp: slowly(1, 4.4, 0.55), hud: [[0, ''], [4.5, 'block']], cam: shot(1.2, 0, 0.62) }),
  part(COUNTER, 'midOff', 1.8, 6.9, 7.8, { focus: () => 4, hud: [], cam: shot(0.4, 2, 0.74) }),
  play('midBack', { served: true, spots: { ...ON_SERVE, 1: [0.6, 7] }, passer: 1, passAt: [0.4, 6.8], setter: 0, hitter: 5, ...RIGHT }, { focus: () => 1, cam: shot(0.2, 4.2, 0.85) }),
];

const FACING = { 5: [-2.7, 1], 4: [0, 1], 3: [2.7, 1], 2: BASE[2], 1: BASE[1], 0: BASE[0] } as Record<number, XZ>; // after switching sides
const PLAY_OPPOSITE: Step[] = [
  play('oppRight', { spots: SIDES, passer: 1, setter: 0, hitter: 3, ...RIGHT }, { focus: () => 3, hud: [[0, ''], [HIT_AT + 0.45, 'point']], cam: shot(1.8, 1.8, 0.7) }),
  theyHit('oppBlock', 7, (i) => (i === 3 ? { start: FACING[3], ...WALL, moves: [slide(BLOCK_AT[5], 1.4, 2.1)] } : i === 4 ? { start: FACING[4], ...WALL, moves: [slide(BLOCK_AT[4], 1, 2.25)] } : { start: FACING[i], keys: lowFor(2.75), moves: i === 5 ? [slide([-2.5, 3], 1, 2.4)] : [] }), stuffed,
    { focus: () => 3, warp: slowly(1.2, 4.6, 0.55), hud: [[0, ''], [4.4, 'block']], cam: shot(2, 0, 0.6) }),
  play('oppBack', { spots: { 0: [-3, 6.6], 2: [3.2, 6.4], 3: [-3.7, 3.2], 4: [-1.2, 2] }, passer: 1, setter: 5, hitter: 2, from: [3.1, 6.1], hit: [2.9, 3], drift: 0.55, tempo: 1.2, lands: [-1.6, BALL_R, -7], flight: 0.62 }, { focus: () => 2, cam: shot(1.4, 3.4, 0.75) }),
  (() => {
    const D: XZ = [2.6, 6.3]; const run = attackLeft(6.6);
    return theyHit('oppSet', 9, (i) => {
      const start = FACING[i];
      if (i === 0) return { start, moves: [slide(D, 1.6, 2.4)], keys: [[0, 'ready'], ...passAt(3.25)] };
      if (i === 3) return { start, face: SETTER, faceFrom: 3.4, moves: [slide([2.8, 2.5], 0.9, 2.2), { ...slide(SET_AT, 3.7, 4.8), stagger: 0.2 }], keys: [[0, 'netReady'], [2, 'ready'], [2.5, 'dig'], [3.2, 'dig'], [3.8, 'ready'], ...setAt(5.2).slice(1)] };
      if (i === 4) return { start, ...WALL, keys: [...WALL.keys, [4.8, 'ready']], moves: [slide([1.8, 0.6], 0.95, 2.25), slide([-0.5, 2.4], 3.4, 4.7)] };
      if (i === 5) return { start, moves: [slide([-2.5, 3], 1, 2.4), slide(RUN_FROM, 3.4, 4.5), ...run.moves], keys: [[0, 'netReady'], [2.1, 'ready'], [2.5, 'dig'], [3.2, 'dig'], [3.9, 'ready'], ...run.keys], jumps: run.jumps };
      return { start, keys: lowFor(2.75) };
    }, [{ t: 3.25, fly: hand(D, 'pass') }, ...setBall(SET_AT, 5.2, 1, 0, SETTER), { t: 6.6, fly: hand(SPIKE_AT, 'spike') }, ...bounce(7.15, LEFT.lands)],
    { focus: (t) => (t < 3.3 ? 0 : 3), tags: says(3, 'iSet', 3.4, 4.7), hud: [[0, ''], [3.25, 'touch1'], [5.2, 'touch2'], [6.6, 'touch3'], [7.15, 'point']], cam: shot(0, 3, 0.88) });
  })(),
];

// ---- fewer than six ----
// The rest wait beside the court.
const WAIT = (i: number): XZ => [6.7, 1.6 + i * 1.25];
const few = (id: string, ours: number[], theirs: Record<number, XZ>, p: Play, extra: Extra = {}): Step => {
  const s = play(id, { ...p, spots: { ...Object.fromEntries(SIX.filter((i) => !ours.includes(i)).map((i) => [i, WAIT(i)])), ...p.spots } }, { focus: () => null, glow: () => ours, cam: shot(0.4, 2.6, 1), ...extra });
  const rest = (q: Script, i: number, at: XZ): Script => ({ ...q, start: at, moves: [], jumps: [], keys: [[0, 'stand']], face: undefined });
  return { ...s, home: s.home.map((q, i) => (ours.includes(i) ? q : rest(q, i, WAIT(i)))), away: s.away.map((q, i) => (!theirs[i] ? rest(q, i, [-WAIT(i)[0], -WAIT(i)[1]]) : i === 4 ? q : { ...q, start: theirs[i] })) };
};
const FEWER: Step[] = [
  few('fourEach', [1, 5, 3, 0], { 4: [0, -2], 1: [0, -7.2], 2: [2.8, -5], 0: [-2.8, -5] }, { spots: { 5: [1.6, 1.8], 3: [-3.2, 4.6], 0: [3.2, 4.6], 1: [0, 7] }, passer: 1, setter: 5, hitter: 3, ...LEFT }),
  few('threeEach', [1, 5, 3], { 4: [0, -2], 1: [-2.2, -6.2], 2: [2.2, -6.2] }, { spots: { 5: [1.5, 2], 3: [-2.6, 5.6], 1: [2.2, 6.2] }, passer: 1, passAt: [1.6, 6.3], setter: 5, hitter: 3, ...LEFT }),
  few('twoEach', [1, 5], { 4: [0, -2], 1: [0.4, -6] }, { spots: { 5: [2, 4.8], 1: [-2, 5.6] }, passer: 1, passAt: [-2.2, 5.6], setter: 5, setAt: [0.6, 1.8], lift: 1.75, hitter: 1, ...LEFT, from: [-3.4, 4.2] }, { hud: [[0, ''], [2.2, 'touch1'], [3.95, 'touch2'], [5.33, 'touch3']] }),
  (() => {
    // The setter catches the pass, holds it, then throws it up.
    const s = few('catchSet', [1, 5, 3, 0], { 4: [0, -2], 1: [0, -7.2], 2: [2.8, -5], 0: [-2.8, -5] }, { spots: { 5: [1.6, 1.8], 3: [-3.2, 4.6], 0: [3.2, 4.6], 1: [0, 7] }, passer: 1, setter: 5, lift: 3.2, hitter: 3, ...LEFT }, { hud: [[0, ''], [3.6, 'catch']], glow: () => [5] });
    const got = 3.6; const go = 5.4;
    return { ...s, home: s.home.map((q, i) => (i === 5 ? { ...q, face: undefined, turned: SETTER, moves: [slide(SET_AT, 1.2, 2.7)], keys: [[0, 'ready'], [2.9, 'ready'], [got, 'carry'], ...throwAt(go), [go + 1.2, 'ready']] as Key[] } : q)),
      ball: s.ball.flatMap((e): BallEvent[] => (Math.abs(e.t - go) < 0.01 ? [{ t: got, held: { team: 'home', player: 5 } }, ...thrown(SET_AT, go, 1, SETTER)] : Math.abs(e.t - go - SET_HOLD) < 0.01 ? [] : [e])) };
  })(),
];

// ---- the other ten players ----
// Nobody stands and watches: whoever has nothing to do slides a little with
// the ball after each touch, and the small hops are not all at the same instant.
const flowed = new WeakMap<Script[], Script[]>();
function alive(s: Step): Step {
  const own = (team: number, i: number) => Math.sin(i * 12.9 + team * 4.1);
  const hop = (team: number) => (p: Script, i: number): Script => (p.jumps?.some(([, h]) => h < 0.05) ? { ...p, jumps: p.jumps.map(([t, h]) => (h < 0.05 ? [t + 0.07 * own(team, i), h] as const : [t, h] as const)) } : p);
  const old = flowed.get(s.home); if (old) return { ...s, home: old, away: flowed.get(s.away)! };
  const all = [s.home.map(hop(0)), s.away.map(hop(1))];
  const hits = touches(s); const quiet = s.pads || s.links || hits.length < 2;
  if (!quiet) all.forEach((side, team) => side.forEach((p, i) => {
    if (p.moves?.length || p.keys?.some(([, k]) => k === 'carry')) return;
    const moves: Move[] = [];
    hits.forEach((h, n) => {
      const next = s.ball.find((e) => e.t > h.t + 0.2); if (!next || 'held' in next) return;
      const to = 'fly' in next ? next.fly : next.roll; const from = h.t + 0.12 + 0.08 * (1 + own(team, i + n)); const till = from + 0.6;
      if (moves.some((m) => m.to > from - 0.05) || p.jumps?.some(([t]) => t > from - 0.25 && t < till + 0.25)) return;
      const lean = (v: number, k: number, most: number) => Math.max(-most, Math.min(most, v * k));
      moves.push({ from, to: till, shuffle: true, at: [p.start[0] + lean(to[0] - p.start[0], 0.13, 0.4) + 0.06 * own(team, i * 3 + n), p.start[1] + lean(to[2] - p.start[1], 0.05, 0.3)] });
    });
    if (!moves.length) return; const moved = { ...p, moves }; const end = s.ball[s.ball.length - 1].t + 1;
    for (let t = 0; t < end; t += 0.1) { const a = place(moved, t); if (all.some((q, g) => q.some((o, j) => { if (g === team && j === i) return false; const b = place(o, t); return Math.hypot(a.x - b.x, a.z - b.z) < 1; }))) return; }
    side[i] = moved;
  }));
  flowed.set(s.home, all[0]); flowed.set(s.away, all[1]); return { ...s, home: all[0], away: all[1] };
}
const lively = (l: Lesson): Lesson => ({ ...l, steps: l.id === 'rotation' || l.id === 'order' ? l.steps : l.steps.map((s, i) => (s.cut && (l.steps[i + 1]?.cut ?? true) ? alive(s) : s)) });

// ---- who is who ----
// Every player carries their position. Where jobs matter it is the job, which
// stays with them; otherwise the spot, with the setter named. None in drills.
const SPOTS = new Set(['rotation', 'first', 'points', 'styles', 'order', 'receive', 'mistakes', 'rules']); const NONE = new Set(['warmup', 'practice', 'fewer']);
const BY_JOB = new Set(['s51back', 's51front', 'three', 'hidden']);
const JOBS_FRONT = ['outside', 'middle', 'opposite', 'outside', 'middle', 'setter']; // when the setter starts in spot 2
const SETS_FIRST = new Set(['jobs', 'pairs', 'switch', 'helpSet', 'oppBlock', 'oppSet']);
function named(l: Lesson, s: Step): Step {
  if (NONE.has(l.id)) return s;
  const setter = SETS_FIRST.has(s.id) ? 0 : s.home.findIndex((p) => p.face === SETTER);
  if (!SPOTS.has(l.id) || BY_JOB.has(s.id)) { const list = setter === 0 ? JOBS : JOBS_FRONT; return { ...s, names: (_t, i) => list[i] }; }
  const own = s.names; return { ...s, names: (t, i) => own?.(t, i) ?? (!own && i === setter && l.id !== 'rotation' && l.id !== 'points' ? 'setter' : `spot${zoneOf(i, s.rotations(t))}`) };
}

const ALL: Lesson[] = [
  { id: 'rotation', zones: true, steps: ROTATION },
  { id: 'rally', zones: false, steps: RALLY_STEPS },
  { id: 'first', zones: false, steps: FIRST },
  { id: 'warmup', zones: false, steps: WARMUP },
  { id: 'points', zones: false, steps: POINTS },
  { id: 'fewer', zones: false, steps: FEWER },
  { id: 'positions', zones: false, steps: POSITIONS },
  { id: 'styles', zones: false, steps: STYLES },
  { id: 'order', zones: false, steps: ORDER },
  { id: 'receive', zones: false, steps: RECEIVE },
  { id: 'defence', zones: false, steps: DEFENCE },
  { id: 'turn', zones: false, steps: TURN },
  { id: 'talk', zones: false, steps: TALK },
  { id: 'playSetter', zones: false, steps: PLAY_SETTER },
  { id: 'playOutside', zones: false, steps: PLAY_OUTSIDE },
  { id: 'playMiddle', zones: false, steps: PLAY_MIDDLE },
  { id: 'playOpposite', zones: false, steps: PLAY_OPPOSITE },
  { id: 'skills', zones: false, steps: SKILLS },
  { id: 'saves', zones: false, steps: SAVES },
  { id: 'practice', zones: false, steps: PRACTICE },
  { id: 'serving', zones: false, steps: SERVING },
  { id: 'setting', zones: false, steps: SETTING },
  { id: 'attacks', zones: false, steps: ATTACKS },
  { id: 'blocking', zones: false, steps: BLOCKING },
  { id: 'mistakes', zones: false, steps: MISTAKES },
  { id: 'rules', zones: false, steps: RULES },
];
export const LESSONS: Lesson[] = ALL.map(lively).map((l) => ({ ...l, steps: l.steps.map((s) => named(l, s)) }));
export const GROUPS = [
  { id: 'start', lessons: ['rotation', 'rally', 'first', 'warmup', 'points', 'fewer'] },
  { id: 'team', lessons: ['positions', 'styles', 'order', 'receive', 'defence', 'turn', 'talk'] },
  { id: 'role', lessons: ['playSetter', 'playOutside', 'playMiddle', 'playOpposite'] },
  { id: 'better', lessons: ['skills', 'practice', 'saves', 'serving', 'setting', 'attacks', 'blocking', 'mistakes', 'rules'] },
] as const;
