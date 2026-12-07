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

None yet. `commerce` (with its storefront UI as a subfolder) and `hr` move here from
`../platform/tools/supabase/apps/{commerce,hr}` in platform TASK-96.6; until then the platform repo
is their single source.

## Local dev loop

TODO (platform TASK-96.6 AC#4): pack here, install into the local org.
