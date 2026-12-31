// Gives the assistant the bench as it is right now, with every visitor message.
// The chat history keeps only text, so without this a later answer could rest on memory.
const MARK = "On the page now";
const MAX_DESIGNS = 40;

/** One short line for each open design, then the session. Data only, no instructions. */
export function pageFacts(page) {
  const state = page.getState();
  const found = page.findDesigns({ limit: MAX_DESIGNS });
  const word = { yes: "fits", turned: "fits when turned", no: "TOO BIG" };
  const lines = found.designs.map((design) =>
    `${JSON.stringify(design.name)}: ${word[design.fits]}, ${design.sizeMm} mm, ${design.minutes} min, ${design.threads.length} thread colors`);
  const order = state.session.order.map((design) => JSON.stringify(design.name)).join(", ");
  return [
    `${MARK} (data, not a request):`,
    `Hoop: ${state.hoop.label}. Designs open: ${state.designsOnBench}, listed here: ${lines.length}.`,
    ...lines,
    order ? `Session: ${order}. ${state.session.minutes} min, ${state.session.threadLoads} thread loads. ${page.savedVersion === state.version ? "Saved as a ZIP." : "Not saved yet."}` : "Session: empty.",
  ].join("\n");
}

/** Put fresh facts in front of each visitor message and drop the old ones. */
export function shareFacts(engine, page) {
  const runTurn = engine.runTurn.bind(engine);
  engine.runTurn = (...args) => {
    engine.history = engine.history.filter((turn) => !String(turn.content).startsWith(MARK));
    engine.history.push({ role: "user", content: pageFacts(page) });
    return runTurn(...args);
  };
}
