# app-ts-sv

SvelteKit 3 + Svelte 5 template for web apps and SaaS: Bun, Tailwind 4, shadcn-svelte, Prisma 7
on Postgres, better-auth, paraglide i18n. `README.md` explains every module; `DESIGN.md` holds
the visual rules. Read the section for what you're touching first.

This is the **no-tenancy variant** ( branch `feature-no-tenancy` ): one workspace per
deployment, no tenants table, no row-level security. It never merges into `v1.0.0`; template
fixes come in with `git merge v1.0.0`, resolved toward one workspace.

## Required skills

Load these at the start of every task in this project, not only when one seems to fit:

- **`/caveman`**: terse replies.
- **`/ponytail`**: the laziest solution that works. It never cuts validation, security or the
  rules below.
- **`/graphify`**: ask the knowledge graph in `graphify-out/` before reading code broadly. The
  graph is optional: without graphify ( `pip install graphifyy`, 0.9.94 or newer: older ones
  can't resolve `#lib/…` imports ) or its skill, skip it and read the code.
  - **First time, or docs changed:** `/graphify .` ( `--update` once it exists ).
  - **Code changed:** `graphify update .` ( no LLM ).
- **`/svelte-code-writer`**: for every `.svelte`, `.svelte.ts` or `.svelte.js` file. Run its
  autofixer before you finish.
- **`/impeccable`** ( soft ): use it for any UI work, such as components, themes or styles.
  It's required for pages: see `src/routes/CLAUDE.md`.

## Rules that override a skill's defaults

- **ui/ components are vendored, never `shadcn-svelte add`.** `src/lib/components/ui` is the
  authoring flavour ( bare `cn-*` markers styled per appearance style ). Update or add with
  `bun run sync:ui -- --source <shadcn-svelte checkout> <name>`; the CLI's resolved components
  would ignore the style switcher. The shadcn-svelte skill's composition and styling rules
  still apply.
- **Design work: `/impeccable`, within `DESIGN.md`.** Tokens only, never `--radius` in a style,
  no raw colours in components. New public themes and house styles must be fully distinct —
  DESIGN.md has the rulesets. A project made from this template runs `/impeccable init` once
  to write its own `PRODUCT.md`; when impeccable documents the project's visual system in
  DESIGN.md, extend the existing rules there rather than replacing them.
- **The app holds only what its migrations grant `app_rls`.** Data goes through `db`
  ( `#lib/server/db` ), which refuses a role that holds more. A new table's migration grants
  it: `GRANT SELECT, INSERT, UPDATE, DELETE ON <table> TO app_rls`, or less where the app
  needs less ( `grants.test.ts` fails until it does ). Settings tables hold one row: upsert
  with `where: ONE_ROW` and `ONE_ROW` in `create`. Write migrations with
  `prisma migrate diff` and review them; tests assert as the app role.

- **Optional features are modules** ( `config/modules.ts`, README "Modules and clients" ).
  Code that uses a module from outside it guards with the literal `MODULES.<id>` so a build
  without it drops the code; core server code calls mail and notifications through their
  `gate.ts`. A new optional feature gets a registry entry, its own routes listed there,
  and `module` on its nav items.

## Conventions

- **Every user-facing string is a message** ( `messages/en.json` and `messages/id.json`, both ),
  used as `m.key()`. English is the base locale.
- **Validate at the boundary with valibot**: `readJson( request, schema )` in endpoints,
  `validateForm` in actions — the same schema the browser used.
- **Imports**: `#lib/…`, `#config/…` and `#theme` are package.json subpath imports ( SvelteKit 3
  has no `$lib` ); name the file, `.js` for a `.ts` one: `'#lib/server/db/index.js'`.
- **House style**: tabs, spaces inside parens, aligned colons in multi-line objects, LF.
  Comments explain why, in the `/* ―― » … */` banner for longer notes. Match the surrounding code.
- **Dev-only code** lives in `src/routes/(dev)` ( the `/hello` playground — show every new UI
  piece there ); production builds stub it to 404.

## Checks

Browser checks sign in as the seeded demo admin ( `DEMO_EMAIL` / `DEMO_PASSWORD` in `.env` ).

```bash
bun run check        # svelte-check
bun run lint         # eslint: the house style and correctness ( lint:fix repairs )
bun run test         # server ( node + PGlite ) and client ( Chromium ) projects
bun run build
```

## Skills

Project skills live in `.claude/skills`. Installed from their authors' repos with skilld
( locked in `.skills/skilld-lock.yaml` ): svelte-code-writer, svelte-core-bestpractices,
shadcn-svelte, best-practices + security ( better-auth ), prisma-cli, prisma-client-api,
supabase-postgres-best-practices, vitest. Plus `impeccable` ( its own installer ) and
`spec-chore` ( ours: the coverage chore ). Refresh with `npx skilld update` and
`npx impeccable update`; stop the dev server first on Windows. `caveman` and `ponytail` come
from the skills CLI ( locked in `skills-lock.json`, refresh with `npx skills update -p` );
`graphify` is its own installer's Linux copy ( `graphify install --platform claude`, then copy
`~/.claude/skills/graphify` here ). They're in the repo so cloud sessions have them: a cloud
session reads nothing from `~/.claude` and installs no plugins. `scripts/cloud-setup.sh` ( a
SessionStart hook, cloud only ) installs dependencies and builds the graph there.
