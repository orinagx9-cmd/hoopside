// Reads embroidery files in the browser. Nothing is uploaded.
// Format knowledge follows pyembroidery (MIT, see THIRD-PARTY-pyembroidery.txt).
// All coordinates are in 0.1 mm, x to the right and y down.
import { PEC_THREADS, JEF_THREADS } from "./threads.js";

const PALETTE = ["#c8452f", "#e0a526", "#2c7a6b", "#33508f", "#8a3f7a", "#6d7f35", "#d97a8a", "#4c3a2f"];

/** Collects stitches into colour blocks and keeps the needle position. */
class Recorder {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.blocks = [{ runs: [] }];
    this.run = null;
    this.stitches = 0;
    this.trims = 0;
    this.box = [Infinity, Infinity, -Infinity, -Infinity];
  }

  stitch(dx, dy) {
    if (!this.run) {
      this.run = [this.x, this.y];
      this.blocks[this.blocks.length - 1].runs.push(this.run);
    }
    this.x += dx;
    this.y += dy;
    this.run.push(this.x, this.y);
    this.stitches += 1;
    const b = this.box;
    if (this.x < b[0]) b[0] = this.x;
    if (this.y < b[1]) b[1] = this.y;
    if (this.x > b[2]) b[2] = this.x;
    if (this.y > b[3]) b[3] = this.y;
  }

  move(dx, dy) {
    this.x += dx;
    this.y += dy;
    this.run = null;
  }

  trim() {
    this.run = null;
    this.trims += 1;
  }

  color() {
    this.run = null;
    // Two colour changes with no stitch between them are one change for the person at the machine.
    if (this.blocks[this.blocks.length - 1].runs.length) this.blocks.push({ runs: [] });
    else this.skipped = (this.skipped || 0) + 1;
  }

  finish(format, threads) {
    if (!this.stitches) throw new Error("No stitches found in this file.");
    const blocks = this.blocks.filter((block) => block.runs.length);
    const known = threads.length >= blocks.length;
    blocks.forEach((block, i) => {
      const thread = known ? threads[i] : null;
      block.color = thread ? thread[0] : PALETTE[i % PALETTE.length];
      block.thread = thread ? thread[1] || thread[0] : `Colour ${i + 1}`;
    });
    const [x0, y0, x1, y1] = this.box;
    return { format, blocks, colorsKnown: known, stitches: this.stitches, box: this.box, widthMm: (x1 - x0) / 10, heightMm: (y1 - y0) / 10 };
  }
}

const s8 = (b) => (b > 127 ? b - 256 : b);

function readDst(bytes) {
  const r = new Recorder();
  if (bytes.length < 515) throw new Error("This DST file is cut short.");
  const bit = (b, n) => (b >> n) & 1;
  for (let p = 512; p + 2 < bytes.length; p += 3) {
    const [a, b, c] = [bytes[p], bytes[p + 1], bytes[p + 2]];
    const dx = 81 * (bit(c, 2) - bit(c, 3)) + 27 * (bit(b, 2) - bit(b, 3)) + 9 * (bit(a, 2) - bit(a, 3)) + 3 * (bit(b, 0) - bit(b, 1)) + bit(a, 0) - bit(a, 1);
    const dy = -(81 * (bit(c, 5) - bit(c, 4)) + 27 * (bit(b, 5) - bit(b, 4)) + 9 * (bit(a, 5) - bit(a, 4)) + 3 * (bit(b, 7) - bit(b, 6)) + bit(a, 7) - bit(a, 6));
    if ((c & 0xf3) === 0xf3) break;
    if ((c & 0xc3) === 0xc3) { r.color(); r.move(dx, dy); }
    else if ((c & 0x83) === 0x83 || (c & 0x43) === 0x43) r.move(dx, dy);
    else r.stitch(dx, dy);
  }
  return r.finish("DST", []);
}

function readExp(bytes) {
  const r = new Recorder();
  for (let p = 0; p + 1 < bytes.length;) {
    if (bytes[p] !== 0x80) { r.stitch(s8(bytes[p]), -s8(bytes[p + 1])); p += 2; continue; }
    const control = bytes[p + 1];
    if (p + 3 >= bytes.length) break;
    const [x, y] = [s8(bytes[p + 2]), -s8(bytes[p + 3])];
    p += 4;
    if (control === 0x80) r.trim();
    else if (control === 0x02) r.stitch(x, y);
    else if (control === 0x04) r.move(x, y);
    else if (control === 0x01) { r.color(); r.move(x, y); }
    else break;
  }
  return r.finish("EXP", []);
}

