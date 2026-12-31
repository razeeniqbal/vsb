// The Learn lessons as pure data and maths: where every player and the ball
// are at time `t` of a step. No three.js here, so scripts/test-learn.mjs can
// check the volleyball (clockwise order, ball over the net, no jumps between
// steps). Metres; x across the court, z from the net (0) to our end line (9).
// We are at z > 0 facing -z; the other team mirrors us.

import { JUMP_TOSS, SERVE_STEP, SET_HOLD, TOSS, blockAt, cheerAt, jumpServe, lerp, passAt, place, sampleScript, serve, setAt, smooth, spike, splitStep, throwAt, type Grip, type Key, type PlayerState, type Script, type XZ } from './motion.ts';
export type { PlayerState } from './motion.ts';

export const COURT = { half: 9, width: 9, attack: 3, net: 2.35 } as const;
export const BALL_R = 0.105;

export type Zone = 1 | 2 | 3 | 4 | 5 | 6;
export type P3 = readonly [number, number, number];

export const ZONE_POS: Record<Zone, XZ> = {
  1: [3, 6.8], 2: [3, 2], 3: [0, 2], 4: [-3, 2], 5: [-3, 6.8], 6: [0, 6.8],
};
// The way players travel: 2 → 1 → 6 → 5 → 4 → 3 → 2 (clockwise from above).
export const PATH: readonly Zone[] = [1, 6, 5, 4, 3, 2];
export const zoneOf = (player: number, rotations: number): Zone => PATH[(player + rotations) % 6];

// ---- scripts ----
export type BallEvent =
  | { t: number; fly: P3 }                     // leaves here in free flight to the next event
  | { t: number; roll: P3 }                    // straight line to the next event
  | { t: number; held: { team: Team; player: number } };
export type Team = 'home' | 'away';

export interface Shot { x: number; z: number; near: number } // near: 1 = our whole half, smaller = closer
export const WIDE: Shot = { x: 0, z: 3.6, near: 1 };
export const shot = (x: number, z: number, near: number) => () => ({ x, z, near });

export interface Step {
  id: string;
  duration: number;
  rotations: (t: number) => number;            // completed rotations at t
  arrows: (t: number) => number;               // 0..1 visibility of the floor arrows
  litZone?: (t: number) => Zone | null;
  // Which of our players is lit orange. Left out where the viewer chooses.
  focus?: (t: number) => number | null;
  glow?: (t: number) => number[];              // more of our players in orange
  tags?: (t: number, player: number) => string | null; // a word above the head, when they call
  names?: (t: number, player: number) => string | null; // their position, at their feet
  pads?: boolean;                              // show the numbered spots
  links?: { a: number; b: number; good?: (t: number) => boolean }[]; // lines on the floor between our players
  hud?: readonly (readonly [number, string])[];  // [from, label key], '' for none
  marks?: readonly { from: number; to: number; at: P3; good: boolean }[];
  cam?: (t: number) => Shot;                   // what the camera centres on, and how close
  warp?: (t: number) => number;                // slow motion: step time → scripted time
  cut?: boolean;                               // a new situation, not a continuation
  home: Script[];
  away: Script[];
  ball: BallEvent[];
}

export const homeBase = (player: number, rotations: number): XZ => ZONE_POS[zoneOf(player, rotations)];
export const awayBase = (player: number): XZ => { const [x, z] = ZONE_POS[PATH[player]]; return [-x, -z]; };
const SIX = [0, 1, 2, 3, 4, 5];
export const homeTeam = (rotations: number, over: (player: number, zone: Zone) => Partial<Script> = () => ({})): Script[] =>
  SIX.map((r) => ({ start: homeBase(r, rotations), ...over(r, zoneOf(r, rotations)) }));
export const awayTeam = (over: Record<number, Partial<Script>> = {}, all: Partial<Script> = {}): Script[] =>
  SIX.map((r) => ({ start: awayBase(r), ...all, ...over[r] }));

export const SERVE_SPOT: XZ = [3, 10];
const AWAY_SERVE_SPOT: XZ = [-3, -12.4]; // room for a jump serve
const AWAY_SERVE_HIT: XZ = [-3, -9.1];
// Where the ball meets a player standing at `p` (our side faces -z).
const contact = (p: XZ, dx: number, y: number, forward: number, side: 1 | -1 = 1): P3 => [p[0] + dx * side, y, p[1] - forward * side];

