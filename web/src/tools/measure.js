// --== MEASURE: TWO CLICKS, ONE DISTANCE ==--
const SVG = "http://www.w3.org/2000/svg", SNAP = 9;
export const short = n => String(+n.toPrecision(4));

export class Measure {
  constructor(v, tools) {
    Object.assign(this, { v, tools, points: [], side: 0, on: false });
    const svg = this.svg = document.createElementNS(SVG, "svg");
    svg.id = "ruler";
    this.line = svg.appendChild(document.createElementNS(SVG, "line"));
    this.dots = [0, 1].map(() => { const c = svg.appendChild(document.createElementNS(SVG, "circle")); c.setAttribute("r", 4); return c; });
    this.tag = document.createElement("div");
    this.tag.id = "length";
    document.body.append(svg, this.tag);
    this.clear();
  }
  clear() { this.points = []; this.svg.style.display = this.tag.style.display = "none"; this.tools.tell?.("measure", "CLICK TWO POINTS"); }

  // -= A corner close to the cursor wins over the bare surface =-
  corner(hit, e) {
    const { THREE } = window.viewerKit, o = hit.object;
    let best = hit.point, near = SNAP;
    if (!hit.face) return best;
    for (const i of [hit.face.a, hit.face.b, hit.face.c]) {
      const p = o.getVertexPosition(i, new THREE.Vector3());
      if (o.isInstancedMesh) { const m = new THREE.Matrix4(); o.getMatrixAt(hit.instanceId, m); p.applyMatrix4(m); }
      p.applyMatrix4(o.matrixWorld);
      const s = this.tools.project(p, this.tools.half(e.clientX)), d = Math.hypot(s.x - e.clientX, s.y - e.clientY);
      if (d < near && !this.tools.gone(p)) { near = d; best = p; }
    }
    return best;
  }

  click(e) {
    const { tools, v } = this, side = tools.half(e.clientX), hit = tools.hit(e);
    let p = hit && this.corner(hit, e);
    if (!p) { const u = v.mover.under(e.clientX, e.clientY); if (u.hit) p = u.point; }
    if (!p) return v.note("NOTHING THERE");
    if (this.points.length === 2 || side !== this.side) this.points = [];
    if (this.points[0]?.distanceTo(p) < 1e-9 * v.mover.size) return;
    this.side = side;
    this.points.push(p.clone());
    v.redraw();
    if (this.points.length < 2) return tools.tell("measure", "CLICK THE SECOND POINT");
    const d = p.clone().sub(this.points[0]).divideScalar(side ? tools.pair.scale : 1);
    this.length = d.length();
    this.tag.textContent = short(this.length);
    tools.tell("measure", `${short(this.length)}   W ${short(Math.abs(d.x))}  H ${short(Math.abs(d.y))}  D ${short(Math.abs(d.z))}`);
  }

  // -= Keep the drawing on its two points =-
  draw() {
    const [a, b] = this.points, { line, dots, tag, svg } = this;
    svg.style.display = a ? "" : "none";
    if (!a) return;
    const ends = b ? this.tools.segment(a, b, this.side) : null, one = p => this.tools.project(p, this.side);
    dots.forEach((c, i) => {
      const p = this.points[i] && one(this.points[i]);
      c.style.display = p?.front ? "" : "none";
      if (p) { c.setAttribute("cx", p.x); c.setAttribute("cy", p.y); }
    });
    line.style.display = tag.style.display = ends ? "" : "none";
    if (!ends) return;
    const [s, t] = ends;
    line.setAttribute("x1", s.x); line.setAttribute("y1", s.y); line.setAttribute("x2", t.x); line.setAttribute("y2", t.y);
    tag.style.transform = `translate(-50%, -50%) translate(${(s.x + t.x) / 2}px, ${(s.y + t.y) / 2}px)`;
  }
}