function readJef(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = view.getUint32(0, true);
  const count = view.getUint32(24, true);
  if (start < 116 || start >= bytes.length || count > 500) throw new Error("This JEF file is damaged.");
  const slots = [];
  for (let i = 0; i < count; i += 1) {
    const index = Math.abs(view.getInt32(116 + 4 * i, true));
    slots.push(index ? JEF_THREADS[index % JEF_THREADS.length] : null);
  }
  const r = new Recorder();
  let slot = 1;
  for (let p = start; p + 1 < bytes.length;) {
    if (bytes[p] !== 0x80) { r.stitch(s8(bytes[p]), -s8(bytes[p + 1])); p += 2; continue; }
    const control = bytes[p + 1];
    if (p + 3 >= bytes.length || control === 0x10) break;
    const [x, y] = [s8(bytes[p + 2]), -s8(bytes[p + 3])];
    p += 4;
    if (control === 0x02) r.move(x, y);
    else if (control === 0x01) {
      // Slot 0 in the thread list means "stop here", not a new colour.
      if (slots[slot] === null) slots.splice(slot, 1);
      else { r.color(); slot += 1; }
    } else break;
  }
  return r.finish("JEF", slots.filter(Boolean));
}

function pesThreads(bytes, version) {
  // Thread names live in the header from version 5 on; the gaps differ per version.
  const gaps = { "0050": [24, 24], "0055": [24, 24], "0056": [24, 24], "0060": [36, 24], "0070": [36, 24], "0080": [38, 26], "0090": [14, 30, 34], "0100": [14, 38, 34] }[version];
  if (!gaps) return [];
  let p = 16;
  const text = () => {
    const n = bytes[p];
    const value = new TextDecoder("latin1").decode(bytes.subarray(p + 1, p + 1 + n));
    p += 1 + n;
    return value;
  };
  for (let i = 0; i < 5; i += 1) text();
  gaps.forEach((gap, i) => { p += gap; if (i < gaps.length - 1) text(); });
  const u16 = () => { p += 2; return bytes[p - 2] | (bytes[p - 1] << 8); };
  if (u16() || u16() || u16()) return [];
  const threads = [];
  const count = u16();
  for (let i = 0; i < count && p < bytes.length; i += 1) {
    text();
    const hex = "#" + [0, 1, 2].map((k) => bytes[p + k].toString(16).padStart(2, "0")).join("");
    p += 8;
    const name = text();
    text();
    text();
    threads.push([hex, name]);
  }
  return threads;
}

function readPes(bytes) {
  const magic = new TextDecoder("latin1").decode(bytes.subarray(0, 8));
  let start = 8;
  let chart = [];
  if (magic.startsWith("#PES")) {
    start = new DataView(bytes.buffer, bytes.byteOffset).getUint32(8, true);
    try { chart = pesThreads(bytes, magic.slice(4)); } catch { chart = []; }
  } else if (magic !== "#PEC0001") throw new Error("This is not a PES file.");
  const colorCount = (bytes[start + 48] + 1) & 0xff;
  const codes = bytes.subarray(start + 49, start + 49 + colorCount);
  let threads;
  if (chart.length >= colorCount) threads = chart;
  else {
    const seen = new Map();
    threads = [...codes].map((code) => {
      const key = code % PEC_THREADS.length;
      if (!seen.has(key)) seen.set(key, chart.length ? chart.shift() : PEC_THREADS[key]);
      return seen.get(key);
    });
  }
  const r = new Recorder();
  const used = [threads[0]];
  let slot = 0;
  let p = start + 49 + 0x1d0 + 1 + 3 + 11;
  while (p + 1 < bytes.length) {
    const a = bytes[p];
    if (a === 0xff && bytes[p + 1] === 0) break;
    if (a === 0xfe && bytes[p + 1] === 0xb0) {
      p += 3;
      slot += 1;
      // The same thread twice in a row is a stop, not a change.
      if (threads[slot] !== threads[slot - 1]) { r.color(); used.push(threads[slot]); }
      continue;
    }
    let flags = 0;
    const axis = () => {
      const b = bytes[p];
      if (b & 0x80) {
        flags |= b;
        const v = ((b << 8) | bytes[p + 1]) & 0xfff;
        p += 2;
        return v > 0x7ff ? v - 0x1000 : v;
      }
      p += 1;
      return b > 63 ? b - 128 : b;
    };
    const x = axis();
    const y = axis();
    if (flags & 0x10) r.move(x, y);
    else if (flags & 0x20) { r.trim(); r.move(x, y); }
    else r.stitch(x, y);
  }
  return r.finish("PES", used.filter(Boolean));
}