// Where the hands are at contact, from the body positions in motion.ts:
// [across, height, in front]. The test measures the figure's hands against these.
const AT = {
  hold: [0, 1.2, 0.5], ready: [0.09, 1.5, 0.75], dip: [0.09, 1.31, 0.71], toss: [0.03, 2.06, 0.71], serve: [0.07, 2.24, 0.47],
  pass: [0, 1.22, 0.47], setIn: [0, 2, 0.47], setOut: [0, 2.16, 0.46], spike: [-0.04, 3.11, 0.4], jumpDip: [0, 0.95, 0.5], jumpToss: [0.2, 2.29, 0.34],
  floatDip: [0, 0.95, 0.6], floatToss: [0, 1.6, 0.6], floatHit: [0.05, 2.5, 0.4],
  underHold: [0.18, 1.15, 0.5], under: [0.08, 1.04, 0.58],
} as const;
export const hand = (p: XZ, k: keyof typeof AT, side: 1 | -1 = 1, face = 0): P3 => {
  const [x, y, f] = AT[k]; const c = Math.cos(face); const s = Math.sin(face);
  return contact(p, x * c - f * s, y, f * c + x * s, side);
};
export const tossed = (spot: XZ, t: number, side: 1 | -1 = 1): BallEvent[] => [
  { t: t - 1.7, roll: hand(spot, 'hold', side) }, { t: t - 1.25, roll: hand(spot, 'ready', side) }, { t: t - 1.05, roll: hand(spot, 'dip', side) }, { t: t - TOSS, fly: hand(spot, 'toss', side) },
  { t, fly: hand([spot[0], spot[1] - SERVE_STEP * side], 'serve', side) },
];
// Underhand: held low in front, then hit from underneath.
export const lifted = (spot: XZ, t: number): BallEvent[] => [
  { t: t - 1.6, roll: hand(spot, 'hold') }, { t: t - 1.05, roll: hand(spot, 'underHold') }, { t: t - 0.5, roll: hand(spot, 'underHold') },
  { t, fly: hand([spot[0], spot[1] - SERVE_STEP], 'under') },
];
const up = ([x, y, z]: P3, by: number): P3 => [x, y + by, z];
export const setBall = (p: XZ, t: number, side: 1 | -1 = 1, jump = 0, face = 0): BallEvent[] => [
  { t, roll: up(hand(p, 'setIn', side, face), jump) }, { t: t + SET_HOLD, fly: up(hand(p, 'setOut', side, face), jump && jump - 4.9 * SET_HOLD ** 2) },
];
export const JUMP_SET = 0.32;
export const thrown = (p: XZ, t: number, side: 1 | -1 = 1, face = 0): BallEvent[] => [{ t: t - 0.45, roll: hand(p, 'hold', side, face) }, ...setBall(p, t, side, 0, face)];
export const SETTER = 1.15; // a setter turns side-on to the net, towards the hitter

export const stay = (r: number) => () => r;
export const none = () => 0;
export const window01 = (a: number, b: number) => (t: number) => smooth((t - a) / 0.4) * (1 - smooth((t - b) / 0.4));

export const PASS_AT: XZ = [0, 6.9];
export const SET_AT: XZ = [1.3, 1.0];
export const SPIKE_AT: XZ = [-3, 1.15];
export const RUN_FROM: XZ = [-3.9, 4];

// Our server is at (3, 9.75) and scores. The ball bounces to `catcher`.
export const ourServe = (hit: number, lands: P3, flight: number, catchT: number, catcher: number): BallEvent[] => [
  { t: 0, held: { team: 'home', player: 5 } },
  ...tossed(SERVE_SPOT, hit),
  { t: hit + flight, fly: lands },
  { t: catchT, held: { team: 'away', player: catcher } },
];

const LAP = { first: 0.8, each: 2.8, walk: 2.3 };

const RALLY_SERVE = 2.4; // when the other team hits the serve

