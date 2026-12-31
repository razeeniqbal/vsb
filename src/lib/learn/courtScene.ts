import * as THREE from 'three';
import { Human, KitMaterial, loadHuman } from './human';
import { LOOK } from './looks';
import { BALL_R, COURT, PATH, ZONE_POS, hudAt, lengthOf, WIDE, ballAt, ballTurns, flightFrom, sampleBall, samplePlayer, scripted, touches, zoneOf, type Lesson, type Step, type Team, type Zone } from './choreo';
import { learnFigure } from '@/lib/vsbAssets';

export type View = 'court' | 'top' | 'eyes';
export interface Pick { team: Team; player: number }
export interface Tick { time: number; step: number; zone: Zone; hud: string }
interface Print { from: number; to: number; x: number; z: number; yaw: number } // from landing to lifting
interface Options { onTick: (t: Tick) => void; onEnd: () => void; onPick: (p: Pick | null) => void; onZoom: (z: { in: boolean; out: boolean }) => void; onReady: () => void; onFail: () => void; label: (key: string) => string }

const ZONES: Zone[] = [1, 2, 3, 4, 5, 6];
const TRAIL = 28; // points along the ball's path
const ZOOM = { min: 0.7, max: 4 };
const EYES_FOV = 74;
const VIEWS: Record<Exclude<View, 'eyes'>, { az: number; el: number }> = { court: { az: 0.5, el: 0.5 }, top: { az: 0, el: 1.5 } };

