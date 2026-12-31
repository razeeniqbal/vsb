// node scripts/test-learn.mjs — checks the volleyball in the Learn lessons.
import { LESSONS } from '../src/lib/learn/lessons.ts';
import { touches as hits, ballAt, flightFrom, sampleBall, samplePlayer, zoneOf, ZONE_POS, COURT, BALL_R } from '../src/lib/learn/choreo.ts';
import * as THREE from 'three';
import { Human } from '../src/lib/learn/human.ts';
let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const next = { 2: 1, 1: 6, 6: 5, 5: 4, 4: 3, 3: 2 };
for (let r = 0; r < 6; r++) for (let n = 0; n < 6; n++) ok(zoneOf(r, n + 1) === next[zoneOf(r, n)], `rotation ${r}/${n}`);
const cross = Object.entries(next).reduce((a, [f, t]) => { const p = ZONE_POS[f], q = ZONE_POS[t]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
ok(cross > 0, 'clockwise seen from above (z points down the screen)');
for (const { id: lesson, steps: S } of LESSONS) for (const [n, s] of S.entries()) {
  const follows = S[n + 1] && !S[n + 1].cut;
  let prev = null, gap = 9, crossed = 0;
  for (let t = 0; t <= s.duration; t += 1 / 60) {
    const b = sampleBall(s, t);
    ok(b.every(Number.isFinite) && b[1] > BALL_R - 0.02, `${s.id} ball under floor ${t.toFixed(2)} ${b}`);
    if (prev) {
      ok(Math.hypot(b[0] - prev[0], b[1] - prev[1], b[2] - prev[2]) < 0.6, `${s.id} ball jumps at ${t.toFixed(2)}`);
      if (prev[2] * b[2] < 0 && b[1] > 0.3) { crossed++; ok(b[1] > COURT.net + BALL_R, `${s.id} ball into net at ${t.toFixed(2)} h=${b[1].toFixed(2)}`); }
    }
    prev = b;
    const at = ['home', 'away'].flatMap((k) => [0, 1, 2, 3, 4, 5].map((r) => samplePlayer(s, k, r, t)));
    at.forEach((p, i) => { ok(i < 6 ? p.z > 0.55 : p.z < -0.55, `${s.id} player ${i} crosses net`); ok(p.pose.every(Number.isFinite), 'NaN pose'); for (const q of at.slice(i + 1)) gap = Math.min(gap, Math.hypot(p.x - q.x, p.z - q.z)); });
  }
  ok(gap > 0.7, `${s.id} players collide ${gap.toFixed(2)}`);
  for (let r = 0; r < 6; r++) {
    const e = samplePlayer(s, 'home', r, s.duration), z = ZONE_POS[zoneOf(r, s.rotations(s.duration))];
    if (lesson === 'rotation' && (s.id !== 'server' || r !== 5)) ok(Math.hypot(e.x - z[0], e.z - z[1]) < 0.01, `${s.id} player ${r} not on its spot at the end`);
    if (follows) for (const k of ['home', 'away']) { const a = samplePlayer(s, k, r, s.duration), c = samplePlayer(S[n + 1], k, r, 0); ok(Math.hypot(a.x - c.x, a.z - c.z) < 0.01, `${s.id} -> next: ${k} ${r} jumps`); ok(Math.max(...a.pose.map((v, i) => Math.abs(v - c.pose[i]))) < 0.9, `${s.id} -> next: ${k} ${r} pose snaps`); }
  }
  if (follows) { const a = sampleBall(s, s.duration), c = sampleBall(S[n + 1], 0); ok(Math.hypot(...a.map((v, i) => v - c[i])) < 0.05, `${s.id} -> next: ball jumps`); }
  console.log(s.id, 'closest', gap.toFixed(2), 'net crossings', crossed);
}
// The point of the mistakes lesson: what is shown really is the mistake.
const M = Object.fromEntries(LESSONS.find((l) => l.id === 'mistakes').steps.map((s) => [s.id, s]));
const lands = (s) => { for (let t = 3; t < s.duration; t += 1 / 240) { const b = sampleBall(s, t); if (b[1] < BALL_R + 0.01) return b[2]; } };
ok(lands(M.lineIn) - BALL_R < -8.95 && lands(M.lineIn) + BALL_R > -9, 'in: touches the end line');
ok(lands(M.lineOut) + BALL_R < -9, 'out: clear of the end line');
const toe = (s, i, t) => Math.min(...samplePlayer(s, 'home', i, t).feet.map((f) => f.z - Math.cos(f.yaw) * 0.2));
ok(toe(M.foot, 0, 2.9) < 9, 'foot fault: on the line at contact');
ok(toe(LESSONS[0].steps[3], 5, 4) > 9, 'good serve: behind the line at contact');
{ // The jump server leaves the floor behind their own end line, and is in the air at the hit.
  const s = LESSONS[0].steps[1]; let last = null;
  for (let t = 1; t < 2.4; t += 1 / 120) { const q = samplePlayer(s, 'away', 0, t); if (q.jump > 0) break; last = q; }
  ok(Math.max(...last.feet.map((f) => f.z - Math.cos(f.yaw) * 0.2)) < -9, 'jump serve takes off behind the line');
  ok(samplePlayer(s, 'away', 0, 2.4).jump > 0.8, 'jump serve is hit in the air');
}
// Order before the serve: only the step about the fault may break it.
for (const { steps } of LESSONS) for (const s of steps) {
  if (!['wPass', 'mine', 'three', 'hidden', 'loose', 'overlap', 'goAnywhere'].includes(s.id)) continue;
  const t = { loose: 5, overlap: 3.3 }[s.id] ?? 1.8; const by = {};
  for (let i = 0; i < 6; i++) by[zoneOf(i, s.rotations(t))] = samplePlayer(s, 'home', i, t);
  const fine = [[4, 3], [3, 2], [5, 6], [6, 1]].every(([l, r]) => by[l].x < by[r].x) && [[4, 5], [3, 6], [2, 1]].every(([f, b]) => by[f].z < by[b].z);
  ok(fine === (s.id !== 'overlap'), `${s.id} order before the serve is ${fine}`);
}
{ // The back-row hitter leaves the floor behind the 3 m line.
  for (const [id, i] of [['backRow', 2], ['s51front', 2], ['oppBack', 2]]) {
    const s = LESSONS.flatMap((l) => l.steps).find((x) => x.id === id); let last = null, up = false;
    for (let t = 2.6; t < s.duration && !up; t += 1 / 120) { const q = samplePlayer(s, 'home', i, t); if (q.jump > 0) up = true; else last = q; }
    ok(up && Math.min(...last.feet.map((f) => f.z - Math.cos(f.yaw) * 0.2)) > 3, `${id} takes off behind the attack line`);
  }
}
// The figures themselves: hands meet the ball, planted feet stay put.
const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
const fig = new Human(geo, new THREE.MeshBasicMaterial(), geo, new THREE.MeshBasicMaterial());
const v = new THREE.Vector3(); let worstHand = 0, worstFoot = 0, lowest = 9, touches = 0;
for (const { steps } of LESSONS) for (const s of steps) {
  const raw = { ...s, warp: undefined }; const everyone = ['home', 'away'].flatMap((k) => s[k].map((_, i) => [k, i]));
  const pose = (k, i, t) => { const q = samplePlayer(raw, k, i, t); fig.apply(q, v.set(0, 2, 0), true); fig.root.updateMatrixWorld(true); return q; };
  for (const e of s.ball) {
    const at = e.fly ?? e.roll; if (!at || at[1] < 0.8 || (Math.abs(at[2]) < 0.02 && at[1] < 2.5)) continue; touches++; // the second is the net, not a hand
    let near = 9; const ball = new THREE.Vector3(...at);
    for (const [k, i] of everyone) { pose(k, i, e.t); for (const h of ['L', 'R']) near = Math.min(near, fig.palm(h).distanceTo(ball), fig.b[`hand${h}`].getWorldPosition(v).distanceTo(ball)); }
    worstHand = Math.max(worstHand, near); ok(near < 0.27, `${s.id} nobody's hand at the ball at ${e.t.toFixed(2)}: ${near.toFixed(2)}`);
  }
  const span = s.warp ? s.warp(s.duration) : s.duration; const from = s.warp ? s.warp(0) : 0;
  for (const [k, i] of everyone) for (let t = from; t < span; t += 1 / 20) {
    const q = pose(k, i, t); if (q.jump > 0) continue; lowest = Math.min(lowest, fig.b.pelvis.position.y);
    q.feet.forEach((f, n) => { if (f.y > 0) return; const toe = fig.b[`foot${n ? 'R' : 'L'}`].localToWorld(v.set(0, -0.09, -0.13)); const d = Math.hypot(toe.x - f.x + Math.sin(f.yaw) * 0.13, toe.y, toe.z - f.z + Math.cos(f.yaw) * 0.13); if (d > worstFoot) worstFoot = d; ok(d < 0.03, `${s.id} ${k} ${i} foot slides at ${t.toFixed(2)}: ${d.toFixed(2)}`); });
    ok(fig.b.pelvis.position.y > 0.5, `${s.id} ${k} ${i} sinks at ${t.toFixed(2)}: ${fig.b.pelvis.position.y.toFixed(2)}`);
  }
}
// At a serve, both the rows and the front/back pairs stand in rotation order (FIVB 7.4).
for (const l of LESSONS) for (const s of l.steps) {
  const first = hits(s)[0]; if (!first || Math.abs(first.at[2]) < 8.5 || ['warmup', 'practice'].includes(l.id) || s.id === 'overlap') continue;
  const ours = first.at[2] > 0; const at = {}; const t0 = s.warp ? [...Array(2000).keys()].map((k) => k / 200).find((t) => s.warp(t) >= first.t) ?? 0 : first.t;
  for (let i = 0; i < 6; i++) at[zoneOf(i, s.rotations(t0))] = samplePlayer(s, 'home', i, Math.max(0, t0 - 0.01));
  if (ours) continue; // the serving team is free
  for (const [a, b] of [[4, 3], [3, 2], [5, 6], [6, 1]]) ok(at[a].x < at[b].x, `${l.id}/${s.id} spot ${a} is not left of spot ${b} at the serve`);
  for (const [f, b] of [[4, 5], [3, 6], [2, 1]]) ok(at[f].z < at[b].z, `${l.id}/${s.id} spot ${f} is not in front of spot ${b} at the serve`);
}
// The ring drawn at each touch sits on the ball, and a serve is one touch, not two.
let rings = 0;
for (const l of LESSONS) for (const s of l.steps) {
  const list = hits(s); rings += list.length;
  for (const h of list) { const b = ballAt(s, h.t); ok(Math.hypot(b[0] - h.at[0], b[1] - h.at[1], b[2] - h.at[2]) < 0.01 && flightFrom(s, h.t) === h.t, `${s.id} ring off the ball at ${h.t}`); }
  ok(list.filter((h) => Math.abs(h.at[2]) > 8.5).length <= Math.max(1, s.ball.filter((e) => 'held' in e).length + 1), `${s.id} toss counted as a touch`);
}
console.log('touch rings', rings);
console.log('contacts', touches, 'furthest hand', worstHand.toFixed(2), 'worst foot slide', worstFoot.toFixed(3), 'lowest hips', lowest.toFixed(2));
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
