import * as THREE from 'three';
import { Human, KitMaterial, loadHuman, type Kit } from './human';
import { BALL_R, COURT, PATH, ZONE_POS, hudAt, lengthOf, WIDE, sampleBall, samplePlayer, zoneOf, type Lesson, type Team, type Zone } from './choreo';
import { learnFigure } from '@/lib/vsbAssets';

export type View = 'court' | 'top' | 'eyes';
export interface Pick { team: Team; player: number }
export interface Tick { time: number; step: number; zone: Zone; hud: string }
interface Options { onTick: (t: Tick) => void; onEnd: () => void; onPick: (p: Pick | null) => void; onZoom: (z: { in: boolean; out: boolean }) => void; onReady: () => void; onFail: () => void; label: (key: string) => string }

const BLUE: Kit = { jersey: '#1470D6', trim: '#F4F1EA', shorts: '#0E1830' };
const ORANGE: Kit = { jersey: '#FF5A1C', trim: '#F4F1EA', shorts: '#0E1830' };
const GREY: Kit = { jersey: '#7C8696', trim: '#C9CED6', shorts: '#23282F' };
const SKIN = ['#B97A50', '#8A5232', '#D9A27A', '#A5683F', '#C98F63', '#6E4028'];
const HAIR = ['#14100E', '#0E0B0A', '#2A1B12', '#120E0C', '#1D1410', '#0C0A09'];