// Draws a lesson and owns its clock, which runs either way: every frame is
// worked out from the time alone, so the bar can be dragged back and forth. Nothing is
// drawn while paused and untouched, or while off screen, to spare the battery.
export class CourtScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.3, 80);
  private home: Human[] = [];
  private away: Human[] = [];
  private zoneMarks = new THREE.Group();
  private hall = new THREE.Group(); // walls and roof, only for the player's view
  private mark!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private ball!: THREE.Mesh;
  private ring!: THREE.Mesh;
  private pads = new Map<Zone, { disc: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; label: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }>();
  private arrowMat!: THREE.MeshBasicMaterial;
  private tags: THREE.Sprite[] = []; private tagArt = new Map<string, { map: THREE.Texture; wide: number }>();
  private names: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = []; private named = true;
  private links: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private trail!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; private touch!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private prints: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = []; private walks = new Map<string, Print[]>();
  private frame = 0; private last = 0; private dirty = true; private snap = true; private visible = true;
  private time = 0; private rate = 0; private follow = 5; private lit: number | null = null; private worn = ''; private shot = { ...WIDE };
  private cam = { ...VIEWS.court }; private want = { ...VIEWS.court };
  private view: View = 'court'; private picked: Pick | null = null; private pickRing!: THREE.Mesh;
  private zoom = 1; private wantZoom = 1;
  private gaze = new THREE.Vector3(0, 0, -1); private glance = { yaw: 0, pitch: 0 }; private fresh = true;
  private fingers = new Map<number, { x: number; y: number }>(); private pinch = 0; private moved = 0;
  private ro: ResizeObserver; private io: IntersectionObserver;
  private owned: { dispose: () => void }[] = [];
  private stopped = false;
  private turn = new THREE.Quaternion(); private axis = new THREE.Vector3();

  constructor(private canvas: HTMLCanvasElement, private lesson: Lesson, private opts: Options) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.build();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas.parentElement!);
    this.io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.last = 0; this.dirty = true; }); this.io.observe(canvas);
    canvas.addEventListener('pointerdown', this.down); canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up); canvas.addEventListener('pointercancel', this.cancel);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
    this.resize();
    // Number labels use the site's display face; redraw them once it is ready.
    document.fonts?.load('700 100px "Barlow Condensed"').then(() => { if (!this.stopped) { this.drawLabels(); this.dropTags(); this.dirty = true; } }).catch(() => {});
    this.frame = requestAnimationFrame(this.loop);
  }

  // Speed and direction: 1 plays, 0.5 is slow, negative goes backwards, 0 stops.
  setRate(rate: number) { this.rate = rate; this.last = 0; this.dirty = true; }
  private dropTags() { this.tagArt.forEach((a) => a.map.dispose()); this.tagArt.clear(); }
  setNamed(on: boolean) { this.named = on; this.dirty = true; }
  setFollow(player: number) { this.follow = player; this.dirty = true; }
  setView(v: View) {
    const was = this.view; this.view = v; this.glance = { yaw: 0, pitch: 0 }; this.fresh = true; this.setZoom(1);
    if (v !== 'eyes') this.want = { ...VIEWS[v] };
    if (was === 'eyes' || v === 'eyes') this.zoom = 1; // cut, don't fly through the player's head
    this.dirty = true;
  }
  // Keep one player in the middle, from either team. In the eyes view, see as them.
  setPick(p: Pick | null) {
    if (p && !this.picked && this.view !== 'eyes' && this.wantZoom < 1.8) this.setZoom(2.2);
    if (!p && this.picked && this.view !== 'eyes') this.setZoom(1);
    this.picked = p; this.fresh = true; this.dirty = true;
  }
  zoomBy(f: number) { this.setZoom(this.wantZoom * f); }
  private setZoom(z: number) {
    this.wantZoom = THREE.MathUtils.clamp(z, this.view === 'eyes' ? 1 : ZOOM.min, this.view === 'eyes' ? 2.5 : ZOOM.max); this.dirty = true;
    this.opts.onZoom({ in: this.wantZoom < (this.view === 'eyes' ? 2.5 : ZOOM.max) - 0.01, out: this.wantZoom > (this.view === 'eyes' ? 1 : ZOOM.min) + 0.01 });
  }
  seek(time: number) { this.time = THREE.MathUtils.clamp(time, 0, lengthOf(this.lesson)); this.last = 0; this.snap = true; this.dirty = true; }

  dispose() {
    this.stopped = true; cancelAnimationFrame(this.frame); this.ro.disconnect(); this.io.disconnect();
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.down); c.removeEventListener('pointermove', this.move);
    c.removeEventListener('wheel', this.wheel); c.removeEventListener('pointerup', this.up); c.removeEventListener('pointercancel', this.cancel);
    this.owned.forEach((o) => o.dispose()); [...this.home, ...this.away].forEach((h) => h.dispose());
    this.pads.forEach((p) => p.label.material.map?.dispose()); this.tagArt.forEach((a) => a.map.dispose());
    this.renderer.dispose();
  }

  private own<T extends { dispose: () => void }>(o: T): T { this.owned.push(o); return o; }

  private build() {
    const { scene } = this;
    const sky = new THREE.HemisphereLight(LOOK.sky, LOOK.ground, 1.7); scene.add(sky);
    const sun = new THREE.DirectionalLight(LOOK.sun, 2.6);
    sun.position.set(5, 13, 7); sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 13, bottom: -13, near: 2, far: 32 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
    const rim = new THREE.DirectionalLight(LOOK.rim, 1.1); rim.position.set(-6, 5, -10);
    scene.add(sun, rim); scene.background = new THREE.Color(LOOK.back);

    const plane = (w: number, d: number, color: string, y: number) => {
      const m = new THREE.Mesh(this.own(new THREE.PlaneGeometry(w, d)), this.own(new THREE.MeshPhysicalMaterial({ color, roughness: 0.85, specularIntensity: 0.12 })));
      m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; scene.add(m);
    };
    plane(60, 60, LOOK.floor, -0.02);
    plane(15, 25, LOOK.free, -0.01);
    plane(9, 18, LOOK.court, 0);
    // Lines: 5 cm, inside the court.
    const lineMat = this.own(new THREE.MeshBasicMaterial({ color: LOOK.line }));
    const line = (w: number, d: number, x: number, z: number) => {
      const m = new THREE.Mesh(this.own(new THREE.PlaneGeometry(w, d)), lineMat); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.006, z); scene.add(m);
    };
    for (const x of [-4.475, 4.475]) line(0.05, 18, x, 0);
    for (const z of [-8.975, -3, 0, 3, 8.975]) line(9, 0.05, 0, z);

    this.buildNet(); this.buildHall();

    for (const z of ZONES) {
      const [x, pz] = ZONE_POS[z];
      const disc = new THREE.Mesh(this.own(new THREE.CircleGeometry(0.62, 40)), this.own(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })));
      disc.rotation.x = -Math.PI / 2; disc.position.set(x, 0.008, pz); this.zoneMarks.add(disc);
      const label = new THREE.Mesh(this.own(new THREE.PlaneGeometry(1, 1)), this.own(new THREE.MeshBasicMaterial({ color: LOOK.zoneText, transparent: true, depthWrite: false })));
      label.rotation.x = -Math.PI / 2; label.position.set(x - 0.85, 0.012, pz + 0.75); this.zoneMarks.add(label);
      this.pads.set(z, { disc, label });
    }
    this.drawLabels();
    scene.add(this.zoneMarks);

    this.arrowMat = this.own(new THREE.MeshBasicMaterial({ color: LOOK.arrow, transparent: true, opacity: 0, depthWrite: false }));
    PATH.forEach((from, i) => this.buildArrow(ZONE_POS[from], ZONE_POS[PATH[(i + 1) % 6]]));

    this.ring = new THREE.Mesh(this.own(new THREE.RingGeometry(0.5, 0.6, 48)), this.own(new THREE.MeshBasicMaterial({ color: LOOK.ring, transparent: true, depthWrite: false })));
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.016; scene.add(this.ring);
    this.pickRing = new THREE.Mesh(this.own(new THREE.RingGeometry(0.66, 0.71, 48)), this.own(new THREE.MeshBasicMaterial({ color: LOOK.pick, transparent: true, depthWrite: false })));
    this.pickRing.rotation.x = -Math.PI / 2; this.pickRing.position.y = 0.017; this.pickRing.visible = false; scene.add(this.pickRing);

    // Names above our players' heads, and lines between them on the floor.
    for (let i = 0; i < 6; i++) { const s = new THREE.Sprite(this.own(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }))); s.visible = false; s.renderOrder = 6; this.tags.push(s); scene.add(s); }
    const flat = this.own(new THREE.PlaneGeometry(1, 1)); // their positions, lying on the floor at their feet
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(flat, this.own(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }))); m.visible = false; m.renderOrder = 2; m.rotation.order = 'YXZ'; this.names.push(m); scene.add(m); }
    const strip = this.own(new THREE.PlaneGeometry(1, 0.09));
    for (let i = 0; i < Math.max(0, ...this.lesson.steps.map((s) => s.links?.length ?? 0)); i++) { const m = new THREE.Mesh(strip, this.own(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false }))); m.position.y = 0.015; m.visible = false; this.links.push(m); scene.add(m); }

    // Drawn a little oversize: at phone size a true ball is a few pixels.
    const { map, bump } = ballTexture(); this.own(map); this.own(bump);
    this.ball = new THREE.Mesh(this.own(new THREE.SphereGeometry(BALL_R * 1.45, 40, 28)), this.own(new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 2, roughness: 0.5 })));
    this.ball.castShadow = true; scene.add(this.ball);

    this.buildTraces();

    // Where a mistake happens (red) or a good ball lands (green).
    this.mark = new THREE.Mesh(this.own(new THREE.RingGeometry(0.34, 0.46, 48)), this.own(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide })));
    this.mark.visible = false; this.mark.renderOrder = 5; scene.add(this.mark);

    const hitGeo = this.own(new THREE.BoxGeometry(0.75, 1.9, 0.75)); const hitMat = this.own(new THREE.MeshBasicMaterial());
    loadHuman(learnFigure).then((geo) => {
      if (this.stopped) { geo.dispose(); return; }
      this.own(geo);
      for (let i = 0; i < 6; i++) {
        const h = new Human(geo, new KitMaterial(LOOK.team), hitGeo, hitMat); this.home.push(h); scene.add(h.root);
        const a = new Human(geo, new KitMaterial(LOOK.rivals), hitGeo, hitMat); this.away.push(a); scene.add(a.root);
      }
      this.lit = null; this.snap = true; this.dirty = true; this.last = 0; this.opts.onReady();
    }).catch(() => { if (!this.stopped) this.opts.onFail(); });
  }

  // The ball's path since its last touch, a ring at each touch, and footprints.
  private buildTraces() {
    const geo = this.own(new THREE.BufferGeometry()); const index: number[] = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL * 8).fill(1), 4));
    for (let i = 0; i < TRAIL - 1; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(index);
    this.trail = new THREE.Mesh(geo, this.own(new THREE.MeshBasicMaterial({ color: LOOK.trail, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
    this.trail.frustumCulled = false; this.trail.visible = false; this.scene.add(this.trail);
    this.touch = new THREE.Mesh(this.own(new THREE.RingGeometry(0.3, 0.335, 56)), this.own(new THREE.MeshBasicMaterial({ color: LOOK.trace, transparent: true, depthWrite: false, depthTest: false })));
    this.touch.visible = false; this.touch.renderOrder = 5; this.scene.add(this.touch);
    const sole = new THREE.Shape(); // heel at -y, toes at +y
    sole.moveTo(0, -0.15); sole.bezierCurveTo(0.055, -0.15, 0.05, -0.05, 0.042, 0); sole.bezierCurveTo(0.065, 0.06, 0.06, 0.15, 0, 0.155);
    sole.bezierCurveTo(-0.06, 0.15, -0.065, 0.06, -0.042, 0); sole.bezierCurveTo(-0.05, -0.05, -0.055, -0.15, 0, -0.15);
    const foot = this.own(new THREE.ShapeGeometry(sole, 8));
    for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(foot, this.own(new THREE.MeshBasicMaterial({ color: LOOK.trace, transparent: true, depthWrite: false }))); m.position.y = 0.013; m.scale.setScalar(1.3); m.visible = false; this.prints.push(m); this.scene.add(m); }
    const grid = new THREE.GridHelper(60, 40); grid.position.y = -0.005; this.own(grid.geometry); grid.material.dispose(); grid.material = this.own(new THREE.LineBasicMaterial({ color: LOOK.grid })); this.scene.add(grid);
  }

  // Every place one of our players puts a foot down during a step.
  private walk(step: Step, player: number): Print[] {
    const key = `${step.id}/${player}`; let out = this.walks.get(key); if (out) return out;
    out = []; const open: (Print | null)[] = [null, null];
    for (let t = 0; t <= step.duration; t += 0.04) samplePlayer(step, 'home', player, t).feet.forEach((f, i) => {
      const o = open[i];
      if (f.y > 0.004) { open[i] = null; return; }
      if (o && Math.hypot(o.x - f.x, o.z - f.z) < 0.05) { o.to = t; return; }
      open[i] = { from: t, to: t, x: f.x, z: f.z, yaw: f.yaw }; out!.push(open[i]!);
    });
    this.walks.set(key, out); return out;
  }

  private drawTraces(step: Step, t: number, lit: number | null) {
    const on = this.home.length > 0; const now = scripted(step, t);
    // Steps just taken fade out; the next few show where the feet are going.
    const walk = on && lit !== null && this.view !== 'eyes' ? this.walk(step, lit) : []; let next = 0;
    const shown = walk.flatMap((p) => {
      if (p.from > t) return p.from - t < 1.1 && next++ < 3 ? [{ p, a: 0.35 * (1 - (p.from - t) / 1.1) }] : [];
      const gone = t - p.to; return gone < 2.4 ? [{ p, a: gone <= 0.05 ? 0.9 : 0.75 * (1 - gone / 2.4) }] : [];
    }).slice(-this.prints.length);
    this.prints.forEach((m, i) => { const s = shown[i]; m.visible = !!s; if (!s) return; m.position.x = s.p.x; m.position.z = s.p.z; m.rotation.set(-Math.PI / 2, 0, s.p.yaw); m.material.opacity = s.a; });

    const hit = on ? touches(step).find((h) => now >= h.t - 0.06 && now < h.t + 0.55) : undefined; this.touch.visible = !!hit;
    if (hit) {
      const age = Math.max(0, now - hit.t); this.touch.position.set(hit.at[0], hit.at[1] + BALL_R * 0.45, hit.at[2]); this.touch.quaternion.copy(this.camera.quaternion);
      this.touch.scale.setScalar(0.85 + 0.5 * (1 - Math.exp(-age * 7))); this.touch.material.opacity = 1 - THREE.MathUtils.smoothstep(age, 0.25, 0.55);
    }

    const from = on ? flightFrom(step, now) : null; this.trail.visible = from !== null && now - from > 0.03;
    if (from === null || !this.trail.visible) return;
    const pos = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute; const col = this.trail.geometry.getAttribute('color') as THREE.BufferAttribute;
    const start = Math.max(from, now - 1.3); const at = new THREE.Vector3(); const was = new THREE.Vector3(); const side = new THREE.Vector3(); const see = new THREE.Vector3();
    for (let i = 0; i < TRAIL; i++) {
      const k = i / (TRAIL - 1); const s = start + (now - start) * k;
      at.fromArray(ballAt(step, s)); was.fromArray(ballAt(step, Math.max(from, s - 0.02))); at.y += BALL_R * 0.45; was.y += BALL_R * 0.45;
      if (i === 0) was.copy(at).sub(side.fromArray(ballAt(step, Math.min(now, s + 0.02))).setY(side.y + BALL_R * 0.45).sub(at));
      see.copy(this.camera.position).sub(at); side.copy(at).sub(was).cross(see).normalize().multiplyScalar(see.length() * (0.0005 + 0.001 * k));
      pos.setXYZ(i * 2, at.x + side.x, at.y + side.y, at.z + side.z); pos.setXYZ(i * 2 + 1, at.x - side.x, at.y - side.y, at.z - side.z);
      col.setW(i * 2, k * 0.85); col.setW(i * 2 + 1, k * 0.85);
    }
    pos.needsUpdate = true; col.needsUpdate = true;
  }

  private buildNet() {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d')!; g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 3; g.strokeRect(0, 0, 32, 32);
    const tex = this.own(new THREE.CanvasTexture(c)); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(76, 8);
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const net = new THREE.Mesh(this.own(new THREE.PlaneGeometry(9.5, 1)), this.own(new THREE.MeshBasicMaterial({ color: LOOK.mesh, map: tex, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false })));
    net.position.y = COURT.net - 0.5; this.scene.add(net);
    const tape = this.own(new THREE.MeshStandardMaterial({ color: LOOK.tape, roughness: 0.7 }));
    for (const [y, h] of [[COURT.net - 0.035, 0.07], [COURT.net - 1, 0.05]]) {
      const m = new THREE.Mesh(this.own(new THREE.BoxGeometry(9.5, h, 0.03)), tape); m.position.y = y; this.scene.add(m);
    }
    const post = this.own(new THREE.CylinderGeometry(0.055, 0.055, COURT.net + 0.1, 16)); const steel = this.own(new THREE.MeshStandardMaterial({ color: LOOK.post, roughness: 0.4, metalness: 0.4 }));
    for (const x of [-5, 5]) { const m = new THREE.Mesh(post, steel); m.position.set(x, (COURT.net + 0.1) / 2, 0); m.castShadow = true; this.scene.add(m); }
  }

  private buildHall() {
    const flat = (color: string) => this.own(new THREE.MeshBasicMaterial({ color }));
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
      const b = new THREE.Mesh(this.own(new THREE.BoxGeometry(w, h, d)), m); b.position.set(x, y, z); this.hall.add(b);
    };
    const wall = flat(LOOK.wall); const pad = flat(LOOK.pad); const roof = flat(LOOK.roof); const beam = flat(LOOK.beam); const lamp = flat(LOOK.lamp);
    for (const x of [-12, 12]) { box(0.2, 9, 40, x, 4.5, 0, wall); box(0.3, 2, 40, x * 0.99, 1, 0, pad); }
    for (const z of [-20, 20]) { box(24, 9, 0.2, 0, 4.5, z, wall); box(24, 2, 0.3, 0, 1, z * 0.99, pad); }
    box(24, 0.2, 40, 0, 9.1, 0, roof);
    for (let z = -17.5; z <= 17.5; z += 5) { box(24, 0.35, 0.3, 0, 8.7, z, beam); for (const x of [-6, 0, 6]) box(2.6, 0.08, 0.5, x, 8.6, z + 2.5, lamp); }
    this.hall.visible = false; this.scene.add(this.hall);
  }

  private buildArrow(a: readonly [number, number], b: readonly [number, number]) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]); const from = 0.8; const to = len - 0.8; const head = 0.34; const w = 0.05;
    const s = new THREE.Shape();
    s.moveTo(from, -w); s.lineTo(to - head, -w); s.lineTo(to - head, -0.2); s.lineTo(to, 0); s.lineTo(to - head, 0.2); s.lineTo(to - head, w); s.lineTo(from, w);
    const m = new THREE.Mesh(this.own(new THREE.ShapeGeometry(s)), this.arrowMat);
    m.rotation.set(-Math.PI / 2, 0, Math.atan2(-(b[1] - a[1]), b[0] - a[0])); m.position.set(a[0], 0.014, a[1]); this.scene.add(m);
  }

  private drawLabels() {
    this.pads.forEach(({ label }, zone) => {
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
      g.font = '700 128px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(String(zone), 64, 70);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      label.material.map?.dispose(); label.material.map = tex; label.material.needsUpdate = true;
    });
  }

  private tagFor(text0: string, star: boolean) {
    const [paper, ink] = star ? LOOK.starTag : LOOK.tag; const key = `${text0}/${paper}`;
    let art = this.tagArt.get(key); if (art) return art;
    const c = document.createElement('canvas'); const g = c.getContext('2d')!; const font = '700 60px "Barlow Condensed", sans-serif'; const text = this.opts.label(text0);
    g.font = font; c.width = Math.ceil(g.measureText(text).width) + 44; c.height = 84;
    g.fillStyle = paper; g.beginPath(); g.roundRect(0, 0, c.width, 84, 42); g.fill();
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = ink; g.fillText(text, c.width / 2, 45);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; art = { map, wide: c.width / 84 }; this.tagArt.set(key, art); return art;
  }

  private resize() {
    const box = this.canvas.parentElement!; const w = box.clientWidth; const h = box.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.dirty = true;
  }

  // One finger turns (vertical swipes still scroll the page on phones), two
  // fingers or the wheel zoom, a tap picks the player under it.
  private down = (e: PointerEvent) => {
    if (e.isPrimary) { this.fingers.clear(); this.moved = 0; }
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.canvas.setPointerCapture(e.pointerId);
    if (this.fingers.size === 2) { this.pinch = this.spread(); this.moved = 99; }
  };
  private spread() { const [a, b] = [...this.fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }
  private move = (e: PointerEvent) => {
    const f = this.fingers.get(e.pointerId); if (!f) return;
    const dx = e.clientX - f.x; const dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if (this.fingers.size === 2) { const d = this.spread(); if (this.pinch > 0) this.zoomBy(d / this.pinch); this.pinch = d; return; }
    this.moved += Math.abs(dx) + Math.abs(dy); if (this.moved < 6) return;
    if (this.view === 'eyes') { // look around, against the drag like a street view
      this.glance.yaw = THREE.MathUtils.clamp(this.glance.yaw + dx * 0.005, -2.4, 2.4);
      if (e.pointerType === 'mouse') this.glance.pitch = THREE.MathUtils.clamp(this.glance.pitch + dy * 0.004, -0.9, 0.9);
    } else {
      this.want.az -= dx * 0.007;
      if (e.pointerType === 'mouse') this.want.el = THREE.MathUtils.clamp(this.want.el + dy * 0.005, 0.15, 1.5);
    }
    this.dirty = true;
  };
  private cancel = (e: PointerEvent) => { this.fingers.delete(e.pointerId); };
  private up = (e: PointerEvent) => {
    const tap = this.fingers.size === 1 && this.fingers.has(e.pointerId) && this.moved < 6; this.fingers.delete(e.pointerId); if (!tap) return;
    const b = this.canvas.getBoundingClientRect(); const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), this.camera);
    const all = [...this.home, ...this.away]; const boxes = all.map((h) => h.hit);
    const hit = ray.intersectObjects(boxes, false).map((h) => boxes.indexOf(h.object as THREE.Mesh)).find((i) => this.view !== 'eyes' || all[i] !== this.seer());
    if (hit !== undefined) this.opts.onPick({ team: hit < 6 ? 'home' : 'away', player: hit % 6 });
    else if (this.view !== 'eyes') this.opts.onPick(null);
  };
  // At either end of the zoom the wheel goes back to scrolling the page.
  private wheel = (e: WheelEvent) => {
    const was = this.wantZoom; this.zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.04 : 0.0016)));
    if (this.wantZoom !== was) e.preventDefault();
  };
  // Whose eyes: the picked player, or whoever the lesson is about.
  private seer() { const p = this.picked; return p ? this[p.team][p.player] : this.home[this.lit ?? this.follow]; }

  private loop = (now: number) => {
    if (this.stopped) return;
    this.frame = requestAnimationFrame(this.loop);
    if (!this.visible) return;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0; this.last = now;
    const end = lengthOf(this.lesson);
    const ran = this.home.length > 0 && (this.rate > 0 ? this.time < end : this.rate < 0 && this.time > 0);
    if (ran) this.time = THREE.MathUtils.clamp(this.time + dt * this.rate, 0, end);
    const k = 1 - Math.exp(-(dt || 0.016) * 7);
    const at = this.stepAt(); const c = this.shot;
    const on = this.picked && this.home.length ? samplePlayer(at.step, this.picked.team, this.picked.player, at.t) : null;
    const aim = on ? { x: on.x, z: on.z, near: 1 } : at.step.cam?.(at.t) ?? WIDE; const hold = on ? k : k * 0.5;
    const turn = Math.abs(this.want.az - this.cam.az) + Math.abs(this.want.el - this.cam.el) + (Math.abs(aim.x - c.x) + Math.abs(aim.z - c.z) + Math.abs(aim.near - c.near)) * 0.1 + Math.abs(this.wantZoom - this.zoom);
    this.cam.az += (this.want.az - this.cam.az) * k; this.cam.el += (this.want.el - this.cam.el) * k; 
    this.zoom += (this.wantZoom - this.zoom) * k;
    c.x += (aim.x - c.x) * hold; c.z += (aim.z - c.z) * hold; c.near += (aim.near - c.near) * hold;
    if (!ran && !this.dirty && turn < 0.0005) return;
    this.dirty = false; this.draw();
    if (ran && (this.rate > 0 ? this.time >= end : this.time <= 0)) this.opts.onEnd();
  };

  private stepAt() {
    const { steps } = this.lesson; let i = 0; let start = 0;
    while (i < steps.length - 1 && this.time >= start + steps[i].duration - 1e-6) start += steps[i++].duration;
    return { index: i, step: steps[i], t: this.time - start };
  }

  private draw() {
    const { index, step, t } = this.stepAt();
    const b = sampleBall(step, t); this.ball.position.set(b[0], b[1] + BALL_R * 0.45, b[2]);
    this.ball.quaternion.identity(); for (const q of ballTurns(step, t)) this.ball.quaternion.premultiply(this.turn.setFromAxisAngle(this.axis.set(...q.axis), q.angle));
    const lit = step.focus ? step.focus(t) : this.follow;
    const glow = step.glow?.(t) ?? []; const worn = [lit, ...glow].join();
    if (worn !== this.worn || this.snap) { this.home.forEach((h, i) => { h.material.wear(i === lit || glow.includes(i) ? LOOK.star : LOOK.team); }); this.worn = worn; }
    this.lit = lit;
    this.home.forEach((h, i) => h.apply(samplePlayer(step, 'home', i, t), this.ball.position, this.snap));
    this.away.forEach((h, i) => h.apply(samplePlayer(step, 'away', i, t), this.ball.position, this.snap));
    const cut = this.snap || this.fresh; this.snap = this.fresh = false;
    this.pickRing.visible = !!this.picked && this.view !== 'eyes' && !(this.picked.team === 'home' && this.picked.player === lit);
    if (this.picked) { const p = samplePlayer(step, this.picked.team, this.picked.player, t); this.pickRing.position.x = p.x; this.pickRing.position.z = p.z; }
    this.ring.visible = lit !== null && this.home.length > 0;
    if (lit !== null) { const p = samplePlayer(step, 'home', lit, t); this.ring.position.x = p.x; this.ring.position.z = p.z; }
    const zone = zoneOf(this.follow, step.rotations(t)); const pad = step.litZone?.(t) ?? null;
    this.zoneMarks.visible = this.lesson.zones || !!step.pads;
    if (this.zoneMarks.visible) this.pads.forEach(({ disc, label }, z) => {
      const on = !this.lesson.zones ? false : pad ? z === pad : z === zone;
      disc.material.color.set(on ? LOOK.zoneOn : LOOK.zone); disc.material.opacity = on ? 0.36 : 0.2; label.material.opacity = on ? 1 : 0.75;
      // The player standing here already carries this number.
      if (this.named && step.names && this.home.length && this.view !== 'eyes') this.home.forEach((_, i) => { if (step.names!(t, i) !== `spot${z}`) return; const p = samplePlayer(step, 'home', i, t); label.material.opacity *= THREE.MathUtils.smoothstep(Math.hypot(p.x - ZONE_POS[z][0], p.z - ZONE_POS[z][1]), 0.5, 1.4); });
    });
    this.arrowMat.opacity = step.arrows(t) * 0.8;
    const m = step.marks?.find((x) => t >= x.from && t <= x.to); this.mark.visible = !!m;
    if (m) {
      const upright = m.at[1] > 0.5; const age = t - m.from;
      this.mark.position.set(m.at[0], m.at[1] + 0.02, m.at[2]); this.mark.rotation.x = upright ? 0 : -Math.PI / 2;
      this.mark.scale.setScalar(1 + 0.9 * Math.exp(-age * 5)); this.mark.material.color.set(m.good ? LOOK.good : LOOK.bad);
    }
    this.links.forEach((l, i) => {
      const k = step.links?.[i]; l.visible = !!k && this.home.length > 0; if (!k) return;
      const a = samplePlayer(step, 'home', k.a, t); const z = samplePlayer(step, 'home', k.b, t); const long = Math.max(0.01, Math.hypot(z.x - a.x, z.z - a.z) - 0.9);
      l.position.x = (a.x + z.x) / 2; l.position.z = (a.z + z.z) / 2; l.scale.x = long; l.rotation.set(-Math.PI / 2, 0, Math.atan2(-(z.z - a.z), z.x - a.x));
      l.material.color.set(!k.good ? LOOK.link : k.good(t) ? LOOK.good : LOOK.bad);
    });
    this.aim(cut); this.drawTraces(step, t, lit);
    this.tags.forEach((s, i) => {
      const key = this.home.length ? step.tags?.(t, i) ?? (this.view === 'eyes' && this.named ? step.names?.(t, i) : null) : null; s.visible = !!key && !(this.view === 'eyes' && this.seer() === this.home[i]); if (!s.visible || !key) return;
      const p = samplePlayer(step, 'home', i, t); const art = this.tagFor(key, i === lit || glow.includes(i)); if (s.material.map !== art.map) { s.material.map = art.map; s.material.needsUpdate = true; }
      // The same size on screen however far away, like a caption.
      s.position.set(p.x, 2.3 + p.jump, p.z); const far = this.camera.position.distanceTo(s.position); const h = Math.max(this.canvas.clientHeight, 1); const px = h > 500 ? 26 : 21;
      const size = (2 * far * Math.tan((this.camera.fov * Math.PI) / 360) * px) / h; s.scale.set(size * art.wide, size, 1);
    });
    this.drawNames(step, t, lit, glow);
    this.renderer.render(this.scene, this.camera);
    this.opts.onTick({ time: this.time, step: index, zone, hud: hudAt(step, t) });
  }

  // Each player's position in front of their feet, turned to be read from here.
  // On the floor, so it never covers the ball or anyone's hands.
  private drawNames(step: Step, t: number, lit: number | null, glow: number[]) {
    const on = this.home.length > 0 && this.named && this.view !== 'eyes'; const h = Math.max(this.canvas.clientHeight, 1); const px = h > 500 ? 26 : 20;
    const { az, el } = this.cam; const [sx, sz] = [Math.sin(az), Math.cos(az)]; // towards the viewer
    const shown = this.names.flatMap((m, i) => {
      const key = on ? step.names?.(t, i) : null; m.visible = !!key; if (!key) return [];
      const p = samplePlayer(step, 'home', i, t); const art = this.tagFor(key, i === lit || glow.includes(i)); if (m.material.map !== art.map) { m.material.map = art.map; m.material.needsUpdate = true; }
      const far = this.camera.position.distanceTo(m.position.set(p.x, 0, p.z)); const size = (2 * far * Math.tan((this.camera.fov * Math.PI) / 360) * px) / h;
      const deep = size / Math.max(0.45, Math.sin(el)); m.scale.set(size * art.wide, deep, 1); m.rotation.set(-Math.PI / 2, az, 0);
      return [{ m, wide: size * art.wide, deep, x: p.x * sz - p.z * sx, y: p.x * sx + p.z * sz + 0.64 + deep / 2, p }];
    });
    // Two that would overlap slide apart, the nearer one towards the viewer.
    shown.sort((a, b) => a.y - b.y);
    shown.forEach((b, i) => { for (const a of shown.slice(0, i)) { const side = (a.wide + b.wide) / 2 + 0.05 - Math.abs(a.x - b.x); const over = (a.deep + b.deep) / 2 + 0.05 - (b.y - a.y); if (side > 0 && over > 0) b.y += over * THREE.MathUtils.smoothstep(side, 0, 0.3); } });
    for (const { m, x, y } of shown) m.position.set(x * sz + y * sx, 0.02, y * sz - x * sx);
  }

  private aim(cut: boolean) {
    const eyes = this.view === 'eyes' && this.home.length > 0; const fov = eyes ? EYES_FOV / this.zoom : 32;
    if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.near = eyes ? 0.06 : 0.3; this.camera.updateProjectionMatrix(); }
    this.hall.visible = eyes;
    if (eyes) {
      // From the eyes, following the ball the way eyes do: smoothly, and level.
      const at = new THREE.Vector3(); const face = new THREE.Vector3(); this.seer().eyes(at, face);
      const ball = this.ball.position.clone().sub(at); const far = ball.length(); ball.normalize();
      const seen = far > 0.7 && ball.dot(face) > -0.3; const to = seen ? face.lerp(ball, 0.9).normalize() : face;
      if (cut) this.gaze.copy(to); else this.gaze.lerp(to, 0.12).normalize();
      const yaw = Math.atan2(-this.gaze.x, -this.gaze.z) + this.glance.yaw; const up = Math.asin(THREE.MathUtils.clamp(this.gaze.y, -1, 1));
      // Look up no more than it takes to keep the ball in the top of the frame, so the court stays in sight.
      const level = up > 0.12 ? Math.max(0.12, up - 0.44 / this.zoom) : up; const pitch = THREE.MathUtils.clamp(level + this.glance.pitch, -1.3, 1.3);
      this.camera.position.copy(at); this.camera.rotation.set(pitch, yaw, 0, 'YXZ'); return;
    }
    const { az, el } = this.cam; const top = THREE.MathUtils.smoothstep(el, 0.6, 1.4);
    // Far enough that our half fits the frame, whatever its shape.
    const narrow = Math.max(1, 1.15 / this.camera.aspect);
    const dist = THREE.MathUtils.lerp(22 * narrow, 24 * Math.max(1, 0.72 / this.camera.aspect), top) * this.shot.near / this.zoom;
    const target = new THREE.Vector3(this.shot.x, 0.5 + (1 - this.shot.near) + (this.picked ? 0.5 : 0), this.shot.z);
    this.camera.position.set(target.x + Math.sin(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, target.z + Math.cos(az) * Math.cos(el) * dist);
    this.camera.lookAt(target);
  }
}

