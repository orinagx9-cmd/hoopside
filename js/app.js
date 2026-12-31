// The page object. The buttons on the page and the assistant call these same methods.
import { Bench } from "./bench.js";

class Page {
  constructor() {
    this.bench = new Bench();
    this.listeners = new Set();
    /** Set by page.js: receives (fileName, bytes) and starts the browser download. */
    this.saver = null;
    this.savedVersion = null;
  }

  onChange(listener) {
    this.listeners.add(listener);
  }

  changed(result) {
    for (const listener of this.listeners) listener();
    return result;
  }

  getState() {
    return this.bench.getState();
  }

  findDesigns(filters) {
    return this.bench.find(filters);
  }

  setHoop({ hoopId, speed }) {
    return this.changed(this.bench.setHoop(hoopId, speed));
  }

  planSession({ designIds, targetMinutes, format }) {
    if (targetMinutes !== undefined) return this.changed(this.bench.setSessionForTime(targetMinutes, { ids: designIds, format }));
    if (!designIds) return { ok: false, reason: "Give design ids, a time, or both.", field: "designIds" };
    return this.changed(this.bench.setSession(designIds));
  }

  checkDownload(args) {
    return this.bench.checkDownload(args);
  }

  downloadSession(args) {
    const pack = this.bench.packSession(args);
    if (!pack.ok) return pack;
    if (!this.saver) return { ok: false, reason: "This page cannot save files here.", field: "session" };
    this.saver(pack.fileName, pack.bytes);
    this.savedVersion = this.bench.version;
    const { bytes, ...receipt } = pack;
    return { ...receipt, note: "The browser was asked to save the ZIP. The files inside are unchanged copies." };
  }

  /** The visitor's own files replace the samples instead of mixing with them. */
  async addFiles(files, { samples = false } = {}) {
    if (!samples && this.bench.samples) this.bench.clear();
    const added = await this.bench.addFiles(files);
    if (samples) this.bench.samples = true;
    return this.changed(added);
  }

  clear() {
    this.bench.clear();
    this.changed();
  }
}

export const App = { page: new Page() };
