// Small ZIP reader and writer on the browser's own DecompressionStream. No dependency.

const LIMIT = 40 * 1024 * 1024;

/** List and unpack the entries of a ZIP that pass the filter. */
export async function unzip(bytes, wanted) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("This ZIP file is damaged.");
  let p = view.getUint32(end + 16, true);
  const count = view.getUint16(end + 10, true);
  const files = [];
  const skipped = [];
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error("This ZIP file is damaged.");
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const packed = view.getUint32(p + 20, true);
    const size = view.getUint32(p + 24, true);
    const nameLength = view.getUint16(p + 28, true);
    const local = view.getUint32(p + 42, true);
    const name = new TextDecoder(flags & 0x800 ? "utf-8" : "latin1").decode(bytes.subarray(p + 46, p + 46 + nameLength));
    p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
    if (name.endsWith("/")) continue;
    if (!wanted(name)) { if (/\.zip$/i.test(name)) skipped.push({ name, reason: "A ZIP inside a ZIP is not opened." }); continue; }
    total += size;
    if (flags & 1) { skipped.push({ name, reason: "Password protected." }); continue; }
    if (total > LIMIT) { skipped.push({ name, reason: "The ZIP is too large to unpack here." }); continue; }
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const raw = bytes.subarray(start, start + packed);
    if (method === 0) files.push({ name, bytes: raw.slice() });
    else if (method === 8) files.push({ name, bytes: await inflate(raw, size) });
    else skipped.push({ name, reason: "Unknown ZIP compression." });
  }
  return { files, skipped };
}

async function inflate(raw, size) {
  const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const out = new Uint8Array(size);
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    // An entry that unpacks to more than it declares is refused, so a ZIP bomb cannot fill memory.
    if (at + value.length > size) { await reader.cancel(); throw new Error("This ZIP file is damaged."); }
    out.set(value, at);
    at += value.length;
  }
  return out;
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Store files unchanged in a ZIP. */
export function zip(files) {
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const file of files) {
    const name = new TextEncoder().encode(file.name);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 0x800, true);
    head.setUint16(12, 33, true);
    head.setUint32(14, crc32(file.bytes), true);
    head.setUint32(18, file.bytes.length, true);
    head.setUint32(22, file.bytes.length, true);
    head.setUint16(26, name.length, true);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    new Uint8Array(entry.buffer).set(new Uint8Array(head.buffer, 4, 26), 6);
    entry.setUint32(42, offset, true);
    parts.push(new Uint8Array(head.buffer), name, file.bytes);
    directory.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + file.bytes.length;
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const tail = new DataView(new ArrayBuffer(22));
  tail.setUint32(0, 0x06054b50, true);
  tail.setUint16(8, files.length, true);
  tail.setUint16(10, files.length, true);
  tail.setUint32(12, size, true);
  tail.setUint32(16, offset, true);
  const all = [...parts, ...directory, new Uint8Array(tail.buffer)];
  const out = new Uint8Array(offset + size + 22);
  let at = 0;
  for (const part of all) { out.set(part, at); at += part.length; }
  return out;
}
