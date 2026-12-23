# ChekkPoint

Race timing and tracking for trail and road running, mountain biking and rally. Organizations set up courses, timing points and event groups; volunteers log punches at checkpoints; race control watches custody, search-and-rescue alerts and the raw timing stream; officials audit splits and certify results. [scope.md](scope.md) is the product specification and [docs/](docs) holds the feature list, sitemap and style guide.

Built with TanStack Start (SolidJS), Drizzle ORM on Postgres, Better Auth, Tailwind CSS v4 and Kobalte via solid-ui.

## Getting started

```bash
pnpm install
cp .env.example .env    # then set BETTER_AUTH_SECRET to a long random string
pnpm services:up
pnpm db:migrate
pnpm db:seed-public     # optional demo organizations, races and entrants
pnpm dev                # http://localhost:3000
```

Sign up in the app, then run `pnpm auth:make-admin <email>` to make that account a platform admin.

## Local services

Postgres, Redis, Electric and Mailpit run in Docker via `compose.yaml`, using the credentials in `.env.example`. `pnpm dev` starts them and waits until they are healthy. They keep running after the dev server stops, so the next start is fast.

Postgres runs with `wal_level=logical` so [Electric](https://electric-sql.com) can stream changes. Electric listens on `localhost:3001`; the browser only reaches it through the app's shape proxy (`src/electric/proxy.ts`).

Auth emails go to [Mailpit](https://mailpit.axllent.org) over SMTP on `localhost:1025`; read them at http://localhost:8025. In development, if `SMTP_URL` is unset, emails are printed to the server log instead. In production without `SMTP_URL`, emails are not sent and only the recipient and subject are logged. Production refuses to start without `ELECTRIC_SECRET`.

```bash
pnpm services:down   # stop the services (data is kept)
pnpm services:reset  # wipe all data and start fresh
pnpm services:logs   # follow container logs
pnpm db:generate     # write a migration after changing src/db/schema.ts
pnpm db:studio       # browse the database
```

## Checks

```bash
pnpm typecheck   # tsc --noEmit
pnpm test        # node --test over src/**/__tests__
pnpm check       # Biome lint and format
pnpm smoke       # request every page against a running server
```

`pnpm build` runs the typecheck first, so a type error fails the build and the deploy.

`pnpm smoke` signs up `smoke-test@chekkpoint.local`, makes it an owner of every organization, and checks each page for an error status or a server error in the HTML, plus the admin-only pages as a non-admin and an admin. It changes data, so point it only at a local or throwaway database: set `DATABASE_URL`, and `SMOKE_BASE_URL` if the server isn't on `http://localhost:3000`.

## How some pieces work

- **Field app (`/field`).** The installable app volunteers record times with. After one online visit it opens and records with no signal: a service worker caches the app, an event pack (stations, courses, roster, staff) is kept in IndexedDB, and punches and runners sync through Electric (`/api/shapes/field/*`) into an OPFS SQLite database. Writes go into a durable outbox (`@tanstack/offline-transactions`) and are retried until the server accepts or rejects them. Each punch carries a client id, so a retry never records it twice. Devices record with a device grant (a bearer token from a personal setup or a station link) instead of a session, so an expired sign-in doesn't stop a station. A device that was never set up can keep an offline logbook; its times reach the raw stream as "Logbook to review" for an official to accept.
- **Live pages.** Race-day pages and public results refresh every 15 to 30 seconds while the tab is visible. A refresh is skipped while a dialog is open or a field has focus.
- **Audit trail.** Split edits, inserts, deletes and rebuilds are recorded per entrant in `split_time_audits`, and the history survives the split it describes being deleted.
- **Platform admin pages.** `/manage-db`, `/hello` and `/redis` are diagnostics for platform admins; anyone else gets a 404.

## Deploying

Nitro builds a self-contained Node server:

```bash
pnpm build
pnpm start
```

`pnpm start` sets `NODE_ENV=production`, which enforces the production-only environment checks in `src/env.ts`. Deploy schema changes by applying migrations before the new code serves traffic.

Apply migrations from inside the app container, so Postgres never needs a public proxy: `railway ssh --service ChekkPoint -- node_modules/.bin/drizzle-kit migrate`.

### Railway: Electric sync

The field app and the admin `/hello` page sync through Electric, which needs one-time setup on Railway.

1. **Enable logical replication on Postgres.** Connect (`railway connect Postgres`, or `psql` with the public URL), then:

   ```sql
   ALTER SYSTEM SET wal_level = 'logical';
   ALTER SYSTEM SET max_slot_wal_keep_size = '10GB';
   ```

   `max_slot_wal_keep_size` caps the WAL a stopped Electric can pin through its replication slot, so the disk can't fill. Restart the Postgres service and check that `SHOW wal_level;` returns `logical`. If the settings don't survive a restart, set the service's start command to:

   ```
   /usr/bin/tini -g -- /usr/local/bin/wrapper.sh postgres -p 5432 -c listen_addresses=* -c wal_level=logical -c max_slot_wal_keep_size=10GB
   ```

   Then give Electric its own least-privilege role instead of the superuser, and publish the synced tables yourself:

   ```sql
   CREATE ROLE electric WITH LOGIN REPLICATION PASSWORD '<a long random password>';
   GRANT SELECT ON hello_world, raw_timing_events, entrants TO electric;
   CREATE PUBLICATION electric_publication_default
     FOR TABLE hello_world, raw_timing_events, entrants;
   ```

   If the publication already exists, add the field tables to it instead:

   ```sql
   GRANT SELECT ON raw_timing_events, entrants TO electric;
   ALTER PUBLICATION electric_publication_default ADD TABLE raw_timing_events, entrants;
   ```

   Grant `SELECT` and add each newly synced table to the publication as you add shapes. Synced tables also need `REPLICA IDENTITY FULL`, which their migrations set.

2. **Add an Electric service** from the Docker image `electricsql/electric:1.8.1` (keep this in step with `compose.yaml`). Give it these variables:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | a direct (not pooled) connection URL for the `electric` role, e.g. `postgresql://electric:<password>@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/${{Postgres.PGDATABASE}}` |
   | `ELECTRIC_MANUAL_TABLE_PUBLISHING` | `true` (the role can't alter tables or create publications) |
   | `ELECTRIC_SECRET` | a long random string |
   | `PORT` | `3000` (Electric's port; Railway's healthcheck uses it) |
   | `ELECTRIC_STORAGE_DIR` | `/var/lib/electric/persistent` |
   | `ELECTRIC_DATABASE_USE_IPV6` | `true` |
   | `ELECTRIC_LISTEN_ON_IPV6` | `true` |

   Attach a volume at `/var/lib/electric/persistent`, set the healthcheck path to `/v1/health`, and don't give it a public domain.

3. **Point the app at Electric** by adding these to the app service:

   | Variable | Value |
   | --- | --- |
   | `ELECTRIC_URL` | `http://${{Electric.RAILWAY_PRIVATE_DOMAIN}}:3000` |
   | `ELECTRIC_SECRET` | `${{Electric.ELECTRIC_SECRET}}` |

### AWS: email through SES

Everything in the `chekkpoint` AWS account is Terraform in [infra/](infra). DNS for `chekk.live` stays in Railway, so its records are added there by hand. Sign in with `aws sso login --profile chekkpoint`, then work from `infra/`.

**Bootstrap (once).** The state bucket is managed by the same Terraform that uses it, so the first apply runs on local state:

```bash
printf 'terraform {\n  backend "local" {}\n}\n' > backend_override.tf
terraform init
terraform apply -target=aws_s3_bucket.tfstate -target=aws_s3_bucket_versioning.tfstate \
  -target=aws_s3_bucket_server_side_encryption_configuration.tfstate \
  -target=aws_s3_bucket_public_access_block.tfstate
rm backend_override.tf
terraform init -migrate-state
rm terraform.tfstate terraform.tfstate.backup
```

**Apply and wire up.**

1. `terraform apply`.
2. Add every record from `terraform output dns_records` to the `chekk.live` zone in Railway. SES verifies the domain once the DKIM records resolve, usually within minutes; `aws sesv2 get-email-identity --email-identity chekk.live --profile chekkpoint` shows `VerifiedForSendingStatus`.
3. On the ChekkPoint service, set `SMTP_URL` to `terraform output -raw smtp_url` and `EMAIL_FROM` to `terraform output -raw email_from`.

New accounts start in the SES sandbox, which only delivers to verified addresses. Terraform can't request production access; it's a one-time `aws sesv2 put-account-details --production-access-enabled …` call, which AWS reviews within a day.

## UI components

UI follows the `ui-components` skill in `.agent/skills/ui-components/SKILL.md`: components come from [solid-ui](https://www.solid-ui.com) and Kobalte primitives, styled with the tokens in [docs/style-guide.md](docs/style-guide.md).