export const ROTATION: Step[] = [
  {
    id: 'spots', duration: 7, rotations: stay(0), arrows: none,
    litZone: (t) => (t > 0.6 && t < 6 ? (Math.min(6, Math.floor((t - 0.6) / 0.9) + 1) as Zone) : null),
    home: homeTeam(0, (_r, zone) => {
      const at = 0.6 + (zone - 1) * 0.9;
      return { keys: [[0, 'stand'], [at, 'stand'], [at + 0.25, 'wave'], [at + 0.75, 'wave'], [at + 1.1, 'stand']] };
    }),
    away: awayTeam({ 0: { start: AWAY_SERVE_SPOT, keys: [[0, 'carry']] } }, { keys: [[0, 'stand']] }),
    ball: [{ t: 0, held: { team: 'away', player: 0 } }],
  },
  {
    id: 'rally', duration: 9.2, rotations: stay(0), arrows: none,
    home: homeTeam(0, (r) => {
      const cheer: Key[] = cheerAt(6.6);
      const hop = [splitStep(RALLY_SERVE), [7.1, 0.22], [7.65, 0.22]] as const;
      if (r === 1) return { moves: [{ from: 2.5, to: 2.95, at: PASS_AT, shuffle: true }, { from: 7.9, to: 8.7, at: homeBase(1, 0), shuffle: true }], keys: [[0, 'stand'], [0.9, 'ready'], ...passAt(3.3), ...cheer], jumps: [...hop] };
      if (r === 5) return { face: SETTER, moves: [{ from: 2.5, to: 3.85, at: SET_AT, shuffle: true, stagger: 0.2 }, { from: 7.95, to: 9.15, at: homeBase(5, 0), shuffle: true }], keys: [[0, 'stand'], [0.9, 'ready'], ...setAt(4.6), ...cheer], jumps: [...hop, [4.6, JUMP_SET]] };
      if (r === 3) {
        const hit = spike(5.95, RUN_FROM, SPIKE_AT, 1);
        return {
          moves: [{ from: 2.55, to: 4.05, at: RUN_FROM, shuffle: true }, ...hit.moves, { from: 7.95, to: 9, at: homeBase(3, 0), shuffle: true }],
          keys: [[0, 'stand'], [0.9, 'ready'], ...hit.keys.slice(0, -1), ...cheerAt(6.8, 1.1)], jumps: [splitStep(RALLY_SERVE), ...hit.jumps, [7.3, 0.22], [7.75, 0.22]],
        };
      }
      return { keys: [[0, 'stand'], [0.9, 'ready'], ...cheer], jumps: [...hop] };
    }),
    away: awayTeam({
      0: (() => {
        const hit = jumpServe(RALLY_SERVE, AWAY_SERVE_SPOT, AWAY_SERVE_HIT, -1);
        return { start: AWAY_SERVE_SPOT, moves: [...hit.moves, { from: 3.1, to: 4.4, at: awayBase(0) }], keys: [...hit.keys.slice(0, -1), [3.5, 'ready'], [5, 'ready'], [5.6, 'dig'], [6.4, 'dig'], [7.1, 'slump'], [8.6, 'stand']], jumps: [...hit.jumps, splitStep(5.95)] };
      })(),
      // The two nearest defenders go for the ball and just miss it.
      1: { moves: [{ from: 6, to: 6.45, at: [0.55, -6.2], shuffle: true }, { from: 7.6, to: 8.5, at: awayBase(1), shuffle: true }] },
      2: { moves: [{ from: 6, to: 6.45, at: [2.5, -6.2], shuffle: true }, { from: 7.6, to: 8.5, at: awayBase(2), shuffle: true }] },
      // One blocker takes the line, so the spike goes across court.
      5: { moves: [{ from: 4.6, to: 5.45, at: [-3.75, -0.6], shuffle: true }, { from: 7.5, to: 8.6, at: awayBase(5), shuffle: true }], keys: [[0, 'stand'], [1.6, 'netReady'], ...blockAt(6).keys, [7.5, 'slump'], [8.6, 'stand']], jumps: blockAt(6).jumps },
    }, { keys: [[0, 'stand'], [1.6, 'ready'], [5, 'ready'], [5.6, 'dig'], [6.5, 'dig'], [7.1, 'slump'], [8.6, 'stand']], jumps: [splitStep(5.95)] }),
    ball: [
      { t: 0, held: { team: 'away', player: 0 } },
      { t: RALLY_SERVE - 2.3, roll: hand(AWAY_SERVE_SPOT, 'hold', -1) }, { t: RALLY_SERVE - 1.95, roll: hand(AWAY_SERVE_SPOT, 'jumpDip', -1) },
      { t: RALLY_SERVE - JUMP_TOSS, fly: hand(AWAY_SERVE_SPOT, 'jumpToss', -1) }, { t: RALLY_SERVE, fly: hand(AWAY_SERVE_HIT, 'spike', -1) },
      { t: 3.3, fly: hand(PASS_AT, 'pass') },
      ...setBall(SET_AT, 4.6, 1, JUMP_SET, SETTER),
      { t: 5.95, fly: hand(SPIKE_AT, 'spike') },
      { t: 6.5, fly: [1.5, BALL_R, -5.2] },
      { t: 7.2, fly: [3.7, BALL_R, -8.6] },
      { t: 7.6, roll: [4.5, BALL_R, -9.6] },
      { t: 8.6, roll: [5, BALL_R, -10.2] },
    ],
  },
  {
    id: 'rotate', duration: 7, rotations: (t) => (t >= 3.6 ? 1 : 0), arrows: window01(0.3, 4.6),
    home: homeTeam(0, (r) => ({
      moves: [{ from: 1.3, to: 3.6, at: homeBase(r, 1) }],
      keys: r === 5 ? [[0, 'stand'], [4.5, 'stand'], [5.1, 'pickup'], [5.3, 'pickup'], [5.9, 'carry']] : [[0, 'stand']],
    })),
    away: awayTeam({}, { keys: [[0, 'stand']] }),
    // Rolled back along the sideline to the new server.
    ball: [
      { t: 0, roll: [5, BALL_R, -10.2] },
      { t: 1, roll: [5, BALL_R, -9.4] },
      { t: 4.6, roll: [4.9, BALL_R, 5.4] },
      { t: 5.1, roll: [3, BALL_R + 0.1, 6.15] },
      { t: 5.9, held: { team: 'home', player: 5 } },
    ],
  },
  {
    id: 'server', duration: 9.2, rotations: stay(1), arrows: none,
    home: homeTeam(1, (r) => (r === 5
      ? { moves: [{ from: 0.2, to: 1.55, at: SERVE_SPOT }, ...serve(4, SERVE_SPOT, 1).moves, { from: 5.5, to: 6.3, at: SERVE_SPOT, shuffle: true }], keys: [[0, 'carry'], ...serve(4, SERVE_SPOT, 1).keys, [7.5, 'stand'], [8, 'carry']] }
      : { keys: [[0, 'stand'], [2.2, 'ready'], ...cheerAt(5.5)], jumps: [[6, 0.2]] })),
    away: awayTeam({ 0: { keys: [[0, 'stand'], [2.2, 'ready'], [5.5, 'ready'], [5.9, 'carry'], ...throwAt(6.8)] } },
      { keys: [[0, 'stand'], [2.2, 'ready'], [5.5, 'ready'], [6.1, 'slump'], [7.6, 'stand']] }),
    ball: [
      ...ourServe(4, [-1.5, BALL_R, -5.2], 1.4, 6, 0),
      ...thrown(awayBase(0), 6.8, -1),
      { t: 8.3, held: { team: 'home', player: 5 } },
    ],
  },
  {
    id: 'stay', duration: 8, rotations: stay(1), arrows: none,
    home: homeTeam(1, (r) => (r === 5
      ? { start: SERVE_SPOT, moves: [...serve(2.4, SERVE_SPOT, 1).moves, { from: 5.2, to: 6.9, at: homeBase(5, 1) }], keys: [[0, 'carry'], ...serve(2.4, SERVE_SPOT, 1).keys] }
      : { keys: [[0, 'stand'], [1.2, 'ready'], ...cheerAt(3.9)], jumps: [[4.4, 0.2]] })),
    away: awayTeam({ 1: { moves: [{ from: 2.9, to: 4.1, at: [1.0, -7.2], shuffle: true }, { from: 6, to: 7.2, at: awayBase(1), shuffle: true }], keys: [[0, 'stand'], [1.2, 'ready'], [4, 'ready'], [4.4, 'carry']] } },
      { keys: [[0, 'stand'], [1.2, 'ready'], [3.9, 'ready'], [4.5, 'slump'], [6, 'stand']] }),
    ball: ourServe(2.4, [1.35, BALL_R, -5], 1.4, 4.5, 1),
  },
  {
    id: 'lap', duration: LAP.first + LAP.each * 6 + 1,
    rotations: (t) => 1 + Math.min(6, Math.max(0, Math.floor((t - LAP.first - LAP.walk) / LAP.each) + 1)),
    arrows: (t) => smooth(t / 0.6),
    home: homeTeam(1, (r) => ({
      moves: SIX.map((k) => ({ from: LAP.first + k * LAP.each, to: LAP.first + k * LAP.each + LAP.walk, at: homeBase(r, k + 2) })),
      keys: [[0, 'stand']],
    })),
    away: awayTeam({ 1: { keys: [[0, 'carry']] } }, { keys: [[0, 'stand']] }),
    ball: [{ t: 0, held: { team: 'away', player: 1 } }],
  },
];

