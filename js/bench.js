// The rules of the workbench: designs, hoop and stitching session. No page code here,
// so the buttons, the assistant and the tests all run the same functions.
import { extensionOf, isDesign, readDesign } from "./readers.js";
import { unzip, zip } from "./zip.js";
import { HOOPS, fit } from "./hoops.js";

const MAX_SESSION = 8;
const MAX_POOL = 24;
const SPEEDS = { min: 200, max: 1200 };
const CHANGE_MINUTES = 1;

const refuse = (reason, field) => ({ ok: false, reason, field });
const round1 = (n) => Math.round(n * 10) / 10;

export class Bench {
  constructor() {
    this.designs = new Map();
    this.problems = [];
    this.hoopId = "brother-130x180";
    this.speed = 600;
    this.session = [];
    this.version = 0;
    this.samples = false;
    this.nextId = 1;
  }

  get hoop() {
    return HOOPS.find((hoop) => hoop.id === this.hoopId);
  }

  /** Add files or ZIPs. Files with the same name and different formats become one design. */
  async addFiles(files) {
    let added = 0;
    for (const file of files) {
      if (/\.zip$/i.test(file.name)) {
        try {
          const { files: inner, skipped } = await unzip(file.bytes, isDesign);
          for (const item of inner) added += this.addOne(item.name.split("/").pop(), item.bytes, file.name);
          for (const item of skipped) this.problems.push({ file: `${file.name} › ${item.name}`, reason: item.reason });
        } catch (error) {
          this.problems.push({ file: file.name, reason: error instanceof RangeError ? "This ZIP file is damaged." : error.message });
        }
      } else if (isDesign(file.name)) added += this.addOne(file.name, file.bytes, null);
      else this.problems.push({ file: file.name, reason: "Not a PES, DST, JEF, EXP, VP3, XXX or ZIP file." });
    }
    this.version += 1;
    return added;
  }

  addOne(fileName, bytes, archive) {
    let read;
    try {
      read = readDesign(fileName, bytes);
    } catch (error) {
      this.problems.push({ file: archive ? `${archive} › ${fileName}` : fileName, reason: error.message });
      return 0;
    }
    const name = fileName.slice(0, fileName.lastIndexOf("."));
    const source = { fileName, bytes, format: extensionOf(fileName).toUpperCase(), archive };
    for (const design of this.designs.values()) {
      const same = design.name === name
        && Math.abs(design.widthMm - read.widthMm) < 0.5 && Math.abs(design.heightMm - read.heightMm) < 0.5;
      if (same && !design.files.some((f) => f.format === source.format)) {
        design.files.push(source);
        if (read.colorsKnown && !design.colorsKnown) Object.assign(design, { blocks: read.blocks, box: read.box, colorsKnown: true });
        return 0;
      }
    }
    const id = `d${this.nextId}`;
    this.nextId += 1;
    this.designs.set(id, { ...read, id, name, files: [source] });
    return 1;
  }

  clear() {
    this.designs.clear();
    this.problems = [];
    this.session = [];
    this.samples = false;
    this.version += 1;
  }

  minutes(design) {
    return Math.max(1, Math.round(design.stitches / this.speed + (design.blocks.length - 1) * CHANGE_MINUTES));
  }

  summary(design, hoop = this.hoop) {
    return {
      id: design.id,
      name: design.name,
      sizeMm: `${round1(design.widthMm)} x ${round1(design.heightMm)}`,
      fits: fit(design.widthMm, design.heightMm, hoop),
      stitches: design.stitches,
      threads: design.blocks.map((block) => block.thread),
      threadNamesKnown: design.colorsKnown,
      minutes: this.minutes(design),
      formats: design.files.map((file) => file.format),
      insideZip: design.files.find((file) => file.archive)?.archive || null,
    };
  }

  /** Search the bench. Every filter is optional. */
  find({ hoopId, fitsOnly = false, nameContains = "", format, maxColors, maxMinutes, limit = 25 } = {}) {
    const hoop = hoopId ? HOOPS.find((item) => item.id === hoopId) : this.hoop;
    if (!hoop) return refuse("That hoop is not in the list.", "hoopId");
    const hits = [...this.designs.values()].filter((design) =>
      (!fitsOnly || fit(design.widthMm, design.heightMm, hoop) !== "no")
      && design.name.toLowerCase().includes(nameContains.trim().toLowerCase())
      && (!format || design.files.some((file) => file.format === format))
      && (maxColors === undefined || design.blocks.length <= maxColors)
      && (maxMinutes === undefined || this.minutes(design) <= maxMinutes));
    return {
      ok: true,
      hoop: hoop.label,
      designsOnBench: this.designs.size,
      matches: hits.length,
      shown: Math.min(hits.length, limit),
      designs: hits.slice(0, limit).map((design) => this.summary(design, hoop)),
      openDesignsThatDoNotFit: [...this.designs.values()].filter((design) => fit(design.widthMm, design.heightMm, hoop) === "no").map((design) => design.name).slice(0, 50),
    };
  }

