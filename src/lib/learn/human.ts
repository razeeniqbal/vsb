import * as THREE from 'three';
import { ANKLE, J, SHIN, THIGH, lerp, smooth, type Grip, type PlayerState } from './motion.ts';

// One player: an athletic figure about 1.94 m tall, facing -z. The skin comes
// from scripts/build-human.mjs; bone order, sizes and the A-pose angles here
// must match it. All twelve share the geometry.

const UPPER = 0.31; const FORE = 0.28;
const HIP = 1.015; const SPLAY = 0.85; const LEG = 0.1; const HIP_X = 0.098; const SHOULDER = [0.205, 0.43, 0.01] as const;
const BALL_OF_FOOT = 0.13; // ahead of the ankle; the heel lifts around it

const BONES = ['pelvis', 'chest', 'head', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'capL', 'capR', 'spine', 'fingersL', 'fingersR'];
const KNUCKLES = 0.062; // from the wrist
const BALL = 0.152; // as drawn

// The waist bends with the middle of the back rather than all at once, and the
// fingers have a joint of their own.
function soften(pos: Float32Array, joints: Uint8Array, weights: Uint8Array) {
  const at = (n: string) => BONES.indexOf(n); const give = (v: number, from: number, to: number, k: number) => {
    let own = -1; let spare = 0; for (let j = 0; j < 4; j++) { const w = weights[v * 4 + j]; if (w && joints[v * 4 + j] === from) own = j; if (w < weights[v * 4 + spare]) spare = j; }
    if (own < 0 || k <= 0) return; if (k > 0.98) { joints[v * 4 + own] = to; return; }
    const lost = weights[v * 4 + spare]; const w = weights[v * 4 + own]; if (own === spare) return;
    joints[v * 4 + spare] = to; weights[v * 4 + spare] = Math.round(w * k); weights[v * 4 + own] = w - Math.round(w * k) + lost;
  };
  for (let v = 0; v < pos.length / 3; v++) {
    const x = pos[v * 3]; const y = pos[v * 3 + 1] - HIP;
    if (y > 0 && y < 0.36) { give(v, at('chest'), at('spine'), 1 - smooth((y - 0.12) / 0.22)); give(v, at('pelvis'), at('spine'), smooth(y / 0.12) * 0.7); }
    const side = Math.sign(x); const along = (Math.abs(x) - SHOULDER[0]) * Math.sin(SPLAY) - (y - 0.53) * Math.cos(SPLAY) - UPPER - FORE;
    if (along > 0.04) give(v, at(side < 0 ? 'handL' : 'handR'), at(side < 0 ? 'fingersL' : 'fingersR'), smooth((along - KNUCKLES + 0.012) / 0.024));
  }
}

// Even out the light across the muscles, so close up they read as skin, not facets.
function polish(normals: Float32Array, index: Uint16Array) {
  for (let n = 0; n < 5; n++) {
    const sum = Float32Array.from(normals);
    for (let i = 0; i < index.length; i += 3) for (let a = 0; a < 3; a++) for (let b = 1; b < 3; b++) for (let k = 0; k < 3; k++) sum[index[i + a] * 3 + k] += normals[index[i + ((a + b) % 3)] * 3 + k] * 0.5;
    for (let v = 0; v < sum.length; v += 3) { const d = Math.hypot(sum[v], sum[v + 1], sum[v + 2]) || 1; for (let k = 0; k < 3; k++) normals[v + k] = sum[v + k] / d; }
  }
}

export async function loadHuman(url: string): Promise<THREE.BufferGeometry> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`human: ${res.status}`);
  const buf = await res.arrayBuffer();
  const [v, n] = new Uint32Array(buf, 0, 2);
  let at = 8;
  const pos = new Int16Array(buf, at, v * 3); at += Math.ceil((v * 6) / 4) * 4;
  const nor = new Int8Array(buf, at, v * 4); at += v * 4;
  const joints = new Uint8Array(buf, at, v * 4); at += v * 4;
  const weights = new Uint8Array(buf, at, v * 4); at += v * 4;
  const xyz = Float32Array.from(pos, (p) => p / 16000); soften(xyz, joints, weights);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
  const normals = new Float32Array(v * 3);
  for (let i = 0; i < v; i++) for (let k = 0; k < 3; k++) normals[i * 3 + k] = nor[i * 4 + k] / 127;
  const index = new Uint16Array(buf, at, n); polish(normals, index);
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4, true));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