// ---- lesson 2: a rally, slowed down. The same rally as in the rotation
// lesson, one touch per step, then a block. ----
const RALLY = ROTATION[1];
const slice = (id: string, a: number, b: number, duration: number, extra: Partial<Step>): Step => ({
  ...RALLY, id, duration, warp: (t) => a + ((b - a) * Math.min(t, duration)) / duration, ...extra,
});

export const BLOCK_AT: Record<number, XZ> = { 5: [2.95, 0.6], 4: [2.1, 0.6] };
export const AWAY_SPIKE: XZ = [3, -1.5];
export const AWAY_RUN: XZ = [3.8, -4.3];
export const AWAY_SET: XZ = [-1, -1.3];

export const RALLY_STEPS: Step[] = [
  slice('serve', 0, 2.75, 6, { focus: () => null, hud: [[0, 'serve']], cam: (t) => (t < 5.4 ? { x: -1.8, z: -8.4, near: 0.72 } : { x: 0, z: 0, near: 1 }) }),
  slice('pass', 2.75, 3.8, 4.4, { focus: () => 1, hud: [[0, ''], [2.3, 'touch1']], cam: shot(0.3, 5, 0.6) }),
  slice('set', 3.8, 5.05, 4.8, { focus: () => 5, hud: [[0, 'touch1'], [3.05, 'touch2']], cam: shot(0.4, 2.2, 0.62) }),
  slice('spike', 5.05, 6.6, 5, { focus: () => 3, hud: [[0, 'touch2'], [2.9, 'touch3']], cam: shot(-1.8, 1.2, 0.62) }),
  slice('point', 6.6, 9.2, 4.6, { focus: () => null, hud: [[0, 'point']], cam: shot(0, 0, 1) }),
  {
    id: 'block', duration: 7, cut: true, rotations: stay(0), arrows: none, cam: shot(1.8, 0.2, 0.62),
    warp: (t) => (t < 1.8 ? t : t < 5 ? 1.8 + (t - 1.8) * 0.5 : 3.4 + (t - 5)),
    focus: (t) => (t > 1 && t < 6 ? 5 : null), hud: [[0, ''], [3.95, 'block']],
    home: homeTeam(0, (r) => {
      if (BLOCK_AT[r]) return { ...blockAt(2.93), moves: [{ from: r === 4 ? 0.95 : 1.25, to: 2.25, at: BLOCK_AT[r], shuffle: true }] };
      return { keys: [[0, 'ready'], [2, 'ready'], [2.5, 'dig'], [3.6, 'dig'], [4.4, 'ready']], jumps: [splitStep(2.75)] };
    }),
    away: awayTeam({
      5: { face: SETTER, start: AWAY_SET, keys: [[0, 'carry'], ...throwAt(1.2)] },
      3: { start: AWAY_RUN, ...spike(2.75, AWAY_RUN, AWAY_SPIKE, -1) },
    }, { keys: [[0, 'ready']] }),
    ball: [
      { t: 0, held: { team: 'away', player: 5 } },
      ...thrown(AWAY_SET, 1.2, -1, SETTER),
      { t: 2.75, fly: hand(AWAY_SPIKE, 'spike', -1) },
      { t: 2.95, fly: [2.86, 2.86, -0.08] },
      { t: 3.37, fly: [1.9, BALL_R, -2.5] },
      { t: 4, fly: [1.2, BALL_R, -5] },
      { t: 5.4, roll: [0.9, BALL_R, -6] },
    ],
  },
];