// A real volleyball: 18 panels in six groups of three, each group turned a
// quarter against its neighbours, with sunken seams. Worked out for every
// point of the ball, so nothing is squeezed at the poles.
function ballTexture() {
  const W = 768; const H = 384; const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const paint = LOOK.ball.map(rgb); const seam = rgb(LOOK.seam); const skin = new ImageData(W, H); const dents = new ImageData(W, H);
  const bend = (a: number, b: number) => Math.atan(a / Math.abs(b)) / (Math.PI / 4); // -1..1 across a group, even all the way
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const th = ((j + 0.5) / H) * Math.PI; const ph = ((i + 0.5) / W) * Math.PI * 2;
    const x = -Math.cos(ph) * Math.sin(th); const y = Math.cos(th); const z = Math.sin(ph) * Math.sin(th); const [ax, ay, az] = [Math.abs(x), Math.abs(y), Math.abs(z)];
    // Across the strips, and along them.
    const [u, v] = ax >= ay && ax >= az ? [bend(y, x), bend(z, x)] : ay >= az ? [bend(z, y), bend(x, y)] : [bend(x, z), bend(y, z)];
    const strip = Math.min(2, Math.floor((u + 1) * 1.5)); const colour = paint[strip === 1 ? 0 : (strip === 0) === (x + y + z > 0) ? 1 : 2];
    const edge = Math.min(Math.abs(Math.abs(u) - 1 / 3), 1 - Math.abs(u), 1 - Math.abs(v)); const line = THREE.MathUtils.smoothstep(edge, 0.012, 0.04);
    const at = (j * W + i) * 4; const deep = 255 * THREE.MathUtils.smoothstep(edge, 0, 0.11);
    for (let k = 0; k < 3; k++) { skin.data[at + k] = THREE.MathUtils.lerp(seam[k], colour[k], line); dents.data[at + k] = deep; }
    skin.data[at + 3] = dents.data[at + 3] = 255;
  }
  const draw = (d: ImageData) => { const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d')!.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t; };
  const map = draw(skin); map.colorSpace = THREE.SRGBColorSpace; return { map, bump: draw(dents) };
}
