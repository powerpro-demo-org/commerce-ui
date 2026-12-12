# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this repo is

An **author repo**: the apps this author publishes to the platform's marketplace, which orgs then install.
One folder per app (`commerce/`, `hr/`). The apps are not standalone: they run on the platform in the sibling
repo `../platform`, where the installer and most design docs live (`../platform/backlog/`). Comments here that
cite `backlog/docs/...` or `TASK-nn` usually mean the **platform** backlog. An author doesn't need that repo: the
packer comes with the platform's `app-publishing` skill (below).
The platform repo no longer holds commerce or hr (nor the storefront): this repo is their only copy.

## How an author works (platform decision-47)

An author repo works **only through MCP + skills + public addresses** (org URL, data API, publishable key) as the
author's own app-builder account in their workshop org. No `DB_URL`, no `WORKFLOWS_API_TOKEN`, no
`SUPABASE_SECRET_KEY`, no copy of the platform's `.env`; third-party keys (Stripe test, Google Maps) live in the
workshop org's Connections. `.env` holds only public addresses (for `pnpm storefront:dev`).

The loop (README "The author loop", the platform's `app-publishing` skill): pack -> upload with `workos_file` ->
`workos_app` preflight / install into the workshop -> check with `workos_process` `dry_run` on the processes'
scenarios -> submit to the marketplace. **Author checks are app content**: BPMN scenarios on the processes
(`template/bpmn/<process>.json` node `scenarios`, setup scripts in `template/bpmn/<process>/scenarios/`), run as
the author through MCP. Don't write white-box smokes on direct DB access or the service token (the old ones were
dropped, platform TASK-96.10); the demo is the bundled `demo/*.json` rows only.

## App layout

Each app folder is what the packer reads; the format is documented in the packer's header comment (`pack.mjs`).

- `manifest.json` — identity, `schema`, `requires` (apps, connectors), and `ui.path` for an app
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
- `demo/` — sample rows as `<schema>.<table>.json`, bundled with the app.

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
- The storefront talks to the platform's public door through the `storefront` realm (`commerce.storefront` from outside), its roles
  (`managed/roles/storefront-*`), GraphQL queries (`managed/queries/storefront-*`) and meta-actions called by name.

TypeScript workspace (pnpm, see `pnpm-workspace.yaml`):

- `commerce/lib` (`@commerce/lib`) — store/admin types and client helpers (`StoreCart`, …), shared by the storefront and storefront-ui.
- `commerce/storefront-ui` (`@commerce/storefront-ui`) — token-driven components, theme contract, templates
  (a site picks one by `commerce.site.template`), and emails. Internal imports use `#ui`, `#theme`, `#format`, `#email`.
- `commerce/storefront` — the React Router 7 (Vite, Tailwind 4) app; it is the manifest's `ui.path`.
- `commerce/smokes/smoke-forms.ts` — the forms' references and button scripts, run with a recorder api (no DB).

## hr

Role applications (who may apply for a role, the application, HR review). SQL + managed facts/state-machines +
templates only; no TypeScript. Its process carries scenarios (applies / approve / reject).

## Commands

Run from the repo root.

```sh
pnpm install
pnpm typecheck                     # lib, storefront-ui, storefront, smokes
pnpm storefront:dev                # storefront dev server, against the org's public addresses in .env

# Pack for the marketplace (prints sha256). The packer is the app-publishing skill's scripts/pack.mjs (Node 20+ and
# git only): workos_skill "app-publishing" gives its download link; fetch it outside the repo, and again after each
# platform release. An app with a ui folder records {repo, path, sha} from origin, so commit and push first.
# Then upload / install / dry-run / submit through MCP (README).
curl -s -o /tmp/pack.mjs '<url of scripts/pack.mjs from workos_skill>'
node /tmp/pack.mjs <appDir> --out <file.tar.gz>
```

Repo-only checks (print `PASS`/`FAIL` lines; need no DB and no services):

```sh
pnpm tsx commerce/smokes/smoke-forms.ts
pnpm tsx commerce/lib/run-samples.ts
pnpm tsx commerce/storefront-ui/run-samples.ts
```