// ---- lesson 3: common mistakes ----
const SERVER_NEAR: XZ = [3, 9.5]; // stepping in from here puts the left foot on the line
const watching = awayTeam({}, { keys: [[0, 'ready']] });
const longServe = (lands: P3, on: readonly [number, number]): BallEvent[] => [
  { t: 0, held: { team: 'home', player: 0 } },
  ...tossed(SERVE_SPOT, 2),
  { t: 3.5, fly: lands },
  { t: 4.2, fly: [on[0], BALL_R, on[1]] },
  { t: 5.6, roll: [on[0] - 0.3, BALL_R, on[1] - 1.2] },
];
const server: Partial<Script> = { start: SERVE_SPOT, ...serve(2, SERVE_SPOT, 1) };
const FOUR_AT: XZ = [-0.2, 2.6];
const receive: BallEvent[] = [
  { t: 0, held: { team: 'away', player: 4 } },
  ...thrown([0, -2], 0.7, -1),
];
const thrower = awayTeam({ 4: { keys: [[0, 'carry'], ...throwAt(0.7), [1.8, 'ready']] } }, { keys: [[0, 'ready']] });

export const MISTAKES: Step[] = [
  {
    id: 'lineIn', duration: 6, cut: true, rotations: stay(0), arrows: none, cam: (t) => (t < 2.3 ? { x: 1, z: 6.5, near: 0.8 } : { x: -0.8, z: -7.6, near: 0.6 }), focus: () => null,
    hud: [[0, ''], [3.5, 'in']], marks: [{ from: 3.5, to: 6, at: [-1.2, 0, -8.97], good: true }],
    home: homeTeam(0, (r) => (r === 0 ? server : { keys: [[0, 'ready']] })), away: watching,
    ball: longServe([-1.2, BALL_R, -8.97], [-1.8, -11]),
  },
  {
    id: 'lineOut', duration: 6, cut: true, rotations: stay(0), arrows: none, cam: (t) => (t < 2.3 ? { x: 1, z: 6.5, near: 0.8 } : { x: -0.8, z: -7.6, near: 0.6 }), focus: () => null,
    hud: [[0, ''], [3.5, 'out']], marks: [{ from: 3.5, to: 6, at: [-2, 0, -9.7], good: false }],
    home: homeTeam(0, (r) => (r === 0 ? server : { keys: [[0, 'ready']] })), away: watching,
    ball: longServe([-2, BALL_R, -9.7], [-2.6, -11.6]),
  },
  {
    id: 'foot', duration: 6.2, cut: true, rotations: stay(0), arrows: none, cam: (t) => (t < 3.9 ? { x: 1.8, z: 8.2, near: 0.52 } : { x: 1.5, z: 6, near: 0.75 }), focus: () => 0,
    hud: [[0, ''], [2.9, 'fault']], marks: [{ from: 2.9, to: 6.2, at: [2.87, 0, 8.9], good: false }],
    home: homeTeam(0, (r) => (r === 0 ? { start: [3, 10.8], moves: [{ from: 0.2, to: 1.3, at: SERVER_NEAR }, ...serve(2.9, SERVER_NEAR, 1).moves], keys: [[0, 'carry'], ...serve(2.9, SERVER_NEAR, 1).keys] } : { keys: [[0, 'ready']] })), away: watching,
    ball: [
      { t: 0, held: { team: 'home', player: 0 } },
      ...tossed(SERVER_NEAR, 2.9),
      { t: 4.3, fly: [-1.5, BALL_R, -5.5] }, { t: 5, fly: [-2, BALL_R, -8] }, { t: 6.2, roll: [-2.2, BALL_R, -9] },
    ],
  },
  {
    id: 'net', duration: 6, cut: true, rotations: stay(0), arrows: none, cam: shot(-1.7, 1.3, 0.58), focus: () => 3,
    warp: (t) => (t < 1.8 ? t : t < 5 ? 1.8 + (t - 1.8) * 0.55 : 3.56 + (t - 5)),
    hud: [[0, ''], [4.2, 'fault']], marks: [{ from: 4.2, to: 6, at: [-3, 1.65, 0], good: false }],
    home: homeTeam(0, (r) => {
      if (r === 5) return { face: SETTER, start: SET_AT, keys: [[0, 'carry'], ...throwAt(1)] };
      if (r === 3) {
        const hit = spike(2.4, RUN_FROM, SPIKE_AT, 1);
        return { ...hit, start: RUN_FROM, moves: [...hit.moves, { from: 2.8, to: 3.15, at: [-2.95, 0.72], shuffle: true }], keys: [...hit.keys.slice(0, -2), [3.05, 'reach'], [3.9, 'reach'], [4.5, 'stand']] };
      }
      return { keys: [[0, 'ready']] };
    }), away: watching,
    ball: [
      { t: 0, held: { team: 'home', player: 5 } },
      ...thrown(SET_AT, 1, 1, SETTER),
      { t: 2.4, fly: hand(SPIKE_AT, 'spike') }, { t: 2.95, fly: [1.5, BALL_R, -5.2] }, { t: 3.6, fly: [3.2, BALL_R, -8] }, { t: 4.6, roll: [3.6, BALL_R, -8.8] },
    ],
  },
  {
    id: 'four', duration: 8.2, cut: true, rotations: stay(0), arrows: none, cam: shot(-0.5, 3.2, 0.78),
    focus: (t) => (t < 2.9 ? 1 : t < 4.1 ? 5 : t < 5.4 ? 4 : 3),
    hud: [[0, ''], [2.2, 'touch1'], [3.5, 'touch2'], [4.8, 'touch3'], [6.15, 'touch4']], marks: [{ from: 6.15, to: 8.2, at: [-3, 0, 1.1], good: false }],
    home: homeTeam(0, (r) => {
      if (r === 1) return { moves: [{ from: 0.8, to: 1.6, at: PASS_AT, shuffle: true }], keys: [[0, 'ready'], ...passAt(2.2)] };
      if (r === 5) return { face: SETTER, moves: [{ from: 1, to: 2.4, at: SET_AT, shuffle: true, stagger: 0.2 }], keys: [[0, 'ready'], ...setAt(3.5)] };
      if (r === 4) return { moves: [{ from: 3.5, to: 4.2, at: FOUR_AT, shuffle: true }], keys: [[0, 'ready'], ...passAt(4.8)] };
      if (r === 3) { const hit = spike(6.15, RUN_FROM, SPIKE_AT, 1); return { ...hit, moves: [{ from: 2.3, to: 4, at: RUN_FROM, shuffle: true }, ...hit.moves], keys: [[0, 'ready'], ...hit.keys] }; }
      return { keys: [[0, 'ready']] };
    }), away: thrower,
    ball: [
      ...receive,
      { t: 2.2, fly: hand(PASS_AT, 'pass') }, ...setBall(SET_AT, 3.5, 1, 0, SETTER),
      { t: 4.8, fly: hand(FOUR_AT, 'pass') }, { t: 6.15, fly: hand(SPIKE_AT, 'spike') },
      { t: 6.7, fly: [1.5, BALL_R, -5.2] }, { t: 7.4, fly: [3.2, BALL_R, -8] }, { t: 8.2, roll: [3.6, BALL_R, -8.8] },
    ],
  },
  {
    id: 'double', duration: 6.2, cut: true, rotations: stay(0), arrows: none, cam: shot(0.5, 5.2, 0.6), focus: () => 1,
    hud: [[0, ''], [2.2, 'touch1'], [3.5, 'fault']], marks: [{ from: 3.5, to: 6.2, at: [0, 0, 6.9], good: false }],
    home: homeTeam(0, (r) => (r === 1
      ? { moves: [{ from: 0.8, to: 1.6, at: PASS_AT, shuffle: true }], keys: [[0, 'ready'], ...passAt(2.2).slice(0, 5), ...setAt(3.5).slice(1)] }
      : { keys: [[0, 'ready']] })), away: thrower,
    ball: [
      ...receive,
      { t: 2.2, fly: hand(PASS_AT, 'pass') }, ...setBall(PASS_AT, 3.5),
      { t: 4.7, fly: [1.4, BALL_R, 4.2] }, { t: 5.2, fly: [2, BALL_R, 3.4] }, { t: 6.2, roll: [2.3, BALL_R, 3] },
    ],
  },
];