export interface Kit { body: string; shorts: string }

// A plain, faceless figure in one colour, with a darker shirt and shorts. The
// shade is chosen per pixel from where that point sits on the unposed body, so
// hems stay crisp whatever the mesh or the pose.
export class KitMaterial extends THREE.MeshStandardMaterial {
  private u = { uBody: { value: new THREE.Color() }, uShorts: { value: new THREE.Color() } };
  constructor(kit: Kit) { super({ roughness: 0.78 }); this.wear(kit); }
  wear(k: Kit) { this.u.uBody.value.set(k.body); this.u.uShorts.value.set(k.shorts); }
  onBeforeCompile = (s: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, this.u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest; uniform vec3 uBody, uShorts;
      const float SHIRT = 0.62; // the shirt, against the limbs
      float edge(float at, float v) { const float w = 0.0014; return smoothstep(at - w, at + w, v); }
      vec3 dress(vec3 p) {
        float ax = abs(p.x);
        vec2 q = vec2(ax - ${SHOULDER[0].toFixed(3)}, p.y - ${(HIP + 0.53).toFixed(3)});
        vec2 dir = vec2(${Math.sin(SPLAY).toFixed(5)}, ${(-Math.cos(SPLAY)).toFixed(5)});
        float along = dot(q, dir);
        float off = q.x * dir.y - q.y * dir.x; // positive towards the ribs
        if (along > 0.045 && off < 0.07) return mix(uBody * SHIRT, uBody, edge(0.076, along)); // arm
        if (p.y > ${(HIP + 0.5).toFixed(3)} && ax < 0.17) return mix(uBody * SHIRT, uBody, edge(0.014, p.y - p.z * 0.55 - ax * ax * 5.5 - ${(HIP + 0.548).toFixed(3)})); // neck and head
        if (p.y > ${(HIP - 0.066).toFixed(3)}) return uBody * SHIRT;
        float leg = -((ax - ${HIP_X}) * ${(-Math.sin(LEG)).toFixed(5)} + (p.y - ${HIP}) * ${Math.cos(LEG).toFixed(5)});
        return mix(uBody, uShorts, edge(-0.07, leg) * (1.0 - edge(0.25, leg)));
      }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = dress(vRest);')
      // A soft edge of light, so dark kit still reads against a dark hall.
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat rim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);\ntotalEmissiveRadiance += (uBody * 0.5 + 0.08) * rim * 0.55;');
  };
}

const V = () => new THREE.Vector3(); const Q = () => new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0); const RIGHT = new THREE.Vector3(1, 0, 0);
const t1 = V(); const t2 = V(); const t3 = V(); const hipAt = V(); const ankle = V(); const pole = V(); const basis = new THREE.Matrix4();
const qa = Q(); const qb = Q(); const qc = Q(); const pelvisQ = Q();

export class Human {
  readonly root = new THREE.Group();
  // A plain box to tap: skinned figures are slow and fiddly to hit exactly.
  readonly hit: THREE.Mesh;
  readonly material: KitMaterial;
  readonly b: Record<string, THREE.Bone> = {};
  private skin: THREE.SkinnedMesh;
  private look = { yaw: 0, pitch: 0 };

