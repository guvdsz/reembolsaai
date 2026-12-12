# ReembolsaAI

ReembolsaAI is an expense reimbursement API. Employees submit receipts, AI
extracts receipt details and recommends an outcome, and managers review
reimbursements and record final decisions. The API stores reimbursement data in
PostgreSQL and receipt files in Supabase Storage.

## Features

- Employee and manager accounts with company-scoped access.
- Receipt uploads with duplicate detection and retry for failed processing.
- Structured receipt extraction and AI recommendations.
- A shared monthly AI budget of US$1.00 per company by default.
- Server-side checks for receipt details, duplicate claims, and company budgets.
- Manager approval or rejection with an optional comment.
- Usage and timing records for AI calls.

## Technology

- Node.js 26.13.0 and TypeScript
- NestJS 12
- PostgreSQL 19 and Prisma ORM 7
- Claude (Anthropic) via the Vercel AI SDK
- Supabase Storage

## Requirements

- Node.js 26.13.0 and npm
- Docker Compose, or a PostgreSQL database for local development
- An Anthropic API key
- A Supabase project with a Storage bucket

## Run with Docker Compose

Copy the example environment file and fill in the required values:

```sh
cp .env.example .env
```

Set a strong, URL-safe `POSTGRES_PASSWORD`, `JWT_ACCESS_SECRET`, and
`JWT_REFRESH_SECRET`. Configure `AI_GATEWAY_API_KEY`, `AI_MODEL`,
`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_BUCKET`, and the input/output
token prices for your selected model. Set `LLM_TIMEOUT_MS` to a positive
number, such as `30000`.

Start the services:

```sh
docker compose up --build -d
```

Compose starts PostgreSQL, applies migrations, loads the development seed data,
and then starts the API. The API listens on port `3000`; set `API_PORT` to use
another host port. Follow logs with `docker compose logs -f api` and stop the
services with `docker compose down`. The `postgres_data` volume preserves
database contents when the services stop.

The Compose configuration builds `DATABASE_URL` for the API using the internal
database hostname `postgres`. Do not use that hostname when running the API
directly on your host machine.

> **Development accounts only:** Compose seeds accounts with a shared,
> predictable password. Do not expose these accounts or the seeded data in a
> production deployment.

## Run locally

Start a PostgreSQL database and copy the example environment file:

```sh
cp .env.example .env
```

For an API running directly on your host, edit `.env` so `DATABASE_URL` uses
`localhost` instead of Docker's `postgres` hostname. For example:

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/reembolsaai?schema=public
```

URL-encode special characters in the connection-string username or password.
Configure the other required variables as described above. Then install
dependencies, generate the Prisma Client, apply migrations, seed the
development accounts, and start the API:

```sh
npm ci
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
npm run start:dev
```

The API is available at `http://localhost:3000` unless `PORT` is set. When
running locally, `DATABASE_URL` must point to a database reachable from the
host.

## Environment variables

| Variable                                   | Required for       | Description                                                                                     |
| ------------------------------------------ | ------------------ | ----------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                             | API and Prisma CLI | PostgreSQL connection string.                                                                   |
| `JWT_ACCESS_SECRET`                        | Authentication     | Secret used to sign access tokens.                                                              |
| `JWT_REFRESH_SECRET`                       | Authentication     | Secret used to sign refresh tokens.                                                             |
| `AI_GATEWAY_API_KEY`                       | AI processing      | Anthropic API key. The existing variable name is retained.                                      |
| `AI_MODEL`                                 | AI processing      | Anthropic model ID, e.g. `claude-sonnet-4-5`.                                                    |
| `SUPABASE_URL`                             | File storage       | Supabase project URL.                                                                           |
| `SUPABASE_SECRET_KEY`                      | File storage       | Supabase server-side secret key. Keep it private.                                               |
| `SUPABASE_BUCKET`                          | File storage       | Existing Supabase Storage bucket for receipts.                                                  |
| `LLM_TIMEOUT_MS`                           | API                | Positive integer timeout for model calls.                                                       |
| `PORT`                                     | Local API          | Port the API listens on; defaults to `3000`.                                                    |
| `NODE_ENV`                                 | API                | NestJS environment; defaults to `development`.                                                  |
| `POSTGRES_DB`                              | Docker Compose     | Database name; the example file sets it to `reembolsaai`.                                       |
| `POSTGRES_USER`                            | Docker Compose     | Database user; the example file sets it to `reembolsaai`.                                       |
| `POSTGRES_PASSWORD`                        | Docker Compose     | Database password. Use a URL-safe value.                                                        |
| `API_PORT`                                 | Docker Compose     | Published API port; the example file sets it to `3000`.                                         |
| `TEST_DATABASE_URL`                        | Integration tests  | Separate PostgreSQL database with migrations applied before running database integration tests. |
| `EVAL_INPUT_PRICE_USD_PER_MILLION_TOKENS`  | API and evaluations | Current model input-token price; required to calculate company AI spend.                        |
| `EVAL_OUTPUT_PRICE_USD_PER_MILLION_TOKENS` | API and evaluations | Current model output-token price; required to calculate company AI spend.                       |
| `EVAL_MAX_COST_USD`                        | AI evaluations     | Maximum evaluation spend; defaults to `5`.                                                      |
| `EVAL_PARALLEL_CALLS`                      | AI evaluations     | Concurrent evaluation calls; defaults to `3` (maximum `4`).                                     |

Keep `.env` out of version control. The variables used by the API and Compose
are listed in `.env.example`; evaluation-specific variables are described in
[evals/README.md](./evals/README.md).