export interface Lesson { id: string; zones: boolean; steps: Step[] }
export const lengthOf = (l: Lesson) => l.steps.reduce((a, s) => a + s.duration, 0);
export const startOf = (l: Lesson, step: number) => l.steps.slice(0, step).reduce((a, s) => a + s.duration, 0);
export const hudAt = (s: Step, t: number) => { let k = ''; for (const [from, key] of s.hud ?? []) if (t >= from) k = key; return k; };

// ---- sampling ----
export function samplePlayer(step: Step, team: Team, player: number, time: number): PlayerState {
  return playerAt(step, team, player, step.warp ? step.warp(time) : time);
}

const bodyAt = (step: Step, team: Team, player: number, t: number): PlayerState =>
  sampleScript(step[team][player], t, (team === 'home' ? 0 : Math.PI) + (step[team][player].turned ?? 0), player * 1.7 + (team === 'away' ? 0.9 : 0), (at) => ballSpot(step, team, player, at));
const playerAt = (step: Step, team: Team, player: number, t: number): PlayerState => ({ ...bodyAt(step, team, player, t), grip: gripAt(step, team, player, t) });

// ---- hands on the ball ----
// Which hands each touch uses, from the position the player is in: [left, right].
const HANDS: Record<string, readonly [number, number]> = {
  passHit: [1, 1], lunge: [1, 1], oneArm: [0, 1], setIn: [1, 1], setOut: [1, 1], carry: [1, 1], jumpDip: [1, 1], strike: [0, 0.5], serveHit: [0, 1], floatDip: [1, 1], floatToss: [1, 1], floatHit: [0, 1], underHit: [0, 1], jumpToss: [0, 1],
  toss: [1, 0], serveReady: [1, 0], serveDip: [1, 0], underReady: [1, 0], underBack: [1, 0], block: [0.5, 0.5],
};
interface Hold { team: Team; player: number; hands: readonly [number, number]; arms: boolean }
const holds = new WeakMap<BallEvent[], (Hold | null)[]>();
function holdsOf(step: Step): (Hold | null)[] {
  const old = holds.get(step.ball); if (old) return old;
  const out = step.ball.map((e): Hold | null => {
    if ('held' in e) return { ...e.held, hands: [1, 1], arms: false };
    const at = 'fly' in e ? e.fly : e.roll; if (at[1] < 0.8) return null; let best: Hold | null = null; let near = 1.6;
    for (const team of ['home', 'away'] as const) step[team].forEach((s, player) => {
      const key = (s.keys ?? []).filter(([k, n]) => HANDS[n] && Math.abs(k - e.t) < (n === 'block' ? 0.25 : 0.06)).sort((a, b) => Math.abs(a[0] - e.t) - Math.abs(b[0] - e.t))[0]; if (!key) return;
      const p = place(s, e.t); const d = Math.hypot(p.x - at[0], p.z - at[2]); if (d < near) { near = d; best = { team, player, hands: HANDS[key[1]], arms: key[1] === 'passHit' || key[1] === 'lunge' }; }
    });
    return best;
  });
  holds.set(step.ball, out); return out;
}
export const LIFT = BALL_R * 0.45; // the ball is drawn a little large, so a little higher
function gripAt(step: Step, team: Team, player: number, t: number): Grip | undefined {
  const ev = step.ball; const list = holdsOf(step); let i = 0; while (i + 1 < ev.length && t >= ev[i + 1].t) i++;
  const mine = (h: Hold | null | undefined) => (h && h.team === team && h.player === player ? h : null);
  const here = mine(list[i]); const next = mine(list[i + 1]); if (!here && !next) return undefined;
  const make = (at: P3, L: number, R: number, arms: boolean): Grip => ({ at: [at[0], at[1] + LIFT, at[2]], L, R, arms });
  if (here && !('fly' in ev[i])) { // carried: the hands stay on it, changing over on the way
    const to = next ?? here; const k = ev[i + 1] && next ? smooth((t - ev[i].t) / (ev[i + 1].t - ev[i].t)) : 0;
    return make(ballAt(step, t), lerp(here.hands[0], to.hands[0], k), lerp(here.hands[1], to.hands[1], k), here.arms);
  }
  const after = here ? 1 - smooth((t - ev[i].t) / 0.08) : 0; const before = next ? 1 - smooth((ev[i + 1].t - t) / 0.16) : 0;
  const h = before > after ? next! : here ?? next!; const w = Math.max(before, after); if (w <= 0) return undefined;
  return make(ballAt(step, ev[before > after ? i + 1 : i].t), h.hands[0] * w, h.hands[1] * w, h.arms);
}