  constructor(geometry: THREE.BufferGeometry, material: KitMaterial, hitGeometry: THREE.BufferGeometry, hitMaterial: THREE.Material) {
    const bone = (name: string, parent: string | null, x: number, y: number, z: number, rz = 0) => {
      const o = new THREE.Bone(); o.position.set(x, y, z); o.rotation.z = rz; this.b[name] = o; if (parent) this.b[parent].add(o); return o;
    };
    bone('pelvis', null, 0, HIP, 0);
    bone('chest', 'pelvis', 0, 0.1, 0); bone('spine', 'pelvis', 0, 0.1, 0);
    bone('head', 'chest', 0, 0.515, 0.006);
    for (const [s, L] of [[-1, 'L'], [1, 'R']] as const) {
      bone(`thigh${L}`, 'pelvis', s * HIP_X, 0, 0, s * LEG); bone(`shin${L}`, `thigh${L}`, 0, -THIGH, 0); bone(`foot${L}`, `shin${L}`, 0, -SHIN, 0, -s * LEG);
      bone(`cap${L}`, 'chest', s * SHOULDER[0], SHOULDER[1], SHOULDER[2], s * SPLAY);
      bone(`arm${L}`, 'chest', s * SHOULDER[0], SHOULDER[1], SHOULDER[2], s * SPLAY); bone(`fore${L}`, `arm${L}`, 0, -UPPER, 0); bone(`hand${L}`, `fore${L}`, 0, -FORE, 0); bone(`fingers${L}`, `hand${L}`, 0, -KNUCKLES, 0);
    }
    this.material = material;
    this.skin = new THREE.SkinnedMesh(geometry, material);
    this.skin.add(this.b.pelvis); this.skin.updateMatrixWorld(true);
    this.skin.bind(new THREE.Skeleton(BONES.map((n) => this.b[n])), new THREE.Matrix4());
    this.skin.castShadow = true; this.skin.receiveShadow = true; this.skin.frustumCulled = false;
    this.root.add(this.skin);
    this.hit = new THREE.Mesh(hitGeometry, hitMaterial); this.hit.position.y = 0.95; this.hit.visible = false; this.root.add(this.hit);
  }

  dispose() { this.skin.skeleton.dispose(); this.material.dispose(); }