AI processing currently supports Claude through the `@ai-sdk/anthropic`
provider. Use an Anthropic API key in `AI_GATEWAY_API_KEY` and an Anthropic
model ID in `AI_MODEL`.

## Seed accounts

`npx prisma db seed` creates two development companies, one manager and one
employee per company, a system company with an admin account, and the
reimbursement categories. All seeded users use the password `Seed123!`.

| Company            | Name             | Email                      | Role             |
| ------------------ | ---------------- | -------------------------- | ---------------- |
| Acme               | Alice Manager    | `manager@acme.test`        | `GERENTE`        |
| Acme               | Charlie Employee | `employee@acme.test`       | `FUNCIONARIO`    |
| Globex             | Bob Manager      | `manager@globex.test`      | `GERENTE`        |
| Globex             | Diana Employee   | `employee@globex.test`     | `FUNCIONARIO`    |
| ReembolsaAI System | SYSTEM           | `system@reembolsaai.test`  | `ADMINISTRADOR`  |

Seeded company and user IDs are generated by the database and may differ between
environments.

## API

Protected endpoints require an access token in the `Authorization: Bearer
<token>` header. Access tokens last 15 minutes; refresh tokens last 7 days.

| Method | Path                                         | Access        | Description                                                                                                                                                    |
| ------ | -------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST` | `/auth/register`                             | Manager       | Register an employee under an active company.                                                                                                                  |
| `POST` | `/auth/login`                                | Public        | Exchange an email and password for access and refresh tokens.                                                                                                  |
| `POST` | `/auth/refresh`                              | Public        | Exchange a refresh token for a new token pair.                                                                                                                 |
| `POST` | `/auth/logout`                               | Authenticated | Revoke refresh tokens for the current user.                                                                                                                    |
| `GET`  | `/auth/me`                                   | Authenticated | Return the current user's profile.                                                                                                                             |
| `POST` | `/companies`                                 | Admin         | Create a company.                                                                                                                                              |
| `GET`  | `/companies`                                 | Admin         | List active companies.                                                                                                                                         |
| `GET`  | `/companies/:companyId`                      | Admin         | Get an active company.                                                                                                                                         |
| `PATCH`  | `/companies/:companyId`                      | Admin         | Update an active company.                                                                                                                                       |
| `DELETE` | `/companies/:companyId`                      | Admin         | Soft-delete a company and disable its users.                                                                                                                   |
| `GET`  | `/reimbursements`                            | Authenticated | List reimbursements. Employees see their own; managers see their company's. Supports `page` and `pageSize` (defaults: `1` and `20`; maximum page size: `100`). |
| `POST` | `/reimbursements`                            | Employee      | Submit a receipt as multipart form data in the `file` field.                                                                                                   |
| `POST` | `/reimbursements/:reimbursementId/reprocess` | Employee      | Retry processing an eligible reimbursement owned by the employee.                                                                                              |
| `POST` | `/reimbursements/:reimbursementId/decision`  | Manager       | Record an `APROVADO` or `REJEITADO` decision, with an optional comment.                                                                                        |

Receipt uploads accept JPEG, PNG, WebP, or PDF files up to 5 MB. Registration
requires an existing, active `companyId`; seed companies can be used for local
development. Soft-deleted companies are omitted from reads, and their users
cannot log in, refresh tokens, or use existing access tokens.
Each company shares a monthly AI budget of US$1.00 by default. Usage is
calculated from model token counts, rounded up to whole cents per call, and
aggregated by UTC calendar month. Calls are blocked after recorded usage reaches
the limit; company endpoints do not expose the budget for editing.

Example login with a seeded employee account:

```sh
curl -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"employee@acme.test","password":"Seed123!"}'
```

The login response includes `accessToken`, `refreshToken`, and their respective
expiration times in seconds. Application errors use the
`application/problem+json` media type.

Submit a receipt using the access token returned by login:

```sh
curl -X POST http://localhost:3000/reimbursements \
  -H 'Authorization: Bearer ACCESS_TOKEN' \
  -F 'file=@receipt.pdf'
```

Managers can record a decision with:

```sh
curl -X POST http://localhost:3000/reimbursements/REIMBURSEMENT_ID/decision \
  -H 'Authorization: Bearer MANAGER_ACCESS_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{"decision":"APROVADO","comment":"Receipt verified"}'
```

## Database

The Prisma schema is in `prisma/schema.prisma`; migrations are in
`prisma/migrations/`. Apply committed migrations with:

```sh
npx prisma migrate deploy
```

Regenerate the client after changing the schema:

```sh
npx prisma generate
```

Use `npx prisma db seed` to create or update the development seed records.

## Development commands

| Command             | Purpose                                                                    |
| ------------------- | -------------------------------------------------------------------------- |
| `npm run start:dev` | Start the API with watch mode.                                             |
| `npm run build`     | Compile the application.                                                   |
| `npm run lint`      | Lint source, tests, and evaluations.                                       |
| `npm test`          | Run unit tests.                                                            |
| `npm run test:e2e`  | Run database integration tests when `TEST_DATABASE_URL` is configured.     |
| `npm run evals`     | Run paid AI receipt evaluations; see [evals/README.md](./evals/README.md). |

## Project layout

- `src/auth/` — registration, login, and token management.
- `src/reimbursement/` — receipt uploads, processing, budgets, and decisions.
- `src/llm/` — receipt extraction, recommendations, and AI call metrics.
- `src/storage/` — Supabase Storage integration.
- `src/prisma/` — Prisma service and generated client.
- `prisma/` — schema, migrations, and seed script.
- `test/` — database integration tests.
- `evals/` — standalone AI evaluation runner and test data.
