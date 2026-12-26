// --== CORNER CUBE: SHOWS WHICH WAY THE CAMERA FACES ==--
const FACES = {
  FRONT: ["", [1, 0, 0], [0, -1, 0], [0, 0, 1]],
  BACK: ["rotateY(180deg)", [-1, 0, 0], [0, -1, 0], [0, 0, -1]],
  RIGHT: ["rotateY(90deg)", [0, 0, -1], [0, -1, 0], [1, 0, 0]],
  LEFT: ["rotateY(-90deg)", [0, 0, 1], [0, -1, 0], [-1, 0, 0]],
  TOP: ["rotateX(90deg)", [1, 0, 0], [0, 0, 1], [0, 1, 0]],
  BOTTOM: ["rotateX(-90deg)", [1, 0, 0], [0, 0, -1], [0, -1, 0]],
};

export class Cube {
  constructor(v) {
    this.v = v;
    const box = this.box = document.createElement("div"), turn = this.turn = document.createElement("div");
    box.id = "cube";
    box.append(turn);
    for (const [name, [css, right, down, out]] of Object.entries(FACES)) {
      const f = document.createElement("div"), t = document.createElement("span");
      f.style.transform = `${css} translateZ(var(--half))`;
      t.textContent = name;
      for (const y of [-1, 0, 1]) for (const x of [-1, 0, 1]) {
        const c = document.createElement("i");
        c.dir = null;
        c.to = out.map((n, k) => n + right[k] * x + down[k] * y);
        c.title = x || y ? "" : name;
        f.append(c);
      }
      f.append(t);
      turn.append(f);
    }
    box.onpointerdown = e => { box.setPointerCapture(e.pointerId); this.drag = { to: e.target.to, x: e.clientX, y: e.clientY, moved: 0 }; };
    box.onpointermove = e => this.move(e);
    box.onpointerup = () => { const d = this.drag; this.drag = null; if (d && d.moved < 4 && d.to) this.go(d.to); };
    box.onpointercancel = () => { this.drag = null; };
    document.body.append(box);
  }

  // -= Straight up or down needs a hair of depth to keep the front at the bottom =-
  go([x, y, z]) { this.v.frame([x, y, x || z ? z : 1e-4]); }

  move(e) {
    const d = this.drag, { mover } = this.v;
    if (!d) return;
    const x = e.clientX - d.x, y = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY;
    d.moved += Math.abs(x) + Math.abs(y);
    if (d.moved < 4) return;
    mover.glide = null;
    mover.turn(x * 0.015, y * 0.015, mover.target);
    mover.stay();
  }

  // -= Follow the camera; the page's y axis points down =-
  draw() {
    const e = this.v.cam.matrixWorld.elements, s = this.v.model?.back ? -1 : 1, n = i => e[i].toFixed(4);
    const key = `matrix3d(${s * n(0)},${-s * n(4)},${s * n(8)},0,${-n(1)},${n(5)},${-n(9)},0,${s * n(2)},${-s * n(6)},${s * n(10)},0,0,0,0,1)`;
    if (key !== this.key) this.turn.style.transform = this.key = key;
  }
}
