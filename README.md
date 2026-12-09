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
                  #   (template/bpmn/<process>/scenarios/: the processes' dry-run scenarios)
  demo/           # demo rows (<schema>.<table>.json), bundled with the app
```

The format is documented in the header comment of the packer (`pack.mjs`, below).

## Apps

- `commerce` — multi-channel order management: catalog, carts, orders, payments, fulfillment, refunds.
  Its customer-facing UI is `commerce/storefront` (manifest `ui.path`), built on `commerce/storefront-ui` and
  `commerce/lib`.
- `hr` — role applications: who may apply for a role, the application, HR's review.

Both moved here from `../platform/tools/supabase/apps/{commerce,hr}` in platform TASK-96.6.

## The author loop

The author works as their own app-builder account in their workshop org, through the platform's MCP tools and
skills and its public addresses only (platform decision-47): no database URL, service token or secret key.
Third-party keys (Stripe test, Google Maps) are set in the workshop org's Connections. The platform's
`app-publishing` skill has the details.

1. **Pack** the app (prints the bundle's sha256). The packer ships with the platform's `app-publishing` skill
   as one file needing only Node 20+ and git: `workos_skill` `app-publishing` lists the skill's files with download
   links; fetch `scripts/pack.mjs` (outside this repo), and fetch it again after each platform release.
   An app with a UI folder records `{repo, path, sha}` from this repo's `origin`, so commit and push first; pack
   refuses uncommitted changes in that folder.
   ```sh
   curl -s -o /tmp/pack.mjs '<url of scripts/pack.mjs from workos_skill>'
   node /tmp/pack.mjs commerce --out /tmp/commerce.tar.gz
   ```
2. **Upload** it: `workos_file` (bucket `installed-bundles`, name `<sha256>.tar.gz`, `upload: true`), then
   `curl -s -X PUT -H 'content-type: application/gzip' --data-binary @/tmp/commerce.tar.gz '<url>'`.
3. **Preview and install** it in the workshop: `workos_app` `preflight` with the hash, then `install`
   (`expect` = the app's id for an upgrade, `reset_template: true` to take the new templates too).
4. **Check** it: run the processes' scenarios with `workos_process` `dry_run` (rolled back; it reports each
   path's steps and effects). commerce's order, refund and fulfillment processes carry their scenarios; hr's
   role-application process has applies / approve / reject (first set one role's Approval process to
   Role application process in the workshop, Access › Role: a scenario can't create roles).
5. **Submit** it to the marketplace (`marketplace-submit`, from the marketplace's org).

Checks that need nothing but this repo:

```sh
pnpm install
pnpm typecheck
pnpm tsx commerce/smokes/smoke-forms.ts          # forms' references and button scripts
pnpm tsx commerce/lib/run-samples.ts
pnpm tsx commerce/storefront-ui/run-samples.ts
pnpm storefront:dev                              # the storefront against your org's public addresses (.env)
```

## Project management

Tasks, docs and decisions live in `backlog/` (Backlog.md, `backlog` CLI). Agent instructions: `AGENTS.md`, `CLAUDE.md`.