  apply(s: PlayerState, ball: THREE.Vector3, snap: boolean) {
    const p = s.pose; const { b } = this; const { pelvis } = b;
    const lean = p[J.lean]; const twist = p[J.twist]; const turn = p[J.turn]; const tilt = p[J.tilt];
    this.root.position.set(s.x, 0, s.z); this.root.rotation.y = s.yaw;
    const air = smooth(s.jump / 0.4);

    // Hips: as low, and as far behind the feet, as the leg angles put them.
    const down = (i: number) => THIGH * Math.cos(p[i]) + SHIN * Math.cos(p[i] - p[2 + i]);
    const ahead = (i: number) => THIGH * Math.sin(p[i]) + SHIN * Math.sin(p[i] - p[2 + i]);
    // In a run-up the feet reach ahead, which already leaves the hips behind.
    const lead = Math.max(0, s.feet.reduce((m, f) => m - (f.x - s.x) * Math.sin(s.yaw) / 2 - (f.z - s.z) * Math.cos(s.yaw) / 2, 0));
    const lag = THREE.MathUtils.clamp(-0.7 * (ahead(0) + ahead(1)) / 2, -0.32, 0.16) * (1 - air); const back = lag < 0 ? Math.min(0, lag + lead) : lag;
    pelvis.position.set(s.shift, lerp(Math.min(Math.max(down(0), down(1)) + ANKLE, s.tall), THIGH + SHIN - 0.02 + ANKLE, air) + s.jump - s.dip, -back);
    pelvis.rotation.set(-lean * 0.35, turn, tilt * 0.4 + s.drop, 'YXZ');
    b.chest.rotation.set(-lean * 0.65, twist, tilt * 0.6 - s.drop * 1.2, 'XYZ'); b.spine.quaternion.identity().slerp(b.chest.quaternion, 0.5);

    // Legs: feet stay where they were planted; hips, knees and heels follow.
    // Work in the root's space, so turn the planted feet into it.
    const cos = Math.cos(s.yaw); const sin = Math.sin(s.yaw);
    const legs = ([0, 1] as const).map((i) => {
      const f = s.feet[i]; const dx = f.x - s.x; const dz = f.z - s.z;
      return { x: dx * cos - dz * sin, z: dx * sin + dz * cos, y: f.y, yaw: Math.atan2(Math.sin(f.yaw - s.yaw), Math.cos(f.yaw - s.yaw)), heel: Math.min(0.7, f.y * 4) };
    });
    const max = THIGH + SHIN - 0.004;
    // With the heel raised by `a`, the ankle rides up and forward over the ball of the foot.
    const ankleOf = (l: (typeof legs)[0], a: number, out: THREE.Vector3) => {
      const fwd = BALL_OF_FOOT * (1 - Math.cos(a)) + ANKLE * Math.sin(a);
      return out.set(l.x - Math.sin(l.yaw) * fwd, l.y + BALL_OF_FOOT * Math.sin(a) + ANKLE * Math.cos(a), l.z - Math.cos(l.yaw) * fwd);
    };
    const joint = (i: number, out: THREE.Vector3) => out.set((i ? 1 : -1) * HIP_X, 0, 0).applyQuaternion(pelvis.quaternion).add(pelvis.position);
    for (let i = 0; i < 2; i++) {
      const l = legs[i]; joint(i, hipAt);
      while (l.heel < 1.1 && ankleOf(l, l.heel, ankle).distanceTo(hipAt) > max) l.heel += 0.02;
      const flat = Math.hypot(ankle.x - hipAt.x, ankle.z - hipAt.z);
      if (s.jump <= 0 && l.y < 0.002) pelvis.position.y -= Math.max(0, hipAt.y - ankle.y - Math.sqrt(Math.max(0.05, max * max - flat * flat)));
    }
    pelvisQ.copy(pelvis.quaternion);
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1; const L = i ? 'R' : 'L'; const l = legs[i]; joint(i, hipAt); ankleOf(l, l.heel, ankle);
      if (air > 0) { // off the floor the legs simply hold their angles
        t1.set(side * 0.05, -down(i), -ahead(i)).applyAxisAngle(UP, turn).add(hipAt); ankle.lerp(t1, air);
      }
      const yaw = lerp(l.yaw, turn, air);
      const dir = t1.copy(ankle).sub(hipAt); const d = THREE.MathUtils.clamp(dir.length(), 0.3, max); dir.normalize();
      const knee = Math.PI - Math.acos(THREE.MathUtils.clamp((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN), -1, 1));
      const lift = Math.acos(THREE.MathUtils.clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
      // The knee points where the toes do, a touch outwards.
      const kneeYaw = lerp(yaw, turn, 0.25) - side * 0.08; pole.set(-Math.sin(kneeYaw), 0, -Math.cos(kneeYaw)); pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      const thigh = t2.copy(dir).multiplyScalar(Math.cos(lift)).addScaledVector(pole, Math.sin(lift));
      const y = thigh.negate(); const z = t3.copy(pole).addScaledVector(y, -pole.dot(y)).normalize().negate();
      qa.setFromRotationMatrix(basis.makeBasis(t1.crossVectors(y, z), y, z)); // thigh, in the root's space
      b[`thigh${L}`].quaternion.copy(qb.copy(pelvisQ).invert()).multiply(qa);
      b[`shin${L}`].rotation.set(-knee, 0, 0);
      qb.setFromAxisAngle(RIGHT, -knee); qa.multiply(qb).invert(); // now the shin, undone
      qb.setFromAxisAngle(UP, yaw); qc.setFromAxisAngle(RIGHT, -lerp(l.heel, 0.75 + p[2 + i] * 0.5 - p[i] * 0.5, air));
      b[`foot${L}`].quaternion.copy(qa).multiply(qb).multiply(qc);

      const raise = p[J.arm + i]; const arm = b[`arm${L}`]; const cap = b[`cap${L}`];
      arm.rotation.set(raise, p[J.roll + i] * side, p[J.out + i] * side, 'XZY');
      // The shoulder blade lifts the joint as the arm goes up.
      const shrug = 0.05 * smooth((raise - 1) / 1.7);
      arm.position.set(side * (SHOULDER[0] - shrug * 0.5), SHOULDER[1] + shrug, SHOULDER[2]); cap.position.copy(arm.position);
      cap.quaternion.identity().slerp(arm.quaternion, 0.5);
      b[`fore${L}`].rotation.x = p[J.elbow + i];
      b[`hand${L}`].rotation.set(-p[J.wrist + i], p[J.palm + i] * side, 0);
      b[`fingers${L}`].rotation.z = -side * (0.06 + 0.62 * s.curl);
    }
    if (s.grip) { this.root.updateMatrixWorld(true); this.reachFor(s.grip, 0, s.grip.L); this.reachFor(s.grip, 1, s.grip.R); }

    // Eyes on the ball.
    const dx = ball.x - s.x; const dz = ball.z - s.z;
    let yaw = Math.atan2(-dx, -dz) - s.yaw; yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    if (Math.abs(yaw) > 2.2) yaw = 0;
    const wantYaw = THREE.MathUtils.clamp(yaw - turn - twist, -1.1, 1.1);
    const wantPitch = THREE.MathUtils.clamp(Math.atan2(ball.y - 1.75 - s.jump, Math.max(Math.hypot(dx, dz), 0.5)) + lean, -0.5, 0.8);
    const f = snap ? 1 : 0.14;
    this.look.yaw += (wantYaw - this.look.yaw) * f; this.look.pitch += (wantPitch - this.look.pitch) * f;
    b.head.rotation.set(this.look.pitch, this.look.yaw, 0, 'YXZ');
  }

