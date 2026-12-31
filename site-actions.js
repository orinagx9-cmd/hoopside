// Registers Hoopside's operations with the agent runtime. Only the names listed in
// agent-manifest.json under actions.agentTools become tools, called website_<name>.
import { App } from "./js/app.js";
import { HOOPS } from "./js/hoops.js";

const hoopId = { type: "string", enum: HOOPS.map((hoop) => hoop.id), description: `Hoop id. ${HOOPS.map((hoop) => `${hoop.id} is ${hoop.label}`).join("; ")}.` };
const format = { type: "string", enum: ["PES", "DST", "JEF", "EXP", "VP3", "XXX"] };
const input = (properties, required = []) => ({ type: "object", additionalProperties: false, properties, required });

const ACTIONS = [
  {
    name: "get_bench",
    description: "Read the bench: its version, how many designs are open, whether they are only samples, the chosen hoop, all hoops with ids, machine speed, how time is estimated, files that could not be read, and the current stitching session. Call it before answering about any of these, and again in each turn that needs it: the visitor can also use the page.",
    effect: "read",
    inputSchema: input({}),
    execute: () => App.page.getState(),
  },
  {
    name: "find_designs",
    description: "Look up the open designs. Call it first for every question about designs: which fit, which do not fit or are too big, what else there is, a design's size, colors or time. Without filters it returns everything. Returns id, name, size in mm, whether it fits the hoop (yes, turned or no), stitches, threads in order, estimated minutes and file formats, and openDesignsThatDoNotFit with the names that are too big. matches is the full count; shown may be smaller.",
    effect: "read",
    inputSchema: input({
      hoopId,
      fitsOnly: { type: "boolean", description: "True to leave out designs too large for the hoop." },
      nameContains: { type: "string", maxLength: 80 },
      format,
      maxColors: { type: "integer", minimum: 1, maximum: 100 },
      maxMinutes: { type: "integer", minimum: 1, maximum: 2000, description: "Longest estimated time for one design." },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    }),
    execute: (args) => App.page.findDesigns(args),
  },
  {
    name: "set_hoop",
    description: "Change the hoop on the page and, if given, the machine speed. Call it only when the visitor names or asks for another hoop or speed. Returns the new bench state; session.noLongerFit lists planned designs that are now too large.",
    effect: "write",
    inputSchema: input({
      hoopId,
      speed: { type: "integer", minimum: 200, maximum: 1200, description: "Stitches per minute." },
    }, ["hoopId"]),
    execute: (args) => App.page.setHoop(args),
  },
  {
    name: "plan_session",
    description: "Replace the stitching session on the page. For a length of time, give targetMinutes: the site itself picks the fitting designs that come closest without going over, from designIds or, without ids, from everything open. Without targetMinutes the session is exactly designIds. The site puts them in the order with the fewest thread changes, so do not work out an order. Include designs already in the session that should stay. An empty list clears it. Refuses designs that do not fit the hoop. Returns the order, thread loads, minutes and the new version.",
    effect: "write",
    inputSchema: input({
      targetMinutes: { type: "integer", minimum: 1, maximum: 2000, description: "Longest total time. The site does the adding up." },
      format: { ...format, description: "With targetMinutes: only designs that have this file format." },
      designIds: { type: "array", maxItems: 50, items: { type: "string", maxLength: 12 }, description: "Leave this out unless the visitor named or described particular designs. Only ids that website_find_designs returned in this turn. A session holds at most 8." },
    }),
    execute: (args) => App.page.planSession(args),
  },
  {
    name: "download_session",
    description: "Save the planned session to the visitor's computer as a ZIP: unchanged machine files numbered in stitching order, and a run sheet. In the turn you call it, first call website_get_bench for the version. The browser asks the visitor to confirm. It copies files and never converts formats.",
    effect: "irreversible",
    inputSchema: input({
      format,
      expectedVersion: { type: "integer", minimum: 0, description: "The latest version read in this turn." },
    }, ["format", "expectedVersion"]),
    execute: (args) => App.page.downloadSession(args),
  },
];

export const registerActions = (actions) => ACTIONS.forEach((action) => actions.register(action));
