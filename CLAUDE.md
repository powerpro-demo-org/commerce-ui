# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this repo is

An **author repo**: the apps this author publishes to the platform's marketplace, which orgs then install.
One folder per app (`commerce/`, `hr/`). The apps are not standalone: they run on the platform in the sibling
repo `../platform`, and the packer, installer, smoke conventions and most design docs live there
(`../platform/tools/supabase/apps/`, `../platform/backlog/`). Comments here that cite `backlog/docs/...` or
`TASK-nn` usually mean the **platform** backlog.
The platform repo no longer holds commerce or hr (nor the storefront): this repo is their only copy, and their
smokes live here, self-contained (no platform code).

## How an author works (platform decision-47)

An author repo works **only through MCP + skills + public addresses** (org URL, data API, publishable key) as the
author's own app-builder account. No `DB_URL`, no `WORKFLOWS_API_TOKEN`, no `SUPABASE_SECRET_KEY`, no copy of the
platform's `.env`; third-party keys (Stripe test, Google Maps) live in the workshop org's Connections, not in `.env`.

The smokes and `demo/generate` predate this and still use direct DB access and the service token (through
`@commerce/dev`). They are being moved to MCP tools under platform TASK-96.10 (design:
`../platform/backlog/docs/designs/2026-12-09-author-repo-mcp-only.html`): `workos_action` (an action by name),
`workos_process` (lifecycle, dry run, retry, instances, user tasks), `workos_test_run` (rolled back, as an app role
or realm account); the demo becomes bundled rows with relative times resolved at install. Until then, **don't
extend `@commerce/dev` or write new smokes on `DB_URL`**. Paused ports kept as reference only (direct DB, to be
rewritten on the MCP tools): `commerce/smokes/smoke-cube.ts`, `smoke-amazon.ts`, `smoke-amazon-push.ts`,
`smokes/support/amazon.ts`, `hr/smokes/smoke-role-applications.mjs`.

## App layout

Each app folder is what the packer reads; the format is documented in the header comment of
`../platform/tools/supabase/apps/package/pack.mjs`.

- `manifest.json` — identity, `schema`, `requires` (apps, connectors), `demo.generate`, and `ui.path` for an app
  with a customer-facing UI. Its `$comment` is the best one-paragraph overview of the app.
- `schema/` — Postgres SQL, packed as is. Applied by the platform's `install.mjs` (not `deploy-schema.sh`).
  Files load in lexical order and must be idempotent; the numeric prefix is the dependency order (FKs inline).
  One schema per org database, no `tenant_id`.
- `managed/` — items the platform owns and updates on install, one folder per kind (`facts`, `meta-actions`,
  `state-machines`, `formulas`, `queries`, `realms`, `roles`, `forms`, `documents`, `cube`, `skills`). Items are
  JSON with a stable `id` (UUID) and `name`; code sits beside it (`.sql`, `.js`, `.graphql`) and is referenced by
  the JSON (e.g. a meta-action's `"engine": "sql", "script": "cart-complete.sql"`).
- `template/` — items each org copies once and then owns (`bpmn` processes, `dockviews` boards, `forms`,
  `subscriptions`, `roles`).
- `demo/` — sample rows as `<schema>.<table>.json`; `demo/generate/` is a dev tool, not packed.

## commerce architecture

A multi-channel OMS. Business logic lives **in the database**:

- `schema/00–59` — tables by domain. `schema/60-calc` — pure calculation functions (money, price, tax,
  promotion, totals). `schema/70–98` — operations per domain (catalog, cart, checkout, payment, channel,
  fulfillment, customer, boards). Most of these folders have a `README.md` describing their sub-structure
  (e.g. `80-cart`: `api/` entry points lock → change → `cart_recompute` → return `store_cart`; one call = one
  transaction). Read the folder README before changing a domain.
- Business errors raise SQLSTATE `CM400` / `CM404` / `CM409` (HTTP status in the code; surfaces as the
  platform's `RowRuleError`). Messages are shown to callers and never contain `" - "`.
- Row amounts are kept by `managed/formulas/`; lifecycles by `managed/state-machines/` (order, fulfillment,
  refund-request); side effects run as `managed/meta-actions/` triggered by `managed/facts/` and the
  `template/bpmn` processes. External connectors: stripe, amazon_sp_api, google_maps.
- The storefront talks to the platform's public door through the `storefront` realm, its roles
  (`managed/roles/storefront-*`), GraphQL queries (`managed/queries/storefront-*`) and meta-actions called by name.

TypeScript workspace (pnpm, see `pnpm-workspace.yaml`):

- `commerce/lib` (`@commerce/lib`) — store/admin types and client helpers (`StoreCart`, …), shared by the UI and smokes.
- `commerce/storefront-ui` (`@commerce/storefront-ui`) — token-driven components, theme contract, templates
  (a site picks one by `commerce.site.template`), and emails. Internal imports use `#ui`, `#theme`, `#format`, `#email`.
- `commerce/storefront` — the React Router 7 (Vite, Tailwind 4) app; it is the manifest's `ui.path`.
- `commerce/dev` (`@commerce/dev`) — `db` (knex on `DB_URL`), `RowRuleError`, helpers for smokes/demo (legacy
  direct access; see decision-47 above).
- `commerce/smokes` — smoke scripts against the real local database; `smokes/support/` drives the shop/door/processes.

## hr

Role applications (who may apply for a role, the application, HR review). SQL + managed facts/state-machines +
templates only; no TypeScript. (`hr/smokes/smoke-role-applications.mjs` is a paused direct-DB port, reference only.)

## Commands

Run from the repo root.

```sh
pnpm install
pnpm typecheck                     # all TS projects (lib, storefront-ui, storefront, dev, smokes, demo/generate)
pnpm storefront:dev                # storefront dev server

# Install an app into the local org (from the platform repo's tooling)
pnpm tsx ../platform/tools/supabase/apps/install.mjs commerce --target local [--demo] [--reset-template]
pnpm tsx ../platform/tools/supabase/apps/install.mjs hr --target local

# Pack for the marketplace (prints sha256). An app with a ui folder records {repo, path, sha} from origin,
# so commit and push first.
pnpm tsx ../platform/tools/supabase/apps/package/pack.mjs <appDir> --out <file.tar.gz>
```

Tests are standalone scripts printing `PASS`/`FAIL` lines. These need nothing (no DB, no services):

```sh
pnpm tsx commerce/smokes/smoke-forms.ts                     # forms' references and button scripts
pnpm tsx commerce/lib/run-samples.ts
pnpm tsx commerce/storefront-ui/run-samples.ts
```

The rest (`commerce/smokes/smoke-*.ts`, `smokes/samples/run.ts`, `demo/generate/run.ts`) still need direct access to
a local platform (`pnpm tsx --env-file=.env <file>`, `.env` with `DB_URL` and the service token) until TASK-96.10
moves them to MCP; see each file's header.

Smokes derive expected values from `commerce/demo/*.json` and clean up what they create. Don't run a smoke while
the demo generator is running.
