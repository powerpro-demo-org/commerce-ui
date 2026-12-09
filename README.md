# fde-commerce

Author repo: the apps this author publishes to the marketplace, which orgs then install from it.
Repos are per author, not per vertical or app — one folder per app.

## Layout

```
<app>/
  manifest.json   # app identity; an app with a customer-facing UI adds "ui": {"path": "<folder>"}
  schema/         # SQL, packed as is
  managed/        # managed items, one folder per kind, compiled at pack time
  template/       # template items, one folder per kind, compiled at pack time
  demo/           # demo data (*.json); demo/generate/ is a dev tool and is not packed
```

The format is documented in the header comment of
`../platform/tools/supabase/apps/package/pack.mjs`.

## Packing

```sh
pnpm tsx ../platform/tools/supabase/apps/package/pack.mjs <appDir> --out <file.tar.gz>
```

Prints the bundle's sha256. For an app with a UI folder, the bundle records `{repo, path, sha}`
from this repo's `origin` remote, so the folder must be committed and pushed before packing.

## Apps

- `commerce` — multi-channel order management: catalog, carts, orders, payments, fulfillment, refunds.
  Its customer-facing UI is `commerce/storefront` (manifest `ui.path`), built on `commerce/storefront-ui` and
  `commerce/lib`.
- `hr` — role applications: who may apply for a role, the application, HR's review.

Both moved here from `../platform/tools/supabase/apps/{commerce,hr}` in platform TASK-96.6.

## Local dev loop

Needs the platform running locally and a `.env` here with `DB_URL` copied from `../platform/.env`.

```sh
pnpm install
pnpm typecheck
pnpm tsx ../platform/tools/supabase/apps/install.mjs commerce --target local --demo
pnpm tsx --env-file=.env commerce/smokes/smoke-cart.ts   # any smokes/smoke-*.ts
pnpm storefront:dev
```

## Project management

Tasks, docs and decisions live in `backlog/` (Backlog.md, `backlog` CLI). Agent instructions: `AGENTS.md`, `CLAUDE.md`.
