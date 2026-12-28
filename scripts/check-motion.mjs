// node scripts/check-motion.mjs — looks for movement no body would make, in
// every player and every frame of the Learn lessons. Prints the worst of each.
import * as THREE from 'three';
import { Human } from '../src/lib/learn/human.ts';
import { LESSONS } from '../src/lib/learn/lessons.ts';
import { samplePlayer, sampleBall } from '../src/lib/learn/choreo.ts';
const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
const fig = new Human(geo, new THREE.MeshBasicMaterial(), geo, new THREE.MeshBasicMaterial());
const DT = 1 / 60; const found = new Map();
const flag = (kind, where, t, v) => { const k = `${kind} | ${where}`; const o = found.get(k); if (!o) found.set(k, { n: 1, from: t, to: t, worst: v }); else { o.n++; o.to = t; if (Math.abs(v) > Math.abs(o.worst)) o.worst = v; } };
const at = (n) => fig.b[n].getWorldPosition(new THREE.Vector3());
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
for (const { id, steps } of LESSONS) for (const s of steps) {
  const raw = { ...s, warp: undefined }; const a = s.warp ? s.warp(0) : 0; const b = s.warp ? s.warp(s.duration) : s.duration;
  for (const team of ['home', 'away']) for (let i = 0; i < 6; i++) {
    const w = `${id}/${s.id} ${team}${i}`; let was = null; let up = 0; let palms0 = null;
    for (let t = a; t <= b; t += DT) {
      const p = samplePlayer(raw, team, i, t); const ball = new THREE.Vector3(...sampleBall(raw, t)); fig.apply(p, ball, true); fig.root.updateMatrixWorld(true);
      const hip = at('pelvis'); const local = (n) => fig.b.pelvis.worldToLocal(at(n));
      const f = [at('footL'), at('footR')]; const knee = [at('shinL'), at('shinR')];
      up = p.jump === 0 && p.feet.every((q) => q.y > 0.015) ? up + DT : 0; if (up > 0.12) flag('floating', w, t, up);
      const gap = Math.hypot(f[0].x - f[1].x, f[0].z - f[1].z); if (gap > 1.2) flag('split legs', w, t, gap);
      if (process.env.WHO === w && palms0) console.log(t.toFixed(2), 'hipY', hip.y.toFixed(2), 'jump', p.jump.toFixed(2), 'R hand', fig.palm('R').distanceTo(palms0[1]) / DT | 0, 'yaw', p.yaw.toFixed(2));
      palms0 = [fig.palm('L'), fig.palm('R')];
      const kl = local('shinL').x, kr = local('shinR').x; if (kl > kr - 0.02) flag('knees cross', w, t, kl - kr); if (kr - kl > 0.8) flag('knees wide', w, t, kr - kl);
      if (p.jump === 0) for (const k of [0, 1]) { const off = wrap(p.feet[k].yaw - p.yaw - p.pose[16]); if (Math.abs(off) > 1.3) flag('foot twisted', w, t, off); }
      if (hip.y - p.jump < 0.65) flag('hips low', w, t, hip.y);
      const palms = ['L', 'R'].map((k) => fig.palm(k)); const joints = [...knee, ...f, ...palms];
      if (was) {
        const v = (hip.y - was.hip.y) / DT; const vx = Math.hypot(hip.x - was.hip.x, hip.z - was.hip.z) / DT;
        if (vx > 4.6) flag('body too fast', w, t, vx);
        if (was.v !== undefined && Math.abs(v - was.v) / DT > 115 && !(p.jump > 0) === !(was.jump > 0)) flag('hips jerk', w, t, (v - was.v) / DT);
        joints.forEach((q, n) => { const sp = q.distanceTo(was.joints[n]) / DT; const max = n < 2 ? 11 : n < 4 ? 14 : 25; if (sp > max) flag(['knee', 'knee', 'foot', 'foot', 'hand', 'hand'][n] + ' too fast', w, t, sp); });
        const turn = Math.abs(wrap(p.yaw - was.yaw)) / DT; if (turn > 9) flag('spins', w, t, turn);
        was = { hip, v, joints, yaw: p.yaw, jump: p.jump };
      } else was = { hip, joints, yaw: p.yaw, jump: p.jump };
      const mid = at('chest'); mid.y += 0.2; if (ball.distanceTo(mid) < 0.24 || ball.distanceTo(at('head').setY(at('head').y + 0.2)) < 0.2) flag('ball inside body', w, t, ball.distanceTo(mid));
      if (hip.distanceTo(ball) < 6 && ball.y > 0.5) { const face = Math.abs(wrap(Math.atan2(-(ball.x - p.x), -(ball.z - p.z)) - p.yaw)); if (face > 2.3 && !/block|spike|serve/.test(s.id) && Math.hypot(ball.x - p.x, ball.z - p.z) > 0.6) flag('back to the ball', w, t, face); }
    }
  }
}
// A glance away is fine; turning your back for a third of a second is not.
const list = [...found].filter(([k, o]) => !k.startsWith('back') || o.n > 20).sort(); for (const [k, o] of list) console.log(k.padEnd(48), `${o.from.toFixed(2)}-${o.to.toFixed(2)}`, `x${o.n}`, 'worst', o.worst.toFixed(2));
console.log(list.length ? `${list.length} to look at` : 'NOTHING ODD'); process.exit(list.length ? 1 : 0);
