// The page's view. It draws App.page and passes clicks to it; the rules live in js/bench.js.
import { App } from "./js/app.js";
import { fit } from "./js/hoops.js";
import { FORMATS } from "./js/readers.js";
import * as store from "./js/store.js";
import { drawStage, drawThumb } from "./js/draw.js";

const $ = (id) => document.getElementById(id);
const page = App.page;
const { bench } = page;
const SAMPLES = ["Garden.zip", ...["Mint Blossom", "North Star", "Ocean Wave", "Pink Cosmos", "Quartz Snow", "Rose Heart",
  "Silver Maple", "Tea Flower", "Umber Sun", "Violet Aster", "Winter Star", "Yellow Iris"].map((name) => `${name}.pes`),
  ...["Mint Blossom", "Ocean Wave", "Pink Cosmos", "Rose Heart", "Silver Maple", "Umber Sun", "Violet Aster", "Yellow Iris"].map((name) => `${name}.jef`)];
const PAGE_SIZE = 60;

let selected = null;
let visible = PAGE_SIZE;
let thumbs = new Map();
let opened = [];

function make(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function say(result) {
  $("message").textContent = result.ok ? "" : result.reason;
}

function spools(design) {
  const row = make("span", { className: "spools" });
  row.setAttribute("aria-hidden", "true");
  for (const block of design.blocks.slice(0, 10)) {
    const spool = make("i");
    spool.style.setProperty("--thread", block.color);
    row.append(spool);
  }
  return row;
}

function toggle(id) {
  const ids = bench.session.includes(id) ? bench.session.filter((item) => item !== id) : [...bench.session, id];
  selected = id;
  say(page.planSession({ designIds: ids }));
}

function show(id) {
  selected = id;
  render();
}

const FIT_TEXT = { yes: "Fits", turned: "Fits turned 90°", no: "Too large" };

function card(info) {
  const design = bench.designs.get(info.id);
  let thumb = thumbs.get(info.id);
  if (!thumb) {
    thumb = make("canvas");
    drawThumb(thumb, design);
    thumbs.set(info.id, thumb);
  }
  const inSession = bench.session.includes(info.id);
  const look = make("button", { type: "button", className: "look", onclick: () => show(info.id) }, thumb,
    make("strong", { textContent: info.name }),
    make("span", { textContent: `${info.sizeMm} mm, about ${info.minutes} min` }), spools(design));
  look.dataset.key = `look-${info.id}`;
  look.setAttribute("aria-pressed", String(selected === info.id));
  const add = make("button", { type: "button", className: inSession ? "plain" : "", textContent: inSession ? "Remove" : "Add",
    disabled: info.fits === "no" && !inSession, onclick: () => toggle(info.id) });
  add.dataset.key = `add-${info.id}`;
  add.setAttribute("aria-label", `${add.textContent} ${info.name}`);
  return make("li", { className: `card ${info.fits}` }, look,
    make("div", { className: "card-foot" }, make("span", { textContent: FIT_TEXT[info.fits] }), add));
}

function renderCards() {
  const found = page.findDesigns({ nameContains: $("search").value, fitsOnly: $("fits").checked, limit: visible });
  const list = found.designs.map(card);
  if (found.matches > found.shown) {
    const more = make("button", { type: "button", className: "plain", textContent: `Show more (${found.matches - found.shown} left)`,
      onclick: () => { visible += PAGE_SIZE; render(); } });
    list.push(make("li", { className: "more" }, more));
  }
  $("cards").replaceChildren(...list);
  const total = bench.designs.size;
  $("bench-note").textContent = !total ? "No designs open. Add your files to start."
    : `${bench.samples ? "These are sample designs. Add your own files to replace them. " : ""}${found.matches} of ${total} shown.`;
  $("close-all").hidden = !total || bench.samples;
  $("problems").hidden = !bench.problems.length;
  $("problems").querySelector("summary").textContent = `${bench.problems.length} files could not be opened`;
  $("problems").querySelector("ul").replaceChildren(...bench.problems.slice(0, 100).map((item) => make("li", { textContent: `${item.file}: ${item.reason}` })));
}

function renderSession() {
  const state = bench.sessionState();
  $("session").replaceChildren(...state.order.map((info, i) => {
    const design = bench.designs.get(info.id);
    const keeps = i > 0 && bench.carriesOver(bench.session[i - 1], info.id);
    const name = make("button", { type: "button", className: "link", textContent: info.name, onclick: () => show(info.id) });
    name.dataset.key = `step-${info.id}`;
    const remove = make("button", { type: "button", className: "plain", textContent: "Remove", onclick: () => toggle(info.id) });
    remove.dataset.key = `drop-${info.id}`;
    remove.setAttribute("aria-label", `Remove ${info.name}`);
    const note = info.fits === "no" ? "Too large for this hoop" : [`${info.minutes} min`, info.fits === "turned" ? "turn 90°" : "",
      keeps ? `keep ${info.threads[0]} on the machine` : ""].filter(Boolean).join(", ");
    return make("li", { className: info.fits === "no" ? "no" : "" }, make("div", {}, name, make("span", { textContent: note }), spools(design)), remove);
  }));
  $("session-facts").textContent = state.order.length
    ? `About ${state.minutes} min, ${state.threadLoads} thread loads${state.threadChangesSavedByOrder ? `. This order saves ${state.threadChangesSavedByOrder}` : ""}.`
    : "Add designs, or ask for a plan below. Hoopside works out the order.";
  $("download").disabled = !state.order.length;
  $("clear-session").hidden = !state.order.length;
}

function renderStage() {
  if (!bench.designs.has(selected)) selected = bench.session[0] ?? bench.designs.keys().next().value ?? null;
  const design = bench.designs.get(selected) || null;
  const { hoop } = bench;
  const fitting = design ? fit(design.widthMm, design.heightMm, hoop) : "yes";
  drawStage($("stage"), hoop, design, fitting);
  $("mat-title").textContent = design ? design.name : "Nothing in the hoop";
  const info = design && bench.summary(design);
  $("mat-facts").textContent = info ? `${info.sizeMm} mm. ${FIT_TEXT[fitting]}. ${info.stitches.toLocaleString("en")} stitches, ${info.threadNamesKnown ? info.threads.join(", ") : `${info.threads.length} threads, colors not stored in this file`}.` : "";
  $("stage").setAttribute("aria-label", info ? `${info.name} in the ${hoop.label} hoop. ${FIT_TEXT[fitting]}.` : "No design selected");
}

function render() {
  const key = document.activeElement?.dataset?.key;
  $("hoop").value = bench.hoopId;
  $("speed").value = bench.speed;
  renderStage();
  renderCards();
  renderSession();
  if (key) document.querySelector(`[data-key="${key}"]`)?.focus({ preventScroll: true });
}

// Storage can be full or switched off. The page then works the same, but forgets on reload.
const forgetful = (error) => console.warn("Could not remember the designs in this browser", error);

function remember() {
  const ids = [...bench.designs.keys()];
  store.save("plan", { samples: bench.samples, hoopId: bench.hoopId, speed: bench.speed, session: bench.session.map((id) => ids.indexOf(id)) }).catch(forgetful);
}

function restorePlan(plan) {
  if (!plan) return;
  page.setHoop(plan);
  const ids = [...bench.designs.keys()];
  if (plan.samples === bench.samples) page.planSession({ designIds: plan.session.map((i) => ids[i]).filter(Boolean) });
}

async function openFiles(list) {
  if (!list.length) return;
  $("bench-note").textContent = "Reading files…";
  const files = await Promise.all([...list].map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
  thumbs = new Map();
  selected = null;
  if (bench.samples) opened = [];
  opened.push(...files);
  await page.addFiles(files);
  store.save("files", opened).catch(forgetful);
}

async function closeAll() {
  opened = [];
  thumbs = new Map();
  page.clear();
  say({ ok: true });
  await store.erase().catch(forgetful);
}

async function start() {
  const [files, plan] = await Promise.all([store.load("files"), store.load("plan")]).catch((error) => { forgetful(error); return []; });
  if (files?.length) {
    opened = files;
    await page.addFiles(files);
  } else await openSamples();
  restorePlan(plan);
  page.onChange(remember);
}

async function openSamples() {
  const files = await Promise.all(SAMPLES.map(async (name) => {
    const response = await fetch(`samples/${encodeURIComponent(name)}`);
    if (!response.ok) throw new Error(`${name}: ${response.status}`);
    return { name, bytes: new Uint8Array(await response.arrayBuffer()) };
  }));
  // The visitor may already have opened files while the samples were loading.
  if (!bench.designs.size) await page.addFiles(files, { samples: true });
}

page.saver = (fileName, bytes) => {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
  make("a", { href: url, download: fileName }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

$("hoop").append(...page.getState().hoops.map((hoop) => new Option(hoop.label, hoop.id)));
$("format").append(...FORMATS.map((format) => new Option(format, format)));
$("format").value = "PES";
const changeHoop = () => {
  const result = page.setHoop({ hoopId: $("hoop").value, speed: Number($("speed").value) });
  say(result);
};
$("hoop").addEventListener("change", changeHoop);
$("speed").addEventListener("change", changeHoop);
$("search").addEventListener("input", () => { visible = PAGE_SIZE; renderCards(); });
$("fits").addEventListener("change", () => { visible = PAGE_SIZE; renderCards(); });
$("files").addEventListener("change", async (event) => { await openFiles(event.target.files); event.target.value = ""; });
$("download").addEventListener("click", () => say(page.downloadSession({ format: $("format").value, expectedVersion: bench.version })));
$("clear-session").addEventListener("click", () => say(page.planSession({ designIds: [] })));
$("close-all").addEventListener("click", closeAll);
document.addEventListener("dragover", (event) => event.preventDefault());
document.addEventListener("drop", (event) => { event.preventDefault(); openFiles(event.dataTransfer.files); });
new ResizeObserver(renderStage).observe($("stage"));
page.onChange(render);
render();
start().catch((error) => {
  console.error("Samples could not load", error);
  $("bench-note").textContent = "The sample designs could not load. You can still add your own files.";
});