// How the ball has turned: one turn per flight, bounce or roll, in order.
export function ballTurns(step: Step, time: number): { axis: P3; angle: number }[] {
  const t = scripted(step, time); const ev = step.ball; const out: { axis: P3; angle: number }[] = [];
  for (let i = 0; i + 1 < ev.length && ev[i].t < t; i++) {
    const e = ev[i]; if ('held' in e) continue; const a = 'fly' in e ? e.fly : e.roll; const b = ballAt(step, ev[i + 1].t); const T = ev[i + 1].t - e.t;
    const dx = b[0] - a[0]; const dz = b[2] - a[2]; const far = Math.hypot(dx, dz); if (far < 0.05 || ('roll' in e && a[1] > 0.4)) continue;
    const speed = far / T; const s = Math.min(t, ev[i + 1].t) - e.t;
    // Rolling, bouncing on, a hard hit with topspin, or a soft touch that turns slowly backwards.
    const rate = 'roll' in e || a[1] < 0.4 ? speed / BALL_R : a[1] > 2.6 && speed > 7 ? 34 : a[1] > 2 && Math.abs(a[2]) > 8 ? 1.5 : -4;
    out.push({ axis: [dz / far, 0, -dx / far], angle: rate * s });
  }
  return out;
}

// Roughly where the ball is on the floor plan, for turning towards it. Null
// for whoever has it in their hands.
function ballSpot(step: Step, team: Team, player: number, t: number): XZ | null {
  const ev = step.ball; let i = 0; while (i + 1 < ev.length && t >= ev[i + 1].t) i++;
  const spot = (e: BallEvent): XZ => { if ('held' in e) { const p = place(step[e.held.team][e.held.player], Math.max(t, e.t)); return [p.x, p.z]; } const q = 'fly' in e ? e.fly : e.roll; return [q[0], q[2]]; };
  const e = ev[i]; if ('held' in e && e.held.team === team && e.held.player === player) return null;
  const a = spot(e); const next = ev[i + 1]; if ('held' in e || !next) return a;
  const b = spot(next); const k = Math.min(1, Math.max(0, (t - e.t) / (next.t - e.t))); return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
}