const hexColor = (bytes, p) => "#" + [0, 1, 2].map((k) => (bytes[p + k] ?? 0).toString(16).padStart(2, "0")).join("");

function readVp3(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (new TextDecoder("latin1").decode(bytes.subarray(0, 5)) !== "%vsm%") throw new Error("This is not a VP3 file.");
  let p = 6;
  const skipText = () => { p += 2 + view.getUint16(p); };
  const text = () => {
    const n = view.getUint16(p);
    p += 2 + n;
    return new TextDecoder().decode(bytes.subarray(p - n, p)).replace(/\0/g, "").trim();
  };
  const point = () => { p += 8; return [view.getInt32(p - 8) / 100, -view.getInt32(p - 4) / 100]; };
  skipText();
  p += 7;
  skipText();
  p += 32;
  const center = point();
  p += 27;
  skipText();
  p += 24;
  skipText();
  const count = view.getUint16(p);
  p += 2;
  const r = new Recorder();
  const used = [];
  for (let i = 0; i < count; i += 1) {
    p += 7;
    const end = p + view.getUint32(p - 4);
    if (end > bytes.length || end <= p) throw new Error("This VP3 file is damaged or cut short.");
    if (i) r.color();
    const start = point();
    // Every colour block starts from its own absolute position.
    const [x, y] = [start[0] + center[0], start[1] + center[1]];
    if (x !== 0 && y !== 0) r.move(x - r.x, y - r.y);
    const parts = bytes[p];
    p += 2;
    const color = hexColor(bytes, p + 6 * (parts - 1));
    p += 6 * parts + 2;
    text();
    const name = text();
    text();
    used[r.blocks.length - 1] = [color, name];
    p += 18;
    while (p + 1 < end) {
      if (bytes[p] !== 0x80) { r.stitch(s8(bytes[p]), s8(bytes[p + 1])); p += 2; continue; }
      const control = bytes[p + 1];
      p += 2;
      if (control === 0x01) {
        if (p + 3 >= end) break;
        r.stitch(view.getInt16(p), view.getInt16(p + 2));
        p += 6;
      } else if (control === 0x03) r.trim();
    }
    p = end;
  }
  return r.finish("VP3", used);
}

function readXxx(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(0x27, true);
  const r = new Recorder();
  const slots = [0];
  let slot = 0;
  let p = 0x100;
  let ended = false;
  while (p + 1 < bytes.length) {
    const a = bytes[p];
    if (a === 0x7d || a === 0x7e) { r.move(view.getInt16(p + 1, true), -view.getInt16(p + 3, true)); p += 5; continue; }
    const b = bytes[p + 1];
    if (a !== 0x7f) { r.stitch(s8(a), -s8(b)); p += 2; continue; }
    const [x, y] = [s8(view.getUint8(p + 2)), -s8(view.getUint8(p + 3))];
    p += 4;
    if (b === 0x01) r.move(x, y);
    else if (b === 0x03) { r.trim(); if (x || y) r.move(x, y); }
    else if (b === 0x08 || (b >= 0x0a && b <= 0x17)) { r.color(); slot += 1; slots[r.blocks.length - 1] = slot; }
    else if (b === 0x7f || b === 0x18) { ended = true; break; }
  }
  // The thread colours follow the end mark, four bytes each.
  const table = p + 2;
  // Some programs leave the count at zero and still write the usual 22 entries.
  const size = count || 22;
  const complete = ended && slots.every((i) => i < size && bytes[table + 4 * i] === 0) && table + 4 * size <= bytes.length;
  return r.finish("XXX", complete ? slots.map((i) => [hexColor(bytes, table + 4 * i + 1)]) : []);
}

const READERS = { dst: readDst, pes: readPes, jef: readJef, exp: readExp, vp3: readVp3, xxx: readXxx };

export const FORMATS = Object.keys(READERS).map((key) => key.toUpperCase());

export function extensionOf(name) {
  return name.slice(name.lastIndexOf(".") + 1).toLowerCase();
}

export function isDesign(name) {
  return Object.hasOwn(READERS, extensionOf(name)) && !name.split("/").pop().startsWith("._");
}

/** Read one design file. Throws an Error with a plain reason when the file is unusable. */
export function readDesign(name, bytes) {
  try {
    return READERS[extensionOf(name)](bytes);
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) throw new Error("This file is damaged or cut short.");
    throw error;
  }
}
