# reembolsaai

## Docker

Configure the required API secrets in `.env` (see `.env.example`), then start
the API and PostgreSQL 19 with:

```sh
docker compose up --build -d
```

The API is available on port `3000` by default; set `API_PORT` to change the
host and container port. PostgreSQL data is persisted in the `postgres_data`
volume. Database migrations must be applied separately before deploying the
API. The runtime image contains production dependencies and the generated
Prisma Client, but not the Prisma CLI. URL-encode reserved characters in
`POSTGRES_PASSWORD` when setting `DATABASE_URL`.