# Hoopside

What fits my hoop tonight? Hoopside is a free page for people who embroider at home.

- Open PES, DST, JEF, EXP, VP3, XXX files, or a ZIP of them. The files stay in the browser.
- See which designs fit the chosen hoop, with size, threads and an estimated time.
- Plan a session in the order that needs the fewest thread changes, then download it as a ZIP. Designs are never altered.
- An in-page assistant can do the same by chat. It asks before saving anything.

## The assistant

Two agents, defined in `hoopside.hocon`: `hoopside_assistant` talks to the visitor, `session_planner` builds the plan. They act only through the page actions in `site-actions.js`. The assistant uses the visitor's own AI provider key, and that provider may charge for use. The page works without it.

## Run it locally

Serve this folder with any static web server. There is no build step.

## Credits

- `runtime/` comes from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web), Apache License 2.0, see `runtime/LICENSE.txt`.
- File format handling follows pyembroidery (MIT), see `THIRD-PARTY-pyembroidery.txt`.
- Built with AI assistance. Not affiliated with Brother or Janome.
