// --== MOVING AROUND: APP WINDOW ONLY, THE PREVIEW KEEPS THREE'S ORBIT CONTROLS ==--
import * as THREE from "three";

const UP = new THREE.Vector3(0, 1, 0), LIMIT = Math.PI / 2 - 0.001, WINDOW = 9;
const MOVE = { KeyW: [0, 0, -1], KeyS: [0, 0, 1], KeyA: [-1, 0, 0], KeyD: [1, 0, 0], KeyQ: [0, -1, 0], KeyE: [0, 1, 0] };
const still = matchMedia("(prefers-reduced-motion: reduce)");

export class Mover {
  constructor(cam, canvas, scene, hidden, gl, prefs, changed) {
    Object.assign(this, { cam, canvas, scene, hidden, gl, prefs, changed });
    this.target = new THREE.Vector3();
    this.box = new THREE.Box3();
    this.size = 1;
    this.push = new THREE.Vector3();
    this.speed = new THREE.Vector3();
    this.keys = new Set();
    this.fingers = new Map();
    this.pivot = new THREE.Vector3();
    this.drag = this.glide = null;
    cam.rotation.order = "YXZ";
    canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", e => this.press(e));
    canvas.addEventListener("pointermove", e => this.move(e));
    for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(n, e => this.release(e));
    canvas.addEventListener("wheel", e => this.wheel(e), { passive: false });
    canvas.addEventListener("contextmenu", e => e.preventDefault());
    addEventListener("blur", () => { this.keys.clear(); this.fast = false; });
    addEventListener("keyup", e => { this.keys.delete(e.code); this.fast = e.shiftKey; });
  }

  // -= Part of the window a point is in; the tools narrow it when two models share it =-
  area() { return this.canvas.getBoundingClientRect(); }

  // -= The whole model: sets speeds and how far away is too far =-
  fit(box) {
    this.box.copy(box);
    this.size = box.getSize(new THREE.Vector3()).length() || 1;
    this.box.getCenter(this.target);
    this.push.set(0, 0, 0); this.speed.set(0, 0, 0);
  }

  // -= Distance in front of the camera to the surface nearest a screen point =-
  depth(x, y) {
    const { gl, cam, scene } = this, r = this.area(x), half = WINDOW >> 1;
    this.eye ??= new THREE.WebGLRenderTarget(WINDOW, WINDOW, { type: THREE.FloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
    this.ink ??= new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, blending: THREE.NoBlending });
    this.before?.(x);
    const back = scene.background, old = gl.getClearColor(new THREE.Color()), alpha = gl.getClearAlpha(), px = new Float32Array(WINDOW * WINDOW * 4);
    this.clip();
    cam.setViewOffset(r.width, r.height, x - r.left - half, y - r.top - half, WINDOW, WINDOW);
    scene.background = null; scene.overrideMaterial = this.ink; this.hidden.visible = false;
    gl.setClearColor(0, 0); gl.setRenderTarget(this.eye);
    gl.clear(); gl.render(scene, cam);
    gl.readRenderTargetPixels(this.eye, 0, 0, WINDOW, WINDOW, px);
    gl.setRenderTarget(null); gl.setClearColor(old, alpha);
    scene.background = back; scene.overrideMaterial = null; this.hidden.visible = true;
    cam.clearViewOffset();
    this.after?.();
    let best = 0, near = Infinity;
    for (let i = 0; i < WINDOW * WINDOW; i++) {
      const v = px[i * 4], d = (i % WINDOW - half) ** 2 + (Math.floor(i / WINDOW) - half) ** 2;
      if (v > 0 && d < near) { near = d; best = v; }
    }
    if (!best) return null;
    const { near: n, far: f } = cam;
    return n * f / (f - (1 - best) * (f - n));
  }

