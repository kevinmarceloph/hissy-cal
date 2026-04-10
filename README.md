# HissyCal

A calendar interface that doesn't suck.

The core idea: scheduling your day should feel as fluid as writing a bulleted list, not like fighting a grid of boxes. HissyCal layers a Workflowy-style nested bullet list on top of a vertical timeline, with colored duration lines, context-based Mode zones, and drag-and-drop that actually works.

## Running the frontend POC

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. State auto-saves to localStorage; use the **Save JSON** button to export.

## Project structure

```
hissy-cal/
  README.md         ← you are here
  SPEC.md           ← full product spec
  frontend/         ← Vite + React + TypeScript POC
  "NOTES *.md"      ← raw thinking / session notes
```

## Status

Frontend POC — drag-and-drop, mode zones, loose timeframes, holding area, resize, nested bullets, JSON export. No backend yet.

See [SPEC.md](SPEC.md) for the full vision and roadmap.
