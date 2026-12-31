// Draws designs as thread, and the hoop on its cutting mat. Design coordinates are 0.1 mm.

function shade(hex, by) {
  const n = parseInt(hex.slice(1), 16);
  const part = (shift) => {
    const c = (n >> shift) & 255;
    return Math.round(by < 0 ? c * (1 + by) : c + (255 - c) * by);
  };
  return `rgb(${part(16)},${part(8)},${part(0)})`;
}

/** Stroke every block twice, a dark edge and a lit core, so rows of stitches read as thread. */
export function drawDesign(ctx, design, cx, cy, pxPerMm, turned = false) {
  const [x0, y0, x1, y1] = design.box;
  ctx.save();
  ctx.translate(cx, cy);
  if (turned) ctx.rotate(Math.PI / 2);
  ctx.scale(pxPerMm / 10, pxPerMm / 10);
  ctx.translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const thinnest = 7 / pxPerMm;
  for (const block of design.blocks) {
    const path = new Path2D();
    for (const run of block.runs) {
      path.moveTo(run[0], run[1]);
      for (let i = 2; i < run.length; i += 2) path.lineTo(run[i], run[i + 1]);
    }
    ctx.strokeStyle = shade(block.color, -0.3);
    ctx.lineWidth = Math.max(4.4, thinnest);
    ctx.stroke(path);
    ctx.strokeStyle = shade(block.color, 0.12);
    ctx.lineWidth = Math.max(2.2, thinnest * 0.55);
    ctx.stroke(path);
  }
  ctx.restore();
}

/** Match the canvas to its CSS size and the screen's pixel density. */
export function prepare(canvas, width, height) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}

export function drawThumb(canvas, design) {
  const size = 132;
  const ctx = prepare(canvas, size, size);
  const scale = (size - 20) / Math.max(design.widthMm, design.heightMm, 1);
  drawDesign(ctx, design, size / 2, size / 2, scale);
}

function weave(ctx) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 6;
  const t = tile.getContext("2d");
  t.fillStyle = "#f1f3f1";
  t.fillRect(0, 0, 6, 6);
  t.fillStyle = "#e3e8e5";
  t.fillRect(0, 0, 3, 3);
  t.fillRect(3, 3, 3, 3);
  return ctx.createPattern(tile, "repeat");
}

export function drawStage(canvas, hoop, design, fitting) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const ctx = prepare(canvas, width, height);
  // Long hoops lie on their side, as they do on the machine arm.
  const w = Math.max(hoop.widthMm, hoop.heightMm);
  const h = Math.min(hoop.widthMm, hoop.heightMm);
  const flipped = hoop.heightMm > hoop.widthMm;
  const needed = design ? [design.widthMm, design.heightMm] : [0, 0];
  if (flipped !== (fitting === "turned")) needed.reverse();
  const scale = Math.min((width - 90) / Math.max(w, needed[0]), (height - 90) / Math.max(h, needed[1]));
  const cx = width / 2;
  const cy = height / 2 + 4;

  ctx.fillStyle = "#14584a";
  ctx.fillRect(0, 0, width, height);
  // The mat's grid is to scale: one square is 10 mm, a strong line every 50 mm.
  const step = 10 * scale;
  ctx.font = "11px ui-monospace, Consolas, monospace";
  for (const [size, centre, vertical] of [[width, cx, true], [height, cy, false]]) {
    const half = Math.ceil(size / 2 / step) + 1;
    for (let i = -half; i <= half; i += 1) {
      const at = Math.round(centre + i * step) + 0.5;
      const strong = i % 5 === 0;
      ctx.strokeStyle = strong ? "rgba(242,205,80,.5)" : "rgba(242,205,80,.16)";
      ctx.beginPath();
      if (vertical) { ctx.moveTo(at, 0); ctx.lineTo(at, height); } else { ctx.moveTo(0, at); ctx.lineTo(width, at); }
      ctx.stroke();
      if (strong && at > 30 && at < size - 30) {
        ctx.fillStyle = "#f2d264";
        if (vertical) ctx.fillText(String(Math.abs(i) * 10), at + 3, height - 6);
        else ctx.fillText(String(Math.abs(i) * 10), 5, at - 4);
      }
    }
  }

  const x = cx - (w * scale) / 2;
  const y = cy - (h * scale) / 2;
  const ring = 13;
  const radius = Math.min(26, h * scale * 0.14);
  ctx.save();
  ctx.shadowColor = "rgba(0,20,15,.5)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 9;
  ctx.fillStyle = "#c9d2d6";
  ctx.beginPath();
  ctx.roundRect(x - ring, y - ring, w * scale + ring * 2, h * scale + ring * 2, radius + ring);
  ctx.roundRect(cx - 17, y - ring - 13, 34, 18, 4);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = "#8d9aa0";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x - ring / 2, y - ring / 2, w * scale + ring, h * scale + ring, radius + ring / 2);
  ctx.moveTo(cx, y - ring - 12);
  ctx.lineTo(cx, y - ring + 4);
  ctx.stroke();
  ctx.fillStyle = weave(ctx);
  ctx.beginPath();
  ctx.roundRect(x, y, w * scale, h * scale, radius);
  ctx.fill();
  if (design) drawDesign(ctx, design, cx, cy, scale, flipped !== (fitting === "turned"));
}