  getState() {
    return {
      version: this.version,
      samplesOnly: this.samples,
      designsOnBench: this.designs.size,
      hoop: { id: this.hoop.id, label: this.hoop.label },
      hoops: HOOPS.map(({ id, label }) => ({ id, label })),
      speedStitchesPerMinute: this.speed,
      timeEstimate: `Stitches divided by speed, plus ${CHANGE_MINUTES} minute for each thread change. Real machines differ.`,
      unreadableFiles: this.problems.slice(0, 20),
      session: this.sessionState(),
    };
  }

  setHoop(hoopId, speed = this.speed) {
    if (!HOOPS.some((hoop) => hoop.id === hoopId)) return refuse("That hoop is not in the list.", "hoopId");
    if (!Number.isInteger(speed) || speed < SPEEDS.min || speed > SPEEDS.max) {
      return refuse(`Speed must be from ${SPEEDS.min} to ${SPEEDS.max} stitches per minute.`, "speed");
    }
    this.hoopId = hoopId;
    this.speed = speed;
    // A session planned for a larger hoop may no longer fit. Say so instead of dropping designs.
    this.version += 1;
    return { ok: true, ...this.getState() };
  }

  checkSession(ids) {
    if (ids.length > MAX_SESSION) return refuse(`A session holds at most ${MAX_SESSION} designs.`, "designIds");
    if (new Set(ids).size !== ids.length) return refuse("Each design can be in the session once.", "designIds");
    for (const id of ids) {
      const design = this.designs.get(id);
      if (!design) return refuse(`There is no design ${id} on the bench.`, "designIds");
      if (fit(design.widthMm, design.heightMm, this.hoop) === "no") {
        return refuse(`${design.name} is ${round1(design.widthMm)} × ${round1(design.heightMm)} mm and does not fit ${this.hoop.label}.`, "designIds");
      }
    }
    return { ok: true };
  }

  /** Replace the session, in the order that needs the fewest thread changes. */
  setSession(ids) {
    const check = this.checkSession(ids);
    if (!check.ok) return check;
    this.session = this.bestOrder(ids);
    this.version += 1;
    return { ok: true, version: this.version, session: this.sessionState() };
  }

  /** Fill the time: the fitting designs that come closest to it without going over. */
  setSessionForTime(targetMinutes, { ids, format } = {}) {
    for (const id of ids || []) if (!this.designs.has(id)) return refuse(`There is no design ${id} on the bench.`, "designIds");
    let pool = (ids ? [...new Set(ids)].map((id) => this.designs.get(id)) : [...this.designs.values()])
      .filter((design) => fit(design.widthMm, design.heightMm, this.hoop) !== "no" && (!format || design.files.some((file) => file.format === format)))
      .map((design) => ({ id: design.id, time: design.stitches / this.speed + design.blocks.length * CHANGE_MINUTES }));
    if (!pool.length) return refuse(`None of these designs fit ${this.hoop.label}${format ? ` as ${format}` : ""}.`, "designIds");
    pool = pool.filter((item) => Math.round(item.time - CHANGE_MINUTES) <= targetMinutes).sort((a, b) => b.time - a.time);
    if (!pool.length) return refuse(`No design that fits ${this.hoop.label} takes ${targetMinutes} minutes or less.`, "targetMinutes");
    // A long list is thinned evenly, so short and long designs both stay in.
    if (pool.length > MAX_POOL) pool = Array.from({ length: MAX_POOL }, (_, i) => pool[Math.floor(i * pool.length / MAX_POOL)]);
    // Sets inside the time, grouped by minutes. A shared spool can only shorten a set.
    const groups = new Map();
    const walk = (start, chosen, time) => {
      if (chosen.length) {
        const minutes = Math.max(1, Math.round(time));
        if (!groups.has(minutes)) groups.set(minutes, []);
        if (groups.get(minutes).length < 40) groups.get(minutes).push([...chosen]);
      }
      if (chosen.length === MAX_SESSION) return;
      for (let i = start; i < pool.length; i += 1) {
        if (Math.round(time + pool[i].time) > targetMinutes) continue;
        chosen.push(pool[i].id);
        walk(i + 1, chosen, time + pool[i].time);
        chosen.pop();
      }
    };
    walk(0, [], -CHANGE_MINUTES);
    let best = null;
    for (const key of [...groups.keys()].sort((a, b) => b - a).slice(0, 5)) {
      for (const set of groups.get(key)) {
        const order = this.bestOrder(set);
        const { minutes, threadLoads } = this.sessionState(order);
        if (!best || minutes > best.minutes || (minutes === best.minutes && threadLoads < best.threadLoads)) best = { order, minutes, threadLoads };
      }
    }
    return this.setSession(best.order);
  }

