# HissyCal

A calendar interface that doesn't suck.

The core idea: scheduling your day should feel as fluid as writing a bulleted list, not like fighting a grid of boxes. HissyCal layers a Workflowy-style nested bullet list on top of a vertical timeline, with division bands, context blocks, drag-and-drop nesting, and keyboard-first editing.

## Running the frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. State auto-saves to localStorage; use **Save JSON** to export.

```bash
npm run test:run   # run test suite
npx tsc --noEmit   # type check
```

## Docs

| File | Contents |
|---|---|
| [SPEC.md](SPEC.md) | Product model: core concepts, data model, key architecture decisions |
| [PLAN.md](PLAN.md) | Implementation phases, roadmap, vision, open questions |
| [TESTING.md](TESTING.md) | Use cases with acceptance criteria, testing strategy |
| [CLAUDE.md](CLAUDE.md) | Dev instructions: component tree, code style, workflow rules |

## Project structure

```
hissy-cal/
  README.md
  SPEC.md
  PLAN.md
  TESTING.md
  CLAUDE.md
  frontend/         ← Vite + React + TypeScript
    src/
      types.ts      ← data model
      store.ts      ← all state + actions
      utils.ts      ← time math, division config
      App.tsx       ← root layout + drag context
      components/   ← UI components
```

## Status

Frontend POC — keyboard-first editing, drag-and-drop nesting, time entry, division bands, holding area, test suite. No backend yet.