const ZONES: Zone[] = [1, 2, 3, 4, 5, 6];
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
  private arrowMat = new THREE.MeshBasicMaterial({ color: '#F4F1EA', transparent: true, opacity: 0, depthWrite: false });
  private tags: THREE.Sprite[] = []; private tagArt = new Map<string, { map: THREE.Texture; wide: number }>();
  private links: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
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

  constructor(private canvas: HTMLCanvasElement, private lesson: Lesson, private opts: Options) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = new THREE.Color('#0A0D12');
    this.build();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas.parentElement!);
    this.io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.last = 0; this.dirty = true; }); this.io.observe(canvas);
    canvas.addEventListener('pointerdown', this.down); canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up); canvas.addEventListener('pointercancel', this.cancel);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
    this.resize();
    // Number labels use the site's display face; redraw them once it is ready.
    document.fonts?.load('700 100px "Barlow Condensed"').then(() => { if (!this.stopped) { this.drawLabels(); this.tagArt.forEach((a) => a.map.dispose()); this.tagArt.clear(); this.dirty = true; } }).catch(() => {});
    this.frame = requestAnimationFrame(this.loop);
  }

  // Speed and direction: 1 plays, 0.5 is slow, negative goes backwards, 0 stops.
  setRate(rate: number) { this.rate = rate; this.last = 0; this.dirty = true; }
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
    this.arrowMat.dispose();
    this.pads.forEach((p) => p.label.material.map?.dispose()); this.tagArt.forEach((a) => a.map.dispose());
    this.renderer.dispose();
  }

  private own<T extends { dispose: () => void }>(o: T): T { this.owned.push(o); return o; }

  private build() {
    const { scene } = this;
    scene.add(new THREE.HemisphereLight('#CFE4FF', '#1A2634', 1.7));
    const sun = new THREE.DirectionalLight('#FFF6E8', 2.6);
    sun.position.set(5, 13, 7); sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 13, bottom: -13, near: 2, far: 32 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
    const rim = new THREE.DirectionalLight('#5CAEFF', 1.1); rim.position.set(-6, 5, -10);
    scene.add(sun, rim);

    const plane = (w: number, d: number, color: string, y: number, z = 0, x = 0) => {
      const m = new THREE.Mesh(this.own(new THREE.PlaneGeometry(w, d)), this.own(new THREE.MeshStandardMaterial({ color, roughness: 0.85 })));
      m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); return m;
    };
    plane(60, 60, '#04060A', -0.02);
    plane(15, 25, '#0A121D', -0.01);
    plane(9, 18, '#0B4A80', 0);
    // Lines: 5 cm, inside the court.
    const lineMat = this.own(new THREE.MeshBasicMaterial({ color: '#E6E3DC' }));
    const line = (w: number, d: number, x: number, z: number) => {
      const m = new THREE.Mesh(this.own(new THREE.PlaneGeometry(w, d)), lineMat); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.006, z); scene.add(m);
    };
    for (const x of [-4.475, 4.475]) line(0.05, 18, x, 0);
    for (const z of [-8.975, -3, 0, 3, 8.975]) line(9, 0.05, 0, z);

    this.buildNet(); this.buildHall();

    for (const z of ZONES) {
      const [x, pz] = ZONE_POS[z];
      const disc = new THREE.Mesh(this.own(new THREE.CircleGeometry(0.62, 40)), this.own(new THREE.MeshBasicMaterial({ color: '#168BFF', transparent: true, opacity: 0.18, depthWrite: false })));
      disc.rotation.x = -Math.PI / 2; disc.position.set(x, 0.008, pz); this.zoneMarks.add(disc);
      const label = new THREE.Mesh(this.own(new THREE.PlaneGeometry(1, 1)), this.own(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })));
      label.rotation.x = -Math.PI / 2; label.position.set(x - 0.85, 0.012, pz + 0.75); this.zoneMarks.add(label);
      this.pads.set(z, { disc, label });
    }
    this.drawLabels();
    scene.add(this.zoneMarks);

    PATH.forEach((from, i) => this.buildArrow(ZONE_POS[from], ZONE_POS[PATH[(i + 1) % 6]]));

    this.ring = new THREE.Mesh(this.own(new THREE.RingGeometry(0.5, 0.6, 48)), this.own(new THREE.MeshBasicMaterial({ color: '#FF6B2C', transparent: true, depthWrite: false })));
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.016; scene.add(this.ring);
    this.pickRing = new THREE.Mesh(this.own(new THREE.RingGeometry(0.66, 0.71, 48)), this.own(new THREE.MeshBasicMaterial({ color: '#F4F1EA', transparent: true, depthWrite: false })));
    this.pickRing.rotation.x = -Math.PI / 2; this.pickRing.position.y = 0.017; this.pickRing.visible = false; scene.add(this.pickRing);

    // Names above our players' heads, and lines between them on the floor.
    for (let i = 0; i < 6; i++) { const s = new THREE.Sprite(this.own(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }))); s.visible = false; s.renderOrder = 6; this.tags.push(s); scene.add(s); }
    const strip = this.own(new THREE.PlaneGeometry(1, 0.09));
    for (let i = 0; i < Math.max(0, ...this.lesson.steps.map((s) => s.links?.length ?? 0)); i++) { const m = new THREE.Mesh(strip, this.own(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false }))); m.position.y = 0.015; m.visible = false; this.links.push(m); scene.add(m); }

    // Drawn a little oversize: at phone size a true ball is a few pixels.
    this.ball = new THREE.Mesh(this.own(new THREE.SphereGeometry(BALL_R * 1.45, 28, 20)), this.own(new THREE.MeshStandardMaterial({ map: this.own(ballTexture()), roughness: 0.55 })));
    this.ball.castShadow = true; scene.add(this.ball);

    // Where a mistake happens (red) or a good ball lands (green).
    this.mark = new THREE.Mesh(this.own(new THREE.RingGeometry(0.34, 0.46, 48)), this.own(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide })));
    this.mark.visible = false; this.mark.renderOrder = 5; scene.add(this.mark);

    const hitGeo = this.own(new THREE.BoxGeometry(0.75, 1.9, 0.75)); const hitMat = this.own(new THREE.MeshBasicMaterial());
    loadHuman(learnFigure).then((geo) => {
      if (this.stopped) { geo.dispose(); return; }
      this.own(geo);
      for (let i = 0; i < 6; i++) {
        const h = new Human(geo, new KitMaterial(BLUE, SKIN[i], HAIR[i]), hitGeo, hitMat); this.home.push(h); scene.add(h.root);
        const a = new Human(geo, new KitMaterial(GREY, SKIN[(i + 3) % 6], HAIR[(i + 2) % 6]), hitGeo, hitMat); this.away.push(a); scene.add(a.root);
      }
      this.lit = null; this.snap = true; this.dirty = true; this.last = 0; this.opts.onReady();
    }).catch(() => { if (!this.stopped) this.opts.onFail(); });
  }

  private buildNet() {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d')!; g.strokeStyle = 'rgba(244,241,234,0.75)'; g.lineWidth = 3; g.strokeRect(0, 0, 32, 32);
    const tex = this.own(new THREE.CanvasTexture(c)); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(76, 8);
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const net = new THREE.Mesh(this.own(new THREE.PlaneGeometry(9.5, 1)), this.own(new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.6 })));
    net.position.y = COURT.net - 0.5; this.scene.add(net);
    const tape = this.own(new THREE.MeshStandardMaterial({ color: '#F4F1EA', roughness: 0.7 }));
    for (const [y, h] of [[COURT.net - 0.035, 0.07], [COURT.net - 1, 0.05]]) {
      const m = new THREE.Mesh(this.own(new THREE.BoxGeometry(9.5, h, 0.03)), tape); m.position.y = y; this.scene.add(m);
    }
    const post = this.own(new THREE.CylinderGeometry(0.055, 0.055, COURT.net + 0.1, 16)); const steel = this.own(new THREE.MeshStandardMaterial({ color: '#687280', roughness: 0.4, metalness: 0.4 }));
    for (const x of [-5, 5]) { const m = new THREE.Mesh(post, steel); m.position.set(x, (COURT.net + 0.1) / 2, 0); m.castShadow = true; this.scene.add(m); }
  }

  private buildHall() {
    const flat = (color: string) => this.own(new THREE.MeshBasicMaterial({ color }));
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
      const b = new THREE.Mesh(this.own(new THREE.BoxGeometry(w, h, d)), m); b.position.set(x, y, z); this.hall.add(b);
    };
    const wall = flat('#1B2736'); const pad = flat('#0F4C86'); const roof = flat('#121B27'); const beam = flat('#2A394C'); const lamp = flat('#F3F6FA');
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

  private tagFor(key: string) {
    let art = this.tagArt.get(key); if (art) return art;
    const c = document.createElement('canvas'); const g = c.getContext('2d')!; const font = '700 60px "Barlow Condensed", sans-serif'; const text = this.opts.label(key);
    g.font = font; c.width = Math.ceil(g.measureText(text).width) + 44; c.height = 84;
    g.fillStyle = 'rgba(10,13,18,0.88)'; g.beginPath(); g.roundRect(0, 0, c.width, 84, 14); g.fill();
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#F4F1EA'; g.fillText(text, c.width / 2, 45);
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
    const b = sampleBall(step, t); this.ball.position.set(b[0], b[1] + BALL_R * 0.45, b[2]); this.ball.rotation.set(-b[2] * 1.6, 0, -b[0] * 1.6);
    const lit = step.focus ? step.focus(t) : this.follow;
    const glow = step.glow?.(t) ?? []; const worn = [lit, ...glow].join();
    if (worn !== this.worn || this.snap) { this.home.forEach((h, i) => { h.material.wear(i === lit || glow.includes(i) ? ORANGE : BLUE); }); this.worn = worn; }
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
      disc.material.color.set(on ? '#FF6B2C' : '#168BFF'); disc.material.opacity = on ? 0.4 : 0.22; label.material.opacity = on ? 1 : 0.75;
    });
    this.arrowMat.opacity = step.arrows(t) * 0.8;
    const m = step.marks?.find((x) => t >= x.from && t <= x.to); this.mark.visible = !!m;
    if (m) {
      const upright = m.at[1] > 0.5; const age = t - m.from;
      this.mark.position.set(m.at[0], m.at[1] + 0.02, m.at[2]); this.mark.rotation.x = upright ? 0 : -Math.PI / 2;
      this.mark.scale.setScalar(1 + 0.9 * Math.exp(-age * 5)); this.mark.material.color.set(m.good ? '#4ADE80' : '#FF4D4D');
    }
    this.links.forEach((l, i) => {
      const k = step.links?.[i]; l.visible = !!k && this.home.length > 0; if (!k) return;
      const a = samplePlayer(step, 'home', k.a, t); const z = samplePlayer(step, 'home', k.b, t); const long = Math.max(0.01, Math.hypot(z.x - a.x, z.z - a.z) - 0.9);
      l.position.x = (a.x + z.x) / 2; l.position.z = (a.z + z.z) / 2; l.scale.x = long; l.rotation.set(-Math.PI / 2, 0, Math.atan2(-(z.z - a.z), z.x - a.x));
      l.material.color.set(!k.good ? '#F4F1EA' : k.good(t) ? '#4ADE80' : '#FF4D4D');
    });
    this.aim(cut);
    this.tags.forEach((s, i) => {
      const key = this.home.length ? step.tags?.(t, i) : null; s.visible = !!key && !(this.view === 'eyes' && this.seer() === this.home[i]); if (!s.visible || !key) return;
      const p = samplePlayer(step, 'home', i, t); const art = this.tagFor(key); if (s.material.map !== art.map) { s.material.map = art.map; s.material.needsUpdate = true; }
      // The same size on screen however far away, like a caption.
      s.position.set(p.x, 2.3 + p.jump, p.z); const far = this.camera.position.distanceTo(s.position); const h = Math.max(this.canvas.clientHeight, 1); const px = h > 500 ? 26 : 21;
      const size = (2 * far * Math.tan((this.camera.fov * Math.PI) / 360) * px) / h; s.scale.set(size * art.wide, size, 1);
    });
    this.renderer.render(this.scene, this.camera);
    this.opts.onTick({ time: this.time, step: index, zone, hud: hudAt(step, t) });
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

function ballTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d')!;
  ['#F4F1EA', '#F2C230', '#2456A6', '#F4F1EA', '#F2C230', '#2456A6'].forEach((col, i) => { g.fillStyle = col; g.fillRect((i * 256) / 6, 0, 256 / 6 + 1, 128); });
  g.strokeStyle = 'rgba(10,13,18,0.35)'; g.lineWidth = 2;
  for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo((i * 256) / 6, 0); g.lineTo((i * 256) / 6, 128); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
