# Contributing

Thanks for taking a look. The project aims to stay small, readable and well tested.

## Setup

```bash
nvm use        # Node 22, see .nvmrc
npm install
npm run dev
```

## Before you open a pull request

```bash
npm run check
```

That runs the type checker, ESLint (type-aware, strict), Prettier and the test suite with coverage thresholds, exactly as CI does.

## Conventions

- **Pure where possible.** New signal-processing or geometry logic goes into a pure function or plain class with no browser dependencies, with tests in `tests/` mirroring `src/`.
- **Constants live in `src/config.ts`**, each with a comment explaining what it does and why it has its value.
- **No allocation in the hot path.** Reuse typed arrays and scratch objects in anything called every frame.
- **Never put dynamic text into `innerHTML`.** Use `textContent` or the `el()` helper.
- **User-facing copy is plain and specific**: say what happened and what to do next.
- Commit messages: imperative mood, short subject line (for example "Smooth hue between notes").