  // Bring a hand (or the forearms, for a pass) onto the surface of the ball: turn
  // the shoulder towards it and open or close the elbow, the way an arm does.
  private reachFor(g: Grip, i: 0 | 1, k: number) {
    if (k < 0.01) return; const L = i ? 'R' : 'L'; const arm = this.b[`arm${L}`]; const fore = this.b[`fore${L}`];
    const from = qa.copy(arm.quaternion); const bend = fore.rotation.x; const parent = arm.parent!.getWorldQuaternion(qb); const back = qc.copy(parent).invert();
    const at = t1.set(...g.at); const end = V(); const want = V(); const S = V(); const a = V(); const c = V(); const q = Q();
    const tip = () => { arm.updateMatrixWorld(true); return g.arms ? end.set(0, -FORE * 0.8, 0).applyMatrix4(fore.matrixWorld) : end.set(0, -0.075, 0).applyMatrix4(this.b[`hand${L}`].matrixWorld); };
    arm.getWorldPosition(S); tip(); const gap = a.copy(end).sub(at); if (gap.length() > 0.6) return; // someone else's ball
    want.copy(gap).setLength(BALL + (g.arms ? 0.03 : 0.012)).add(at);
    for (let n = 0; n < 4; n++) {
      const need = want.distanceTo(S); const have = tip().distanceTo(S); fore.rotation.x = THREE.MathUtils.clamp(fore.rotation.x + (have - need) * 3.2, 0.02, 2.5);
      tip(); a.copy(end).sub(S).normalize(); c.copy(want).sub(S).normalize(); q.setFromUnitVectors(a, c);
      arm.quaternion.premultiply(parent).premultiply(q).premultiply(back);
    }
    arm.quaternion.slerp(from, 1 - k); fore.rotation.x = lerp(bend, fore.rotation.x, k); arm.updateMatrixWorld(true);
    this.b[`cap${L}`].quaternion.identity().slerp(arm.quaternion, 0.5);
  }

  // Between the eyes, and which way the face points.
  eyes(at: THREE.Vector3, ahead: THREE.Vector3) {
    this.root.updateMatrixWorld(true); const m = this.b.head.matrixWorld;
    at.set(0, 0.13, -0.1).applyMatrix4(m); ahead.set(0, 0, -1).transformDirection(m);
  }

  // Middle of the open hand, in the world. For the checks in scripts/test-learn.mjs.
  palm(side: 'L' | 'R', out = new THREE.Vector3()) { this.root.updateMatrixWorld(true); return out.set(0, -0.09, 0).applyMatrix4(this.b[`hand${side}`].matrixWorld); }
}
