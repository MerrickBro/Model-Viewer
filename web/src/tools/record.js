// --== ONE FULL TURN AS A GIF OR A VIDEO ==--
import { GIFEncoder, quantize, applyPalette } from "gifenc";
import { Muxer, ArrayBufferTarget } from "mp4-muxer";

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const pause = () => new Promise(r => setTimeout(r));

// -= Keep the window's shape, limit the long side, even numbers for the video =-
const fit = (canvas, most) => { const k = Math.min(most / Math.max(canvas.width, canvas.height), 1); return [canvas.width, canvas.height].map(n => Math.max(2, Math.round(n * k / 2) * 2)); };

// -= Colors shared by every frame, dithered so the background stays smooth =-
export async function gif(canvas, turn, alive, count = 72) {
  const [w, h] = fit(canvas, 640), c = new OffscreenCanvas(w, h), x = c.getContext("2d", { willReadFrequently: true }), out = GIFEncoder();
  const grab = at => { turn(at, w, h); x.drawImage(canvas, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
  const mix = new Uint8Array(w * h * 4);
  for (let i = 0; i < 4; i++) { const f = new Uint32Array(grab(i / 4).buffer), m = new Uint32Array(mix.buffer); for (let p = i; p < f.length; p += 4) m[p] = f[p]; }
  const colors = quantize(mix, 255), none = colors.length;
  let last = null;
  for (let i = 0; i < count; i++) {
    if (!alive(i / count)) return null;
    const d = grab(i / count);
    for (let p = 0, k = 0; p < d.length; p += 4, k++) { const t = (BAYER[(k / w & 3) * 4 + (k % w & 3)] - 7.5) * 0.45; d[p] += t; d[p + 1] += t; d[p + 2] += t; }
    const now = applyPalette(d, colors), put = now.slice();
    if (last) for (let k = 0; k < put.length; k++) if (now[k] === last[k]) put[k] = none;
    out.writeFrame(put, w, h, { palette: i ? undefined : [...colors, [0, 0, 0]], delay: 50, transparent: !!i, transparentIndex: none, dispose: 1 });
    last = now;
    await pause();
  }
  out.finish();
  return new Blob([out.bytes()], { type: "image/gif" });
}

export async function video(canvas, turn, alive, count = 180, fps = 30) {
  const [w, h] = fit(canvas, 1920), base = { width: w, height: h, bitrate: Math.round(w * h * fps * 0.2), framerate: fps };
  let kind = null;
  for (const [codec, box] of [["avc1.640028", "avc"], ["avc1.42e028", "avc"], ["vp09.00.40.08", "vp9"]]) {
    if (!kind && window.VideoEncoder && (await VideoEncoder.isConfigSupported({ ...base, codec }).catch(() => ({}))).supported) kind = { codec, box };
  }
  if (!kind) throw new Error("this PC has no video encoder");
  const target = new ArrayBufferTarget(), mux = new Muxer({ target, video: { codec: kind.box, width: w, height: h, frameRate: fps }, fastStart: "in-memory" });
  let bad = null;
  const enc = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: e => { bad = e; } });
  enc.configure({ ...base, codec: kind.codec });
  for (let i = 0; i < count; i++) {
    if (bad) throw bad;
    if (!alive(i / count)) { enc.close(); return null; }
    turn(i / count, w, h);
    const f = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
    enc.encode(f, { keyFrame: i % 60 === 0 });
    f.close();
    do await pause(); while (enc.encodeQueueSize > 4);
  }
  await enc.flush();
  if (bad) throw bad;
  enc.close();
  mux.finalize();
  return new Blob([target.buffer], { type: "video/mp4" });
}
