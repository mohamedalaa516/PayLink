# PayLink

NestJS backend for PayLink. The API surface currently covers account registration/lookup, ledger-derived wallet balances, bill inquiries, and the TopUpNet status callback. Swagger UI is served at **`/api/docs`** (OpenAPI JSON at `/api/docs-json`).

## Prerequisites

- Node.js 24 (matches CI and the Docker image)
- npm 11+
- PostgreSQL 17+ — either the `db` service in `docker-compose.yml` or a local server

## Install and run

```bash
npm ci
npm run start:dev
```

The app reads `DATABASE_URL`, or `DB_HOST` / `DB_PORT` / `DB_USERNAME` / `DB_PASSWORD` / `DB_DATABASE`. Defaults match `docker-compose.yml` (`paylink` / `password` / `paylink` on port 5432).

To bring up the full stack (app, PostgreSQL, and the three mock billers):

```bash
docker compose up --build
```

## Verification

```bash
npm run build
npm run lint
npm test -- --runInBand
npm run test:e2e
```

`npm test` runs unit tests plus `*.integration.spec.ts` files that are not database-gated. Database-gated suites skip automatically unless their environment variable is set.

## PostgreSQL integration tests

Two suites require a real PostgreSQL database. Both create an **isolated schema per run** (process id + timestamp), apply the real TypeORM migrations, and drop the schema in `afterAll`, so they are repeatable and do not touch application data.

| Suite | Required environment variable | Purpose |
| --- | --- | --- |
| `src/wallet/wallet-concurrency.postgres.integration.spec.ts` | `WALLET_TEST_DATABASE_URL` | Hard Case #4: two overlapping 80 EGP holds against a 100 EGP wallet |
| `src/audit/audit.postgres.integration.spec.ts` | `AUDIT_TEST_DATABASE_URL` | Append-only audit-log trigger and rollback protections |

The connection URL must point to a database where the user can `CREATE SCHEMA`. With the default Compose database:

```bash
# POSIX
export WALLET_TEST_DATABASE_URL='postgres://paylink:password@127.0.0.1:5432/paylink'
export AUDIT_TEST_DATABASE_URL="$WALLET_TEST_DATABASE_URL"
npm test -- --runInBand wallet-concurrency.postgres.integration.spec.ts
npm test -- --runInBand audit.postgres.integration.spec.ts
```

```powershell
# Windows PowerShell
$env:WALLET_TEST_DATABASE_URL = 'postgres://paylink:password@127.0.0.1:5432/paylink'
$env:AUDIT_TEST_DATABASE_URL = $env:WALLET_TEST_DATABASE_URL
npm.cmd test -- --runInBand wallet-concurrency.postgres.integration.spec.ts
npm.cmd test -- --runInBand audit.postgres.integration.spec.ts
```

To run every database-gated suite at once, set both variables and run `npm test -- --runInBand`.

The Hard Case #4 test proves concurrency rather than assuming it: both hold requests execute in separate `DataSource.transaction` calls, each query confirms a distinct `pg_backend_pid()`, and a barrier holds both transactions open until both have started, before they race for the wallet row lock.

## Documentation

- `docs/chain-of-responsibility-critique.md` — fraud-validation pattern critique for the final report
- `docs/wallet-hold-concurrency-review.md` — Wallet Hold/concurrency review and the processor integration issue
- `docs/adr/` — architectural decision records