  /** Two unnamed colours are never treated as the same spool. */
  carriesOver(fromId, toId) {
    const from = this.designs.get(fromId);
    const to = this.designs.get(toId);
    const last = from.blocks[from.blocks.length - 1];
    return from.colorsKnown && to.colorsKnown && last.color === to.blocks[0].color && last.thread === to.blocks[0].thread;
  }

  /** Exact search over orders (Held-Karp); at most 8 designs, so 2,048 states. */
  bestOrder(ids) {
    if (ids.length < 2) return [...ids];
    const n = ids.length;
    const best = Array.from({ length: 1 << n }, () => Array(n).fill(null));
    for (let i = 0; i < n; i += 1) best[1 << i][i] = { saved: 0, from: -1 };
    for (let mask = 1; mask < 1 << n; mask += 1) {
      for (let last = 0; last < n; last += 1) {
        const here = best[mask][last];
        if (!here) continue;
        for (let next = 0; next < n; next += 1) {
          if (mask & (1 << next)) continue;
          const saved = here.saved + (this.carriesOver(ids[last], ids[next]) ? 1 : 0);
          const slot = best[mask | (1 << next)];
          if (!slot[next] || saved > slot[next].saved) slot[next] = { saved, from: last };
        }
      }
    }
    let mask = (1 << n) - 1;
    let last = 0;
    for (let i = 1; i < n; i += 1) if (best[mask][i].saved > best[mask][last].saved) last = i;
    const order = [];
    while (last >= 0) {
      order.unshift(ids[last]);
      const { from } = best[mask][last];
      mask &= ~(1 << last);
      last = from;
    }
    return order;
  }

  sessionState(ids = this.session) {
    const designs = ids.map((id) => this.designs.get(id));
    let kept = 0;
    for (let i = 1; i < ids.length; i += 1) kept += this.carriesOver(ids[i - 1], ids[i]) ? 1 : 0;
    const threadLoads = designs.reduce((sum, design) => sum + design.blocks.length, 0) - kept;
    const stitches = designs.reduce((sum, design) => sum + design.stitches, 0);
    return {
      order: designs.map((design) => ({
        ...this.summary(design),
        threads: design.blocks.map((block) => block.thread),
      })),
      noLongerFit: designs.filter((design) => fit(design.widthMm, design.heightMm, this.hoop) === "no").map((design) => design.name),
      stitches,
      threadLoads,
      threadChangesSavedByOrder: kept,
      minutes: designs.length ? Math.max(1, Math.round(stitches / this.speed + (threadLoads - 1) * CHANGE_MINUTES)) : 0,
    };
  }

  /** Read-only check for the download. The download runs it again first. */
  checkDownload({ format, expectedVersion }) {
    if (expectedVersion !== this.version) return refuse("The bench changed. Read it again before downloading.", "expectedVersion");
    if (!this.session.length) return refuse("The session is empty. Add designs first.", "session");
    const state = this.sessionState();
    if (state.noLongerFit.length) return refuse(`These no longer fit the hoop: ${state.noLongerFit.join(", ")}.`, "session");
    const missing = state.order.filter((design) => !design.formats.includes(format)).map((design) => design.name);
    if (missing.length) return refuse(`No ${format} file for: ${missing.join(", ")}. This site copies files, it does not convert them.`, "format");
    return { ok: true, format, designs: state.order.map((design) => design.name), minutes: state.minutes, threadLoads: state.threadLoads };
  }

  /** Build the ZIP: the untouched machine files in stitching order, and a run sheet. */
  packSession(args) {
    const check = this.checkDownload(args);
    if (!check.ok) return check;
    const files = this.session.map((id, i) => {
      const file = this.designs.get(id).files.find((item) => item.format === args.format);
      return { name: `${String(i + 1).padStart(2, "0")} ${file.fileName}`, bytes: file.bytes };
    });
    files.push({ name: "run-sheet.txt", bytes: new TextEncoder().encode(this.runSheet()) });
    return { ...check, fileName: "hoopside-session.zip", bytes: zip(files) };
  }

  runSheet() {
    const state = this.sessionState();
    const lines = ["HOOPSIDE RUN SHEET", `Hoop: ${this.hoop.label}`, `Speed: ${this.speed} stitches/min`,
      `Estimated time: ${state.minutes} min, ${state.threadLoads} thread loads`, ""];
    state.order.forEach((design, i) => {
      lines.push(`${i + 1}. ${design.name}  ${design.sizeMm} mm${design.fits === "turned" ? "  TURN 90 DEGREES" : ""}  ${design.stitches} stitches`);
      design.threads.forEach((thread, k) => {
        const keep = k === 0 && i > 0 && this.carriesOver(this.session[i - 1], this.session[i]);
        lines.push(`   [ ] ${thread}${keep ? "  (already on the machine)" : ""}`);
      });
      lines.push("");
    });
    return lines.join("\r\n");
  }
}