  // -= Point on the ray under the cursor, on a surface or level with the model's middle =-
  under(x, y) {
    const r = this.area(x), hit = this.depth(x, y), fwd = this.cam.getWorldDirection(new THREE.Vector3());
    const ray = new THREE.Vector3((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2, 0.5).unproject(this.cam).sub(this.cam.position).normalize();
    const deep = hit ?? Math.max(this.target.clone().sub(this.cam.position).dot(fwd), this.size * 0.1);
    return { hit: hit !== null, deep, ray, point: this.cam.position.clone().addScaledVector(ray, deep / ray.dot(fwd)) };
  }

  // --== MOUSE AND TOUCH ==--
  press(e) {
    this.canvas.setPointerCapture(e.pointerId);
    this.glide = null; this.push.set(0, 0, 0);
    this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.fingers.size === 2) { this.drag = null; this.pinch = this.span(); return; }
    if (this.fingers.size > 2 || this.drag) return;
    const pan = e.button === 1 || e.button === 0 && e.shiftKey || e.button === 2 && this.prefs.right === "pan";
    const u = this.under(e.clientX, e.clientY);
    this.drag = { id: e.pointerId, kind: pan ? "pan" : e.button === 2 ? "look" : "turn", x: e.clientX, y: e.clientY, deep: u.deep };
    this.pivot.copy(u.hit ? u.point : this.target);
    if (e.button === 1) e.preventDefault();
  }
  span() {
    const [a, b] = [...this.fingers.values()];
    return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, u: this.pinch?.u || this.under((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) };
  }
  move(e) {
    if (!this.fingers.has(e.pointerId)) return;
    this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.fingers.size === 2 && this.pinch) {
      const was = this.pinch, now = this.span(), left = was.u.point.clone().sub(this.cam.position);
      this.slide(now.x - was.x, now.y - was.y, was.u.deep);
      this.cam.position.addScaledVector(left, 1 - was.d / now.d);
      this.pinch = now;
      return this.stay();
    }
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    const x = e.clientX - d.x, y = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY;
    if (d.kind === "pan") this.slide(x, y, d.deep);
    else if (d.kind === "look") this.turn(x * 0.003, y * 0.003);
    else this.turn(x * 0.0065, y * 0.0065, this.pivot);
    this.stay();
  }
  release(e) {
    this.fingers.delete(e.pointerId);
    this.pinch = null;
    if (this.drag?.id === e.pointerId) this.drag = null;
  }

  // -= Each notch covers a share of the way to the surface, never less than a small step =-
  wheel(e) {
    e.preventDefault();
    const n = THREE.MathUtils.clamp(e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1) / (e.ctrlKey ? 20 : 100), -4, 4);
    if (this.drag?.kind === "look") {
      this.prefs.speed = THREE.MathUtils.clamp((this.prefs.speed || 1) * 1.2 ** -n, 0.05, 20);
      return this.changed(this.prefs.speed);
    }
    this.glide = null;
    const u = this.under(e.clientX, e.clientY), least = this.size * 0.02;
    const away = Math.max(u.point.distanceTo(this.cam.position) - this.push.dot(u.ray), 0);
    this.push.addScaledVector(u.ray, n < 0 ? Math.max(away * (1 - 0.82 ** -n), least * -n) : -Math.max(away * (0.82 ** -n - 1), least * n));
  }

  // --== CAMERA ==--
  slide(x, y, deep) {
    const k = 2 * deep * Math.tan(this.cam.fov * Math.PI / 360) / this.canvas.clientHeight;
    this.cam.position.add(new THREE.Vector3(-x * k, y * k, 0).applyQuaternion(this.cam.quaternion));
  }
  // -= Turn in place, or carry the camera around a point =-
  turn(yaw, pitch, about) {
    const { cam } = this, was = cam.quaternion.clone().invert(), local = about && cam.position.clone().sub(about).applyQuaternion(was);
    cam.rotation.set(THREE.MathUtils.clamp(cam.rotation.x - pitch, -LIMIT, LIMIT), cam.rotation.y - yaw, 0);
    if (about) cam.position.copy(about).add(local.applyQuaternion(cam.quaternion));
  }
  // -= Keep the model within reach =-
  stay() {
    const { cam } = this, off = cam.position.clone().sub(this.target);
    if (off.length() > this.size * 40) cam.position.copy(this.target).add(off.setLength(this.size * 40));
    this.changed();
  }
  place(pos, dir, now) {
    const to = { pos: pos.clone(), x: THREE.MathUtils.clamp(-Math.asin(dir.y), -LIMIT, LIMIT), y: Math.atan2(dir.x, dir.z) };
    this.push.set(0, 0, 0);
    if (now || still.matches) { this.glide = null; this.cam.position.copy(to.pos); this.cam.rotation.set(to.x, to.y, 0); return this.changed(); }
    const r = this.cam.rotation, turn = Math.atan2(Math.sin(to.y - r.y), Math.cos(to.y - r.y));
    this.glide = { t: 0, a: this.cam.position.clone(), b: to.pos, x: r.x, dx: to.x - r.x, y: r.y, dy: turn };
  }
  // -= Double click: bring a spot to the middle, closer =-
  visit(x, y) {
    const u = this.under(x, y);
    if (!u.hit) return;
    const back = this.cam.getWorldDirection(new THREE.Vector3()).negate();
    this.place(u.point.clone().addScaledVector(back, Math.max(u.deep * 0.45, this.size * 0.01)), back);
  }
  key(e) {
    this.fast = e.shiftKey;
    if (!MOVE[e.code]) return false;
    this.keys.add(e.code);
    this.glide = null;
    return true;
  }

  // -= One frame: glide, wheel, keys, spin =-
  update(dt) {
    const { cam, glide: g } = this;
    if (g) {
      g.t = Math.min(g.t + dt / 0.28, 1);
      const k = 1 - (1 - g.t) ** 3;
      cam.position.lerpVectors(g.a, g.b, k);
      cam.rotation.set(g.x + g.dx * k, g.y + g.dy * k, 0);
      if (g.t === 1) this.glide = null;
      this.changed();
    }
    if (this.push.lengthSq() > (this.size * 1e-6) ** 2) {
      const part = this.push.clone().multiplyScalar(1 - Math.exp(-dt * 18));
      cam.position.add(part); this.push.sub(part);
      this.stay();
    }
    const go = new THREE.Vector3(), lift = new THREE.Vector3();
    for (const k of this.keys) { const [x, y, z] = MOVE[k]; go.x += x; lift.y += y; go.z += z; }
    go.applyQuaternion(cam.quaternion).add(lift).clampLength(0, 1).multiplyScalar((this.size * 0.3 + this.box.distanceToPoint(cam.position) * 0.6) * (this.prefs.speed || 1) * (this.fast ? 3 : 1));
    this.speed.lerp(go, 1 - Math.exp(-dt * 14));
    if (this.speed.lengthSq() > (this.size * 1e-4) ** 2) { cam.position.addScaledVector(this.speed, dt); this.stay(); }
    if (this.autoRotate && !this.drag && !this.glide) { this.turn(-dt * 0.21, 0, this.target); this.changed(); }
  }

  // -= Near and far planes: close work inside the model, no flicker outside =-
  clip() {
    const { cam } = this;
    cam.near = Math.max(this.box.distanceToPoint(cam.position) * 0.1, this.size * 2e-4);
    cam.far = cam.position.distanceTo(this.target) + this.size * 12;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