function heldAt(step: Step, h: { team: Team; player: number }, t: number): P3 {
  const r = bodyAt(step, h.team, h.player, t);
  const f = AT.hold[2];
  return [r.x - Math.sin(r.yaw) * f, AT.hold[1], r.z - Math.cos(r.yaw) * f];
}

export const scripted = (step: Step, time: number) => (step.warp ? step.warp(time) : time);
export const sampleBall = (step: Step, time: number): P3 => ballAt(step, scripted(step, time));

// When the ball in the air now was last touched (scripted time), or null when held or rolling.
export function flightFrom(step: Step, t: number): number | null {
  const e = step.ball.filter((x) => x.t <= t).pop(); return e && 'fly' in e ? e.t : null;
}
// Every hit of the ball: not bounces, and not the toss before a serve.
export const touches = (step: Step): { t: number; at: P3 }[] => step.ball.flatMap((e, i) => {
  const next = step.ball[i + 1]; if (!('fly' in e) || e.fly[1] < 0.3 || !next) return [];
  // Tossed and hit again behind the same end line.
  const toss = 'fly' in next && next.fly[1] > 1.8 && Math.abs(e.fly[2]) > 8.5 && Math.abs(next.fly[2]) > 8.5 && e.fly[2] * next.fly[2] > 0;
  return toss ? [] : [{ t: e.t, at: e.fly }];
});

export function ballAt(step: Step, t: number): P3 {
  const ev = step.ball;
  const at = (e: BallEvent): P3 => ('held' in e ? heldAt(step, e.held, e.t) : 'fly' in e ? e.fly : e.roll);
  let i = 0;
  while (i + 1 < ev.length && t >= ev[i + 1].t) i++;
  const e = ev[i];
  if ('held' in e) return heldAt(step, e.held, t);
  const next = ev[i + 1];
  if (!next) return at(e);
  const a = at(e); const b = at(next); const T = next.t - e.t; const s = t - e.t; const k = s / T;
  const y = 'fly' in e ? a[1] + ((b[1] - a[1]) / T + 4.9 * T) * s - 4.9 * s * s : lerp(a[1], b[1], k);
  return [lerp(a[0], b[0], k), y, lerp(a[2], b[2], k)];
}
