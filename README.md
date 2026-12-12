# ReembolsaAI

## Português (Brasil)

O ReembolsaAI é uma API de reembolso de despesas. Funcionários enviam
comprovantes, a IA extrai os dados e recomenda um resultado, e os gestores
analisam os reembolsos e registram as decisões finais. A API armazena os dados
de reembolso no PostgreSQL e os arquivos dos comprovantes no Supabase Storage.

### Funcionalidades

- Contas de funcionários e gestores com acesso restrito à empresa.
- Envio de comprovantes com detecção de duplicados e nova tentativa de
  processamento em caso de falha.
- Extração estruturada de dados dos comprovantes e recomendações por IA.
- Orçamento mensal compartilhado de IA de US$ 1,00 por empresa, por padrão.
- Verificações no servidor dos dados dos comprovantes, duplicidades e
  orçamentos da empresa.
- Aprovação ou rejeição pelo gestor, com comentário opcional.
- Registro de uso e duração das chamadas de IA.

### Tecnologias

- Node.js 26.13.0 e TypeScript
- NestJS 12
- PostgreSQL 19 e Prisma ORM 7
- Claude (Anthropic) via Vercel AI SDK
- Supabase Storage

### Requisitos

- Node.js 26.13.0 e npm
- Docker Compose ou um banco PostgreSQL para desenvolvimento local
- Uma chave de API da Anthropic
- Um projeto Supabase com um bucket de Storage

### Executar com Docker Compose

Copie o arquivo de exemplo do ambiente e preencha os valores necessários:

```sh
cp .env.example .env
```

Defina valores fortes e seguros para URL em `POSTGRES_PASSWORD`,
`JWT_ACCESS_SECRET` e `JWT_REFRESH_SECRET`. Configure `AI_GATEWAY_API_KEY`,
`AI_MODEL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_BUCKET` e os preços
de tokens de entrada e saída do modelo escolhido. Defina `LLM_TIMEOUT_MS` como
um número positivo, por exemplo, `30000`.

Inicie os serviços:

```sh
docker compose up --build -d
```

O Compose inicia o PostgreSQL, aplica as migrações, carrega os dados de
desenvolvimento e, em seguida, inicia a API. A API escuta na porta `3000`; use
`API_PORT` para escolher outra porta no host. Acompanhe os logs com
`docker compose logs -f api` e pare os serviços com `docker compose down`. O
volume `postgres_data` preserva os dados do banco quando os serviços são
parados.

A configuração do Compose monta a `DATABASE_URL` da API usando o nome interno
do banco, `postgres`. Não use esse nome ao executar a API diretamente na máquina
host.

> **Somente contas de desenvolvimento:** o Compose cria contas com uma senha
> compartilhada e previsível. Não exponha essas contas nem os dados de exemplo
> em um ambiente de produção.

### Executar localmente

Inicie um banco PostgreSQL e copie o arquivo de exemplo do ambiente:

```sh
cp .env.example .env
```

Se a API for executada diretamente no host, edite `.env` para que
`DATABASE_URL` use `localhost` em vez do nome Docker `postgres`. Por exemplo:

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/reembolsaai?schema=public
```

Codifique em URL os caracteres especiais do usuário ou da senha na string de
conexão. Configure as demais variáveis necessárias conforme descrito acima.
Depois, instale as dependências, gere o Prisma Client, aplique as migrações,
carregue as contas de desenvolvimento e inicie a API:

```sh
npm ci
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
npm run start:dev
```

A API fica disponível em `http://localhost:3000`, a menos que `PORT` esteja
definida. Ao executar localmente, `DATABASE_URL` deve apontar para um banco
acessível pelo host.

### Variáveis de ambiente

| Variável                                    | Necessária para       | Descrição                                                                                           |
| ------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                              | API e Prisma CLI      | String de conexão com o PostgreSQL.                                                                 |
| `JWT_ACCESS_SECRET`                         | Autenticação          | Segredo usado para assinar tokens de acesso.                                                        |
| `JWT_REFRESH_SECRET`                        | Autenticação          | Segredo usado para assinar tokens de atualização.                                                   |
| `AI_GATEWAY_API_KEY`                        | Processamento por IA  | Chave de API da Anthropic. O nome atual da variável foi mantido.                                    |
| `AI_MODEL`                                  | Processamento por IA  | ID do modelo Anthropic, por exemplo, `claude-sonnet-4-5`.                                          |
| `SUPABASE_URL`                              | Armazenamento         | URL do projeto Supabase.                                                                           |
| `SUPABASE_SECRET_KEY`                       | Armazenamento         | Chave secreta de servidor do Supabase. Mantenha-a privada.                                         |
| `SUPABASE_BUCKET`                           | Armazenamento         | Bucket existente do Supabase Storage para os comprovantes.                                         |
| `LLM_TIMEOUT_MS`                            | API                   | Tempo limite positivo, em milissegundos, para chamadas ao modelo.                                  |
| `PORT`                                      | API local             | Porta da API; o padrão é `3000`.                                                                    |
| `NODE_ENV`                                  | API                   | Ambiente NestJS; o padrão é `development`.                                                         |
| `POSTGRES_DB`                               | Docker Compose        | Nome do banco; o arquivo de exemplo usa `reembolsaai`.                                             |
| `POSTGRES_USER`                             | Docker Compose        | Usuário do banco; o arquivo de exemplo usa `reembolsaai`.                                         |
| `POSTGRES_PASSWORD`                         | Docker Compose        | Senha do banco. Use um valor seguro para URL.                                                      |
| `API_PORT`                                  | Docker Compose        | Porta publicada da API; o arquivo de exemplo usa `3000`.                                          |
| `TEST_DATABASE_URL`                         | Testes de integração  | Banco PostgreSQL separado, com migrações aplicadas antes dos testes de integração.                 |
| `EVAL_INPUT_PRICE_USD_PER_MILLION_TOKENS`   | API e avaliações      | Preço atual dos tokens de entrada; necessário para calcular os gastos de IA da empresa.            |
| `EVAL_OUTPUT_PRICE_USD_PER_MILLION_TOKENS`  | API e avaliações      | Preço atual dos tokens de saída; necessário para calcular os gastos de IA da empresa.              |
| `EVAL_MAX_COST_USD`                         | Avaliações de IA      | Gasto máximo das avaliações; o padrão é `5`.                                                       |
| `EVAL_PARALLEL_CALLS`                       | Avaliações de IA      | Chamadas simultâneas nas avaliações; o padrão é `3` (máximo `4`).                                  |

Mantenha `.env` fora do controle de versão. As variáveis usadas pela API e pelo
Compose estão listadas em `.env.example`; as variáveis específicas das
avaliações estão descritas em [evals/README.md](./evals/README.md).

Atualmente, o processamento por IA oferece suporte ao Claude por meio do
provider `@ai-sdk/anthropic`. Use uma chave de API da Anthropic em
`AI_GATEWAY_API_KEY` e um ID de modelo Anthropic em `AI_MODEL`.

### Contas de exemplo

O comando `npx prisma db seed` cria duas empresas de desenvolvimento, um gestor
e um funcionário para cada empresa, uma empresa de sistema com uma conta de
administrador e as categorias de reembolso. Todas as contas de exemplo usam a
senha `Seed123!`.

| Empresa            | Nome               | E-mail                     | Perfil           |
| ------------------ | ------------------ | -------------------------- | ---------------- |
| Acme               | Alice Manager      | `manager@acme.test`        | `GERENTE`        |
| Acme               | Charlie Employee   | `employee@acme.test`       | `FUNCIONARIO`    |
| Globex             | Bob Manager        | `manager@globex.test`      | `GERENTE`        |
| Globex             | Diana Employee     | `employee@globex.test`     | `FUNCIONARIO`    |
| ReembolsaAI System | SYSTEM             | `system@reembolsaai.test`  | `ADMINISTRADOR`  |

Os IDs das empresas e dos usuários de exemplo são gerados pelo banco de dados e
podem variar entre ambientes.

### API

Os endpoints protegidos exigem um token de acesso no cabeçalho
`Authorization: Bearer <token>`. Os tokens de acesso duram 15 minutos; os
tokens de atualização duram 7 dias.

| Método   | Caminho                                       | Acesso          | Descrição                                                                                                                                                      |
| -------- | --------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST`   | `/auth/register`                              | Gestor          | Cadastra um funcionário em uma empresa ativa.                                                                                                                  |
| `POST`   | `/auth/login`                                 | Público         | Troca e-mail e senha por tokens de acesso e atualização.                                                                                                      |
| `POST`   | `/auth/refresh`                               | Público         | Troca um token de atualização por um novo par de tokens.                                                                                                      |
| `POST`   | `/auth/logout`                                | Autenticado     | Revoga os tokens de atualização do usuário atual.                                                                                                             |
| `GET`    | `/auth/me`                                    | Autenticado     | Retorna o perfil do usuário atual.                                                                                                                            |
| `POST`   | `/companies`                                  | Administrador   | Cria uma empresa.                                                                                                                                              |
| `GET`    | `/companies`                                  | Administrador   | Lista empresas ativas.                                                                                                                                         |
| `GET`    | `/companies/:companyId`                       | Administrador   | Busca uma empresa ativa.                                                                                                                                       |
| `PATCH`  | `/companies/:companyId`                       | Administrador   | Atualiza uma empresa ativa.                                                                                                                                    |
| `DELETE` | `/companies/:companyId`                       | Administrador   | Desativa logicamente uma empresa e seus usuários.                                                                                                             |
| `GET`    | `/reimbursements`                             | Autenticado     | Lista reembolsos. Funcionários veem os próprios; gestores veem os da empresa. Aceita `page` e `pageSize` (padrões: `1` e `20`; tamanho máximo: `100`).        |
| `POST`   | `/reimbursements`                             | Funcionário     | Envia um comprovante como formulário multipart no campo `file`.                                                                                                |
| `POST`   | `/reimbursements/:reimbursementId/reprocess`  | Funcionário     | Tenta novamente o processamento de um reembolso elegível pertencente ao funcionário.                                                                           |
| `POST`   | `/reimbursements/:reimbursementId/decision`   | Gestor          | Registra uma decisão `APROVADO` ou `REJEITADO`, com comentário opcional.                                                                                       |

Os envios aceitam arquivos JPEG, PNG, WebP ou PDF de até 5 MB. O cadastro exige
um `companyId` existente e ativo; as empresas de exemplo podem ser usadas no
desenvolvimento local. Empresas desativadas logicamente não aparecem nas
consultas, e seus usuários não podem entrar, atualizar tokens nem usar tokens
de acesso existentes.

Cada empresa compartilha, por padrão, um orçamento mensal de IA de US$ 1,00. O
uso é calculado com base nos tokens informados pelo modelo, arredondado para
cima a centavos inteiros por chamada e agregado por mês-calendário UTC. As
chamadas são bloqueadas quando o uso registrado atinge o limite; os endpoints
de empresa não permitem editar o orçamento.

Exemplo de login com uma conta de funcionário de exemplo:

```sh
curl -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"employee@acme.test","password":"Seed123!"}'
```

A resposta do login inclui `accessToken`, `refreshToken` e seus respectivos
tempos de expiração em segundos. Os erros da aplicação usam o tipo de mídia
`application/problem+json`.

Envie um comprovante usando o token de acesso retornado pelo login:

```sh
curl -X POST http://localhost:3000/reimbursements \
  -H 'Authorization: Bearer ACCESS_TOKEN' \
  -F 'file=@receipt.pdf'
```

Gestores podem registrar uma decisão com:

```sh
curl -X POST http://localhost:3000/reimbursements/REIMBURSEMENT_ID/decision \
  -H 'Authorization: Bearer MANAGER_ACCESS_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{"decision":"APROVADO","comment":"Comprovante verificado"}'
```

### Banco de dados

O schema do Prisma está em `prisma/schema.prisma`; as migrações estão em
`prisma/migrations/`. Aplique as migrações versionadas com:

```sh
npx prisma migrate deploy
```

Gere novamente o client após alterar o schema:

```sh
npx prisma generate
```

Use `npx prisma db seed` para criar ou atualizar os dados de desenvolvimento.

### Avaliações de IA

Execute `npm run evals` manualmente para rodar avaliações pagas do modelo Claude.
Elas são separadas dos testes Vitest e da CI: o executor chama o AI SDK
diretamente, sem iniciar a aplicação NestJS nem gravar chamadas na tabela
`LlmCall`.

Para cada comprovante, são feitas três medições, repetidas três vezes: extração;
recomendação usando a extração de referência; e recomendação ponta a ponta usando
a extração produzida pelo modelo. O corpus atual contém 15 comprovantes e serve
como conjunto de regressão, não como evidência de desempenho em comprovantes
inéditos. Os relatórios em `eval-results/` incluem métricas de extração,
recomendações, aprovações falsas e custos.

O executor estima o custo antes de fazer chamadas e limita os gastos conforme
`EVAL_MAX_COST_USD`; chamadas já em andamento ainda podem terminar após o limite
ser atingido. Consulte [evals/README.md](./evals/README.md) para detalhes,
limitações e configuração.

#### Resultado da última avaliação em desenvolvimento (12/12/2026)

A execução usou `claude-haiku-5-5`, com raciocínio `high` apenas na extração, e
cobriu os 15 comprovantes do corpus com três repetições por caso: 135 chamadas
concluídas sem erros. A extração acertou os 360 campos comparados (100%), sem
valores inventados, incluindo as 45 chaves de acesso e a marcação de itens
potencialmente não reembolsáveis. A recomendação usando a extração de referência
e a recomendação ponta a ponta acertaram 42 de 45 casos cada (93,3%), sem falsa
aprovação. O custo medido foi US$ 0,41.

As divergências restantes são aprovações esperadas rebaixadas para revisão.

### Comandos de desenvolvimento

| Comando             | Finalidade                                                                         |
| ------------------- | ---------------------------------------------------------------------------------- |
| `npm run start:dev` | Inicia a API em modo de observação de alterações.                                  |
| `npm run build`     | Compila a aplicação.                                                               |
| `npm run lint`      | Analisa o código-fonte, os testes e as avaliações.                                 |
| `npm test`          | Executa os testes unitários.                                                       |
| `npm run test:e2e`  | Executa os testes de integração com o banco quando `TEST_DATABASE_URL` estiver definida. |
| `npm run evals`     | Executa avaliações pagas de comprovantes com IA; consulte [evals/README.md](./evals/README.md). |

### Estrutura do projeto

- `src/auth/` — cadastro, login e gerenciamento de tokens.
- `src/reimbursement/` — envio e processamento de comprovantes, orçamentos e decisões.
- `src/llm/` — extração de dados, recomendações e métricas de chamadas de IA.
- `src/storage/` — integração com Supabase Storage.
- `src/prisma/` — serviço Prisma e client gerado.
- `prisma/` — schema, migrações e script de seed.
- `test/` — testes de integração com o banco.
- `evals/` — executor independente de avaliações de IA e dados de teste.

## English

ReembolsaAI is an expense reimbursement API. Employees submit receipts, AI
extracts receipt details and recommends an outcome, and managers review
reimbursements and record final decisions. The API stores reimbursement data in
PostgreSQL and receipt files in Supabase Storage.

### Features

- Employee and manager accounts with company-scoped access.
- Receipt uploads with duplicate detection and retry for failed processing.
- Structured receipt extraction and AI recommendations.
- A shared monthly AI budget of US$1.00 per company by default.
- Server-side checks for receipt details, duplicate claims, and company budgets.
- Manager approval or rejection with an optional comment.
- Usage and timing records for AI calls.

### Technology

- Node.js 26.13.0 and TypeScript
- NestJS 12
- PostgreSQL 19 and Prisma ORM 7
- Claude (Anthropic) via the Vercel AI SDK
- Supabase Storage

### Requirements

- Node.js 26.13.0 and npm
- Docker Compose, or a PostgreSQL database for local development
- An Anthropic API key
- A Supabase project with a Storage bucket

### Run with Docker Compose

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

### Run locally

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

### Environment variables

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

### Seed accounts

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

### API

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

### Database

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

### AI evaluations

Run `npm run evals` manually to launch paid evaluations of the configured Claude
model. They are separate from Vitest and CI: the runner calls the AI SDK
directly without starting the NestJS application or writing `LlmCall` records.

For each receipt, it performs three measurements three times: extraction;
recommendation using the ground-truth extraction; and end-to-end recommendation
using the model's extraction. The current corpus contains 15 receipts and is a
regression set, not evidence of performance on unseen receipts. Reports in
`eval-results/` include extraction and recommendation metrics, false approvals,
and costs.

The runner estimates costs before making calls and caps spending with
`EVAL_MAX_COST_USD`; calls already in flight may finish after the cap is reached.
See [evals/README.md](./evals/README.md) for details, limitations, and setup.

#### Latest development evaluation (2026-12-12)

The run used `claude-haiku-5-5`, with `high` reasoning on extraction only, and
covered all 15 receipts in the corpus with three repetitions per case: all 135
calls completed without errors. Extraction matched all 360 compared fields
(100%) with no invented values, including all 45 access keys and the flag for
potentially non-reimbursable items. Recommendation using ground-truth
extractions and end-to-end recommendation were each correct in 42 of 45 cases
(93.3%), with no false approvals. Measured cost was US$0.41, versus US$0.88
estimated.

The remaining mismatches are expected approvals downgraded to review: a 10%
service charge on a restaurant receipt, which the policy does not classify as
reimbursable or not, and, intermittently, a workshop registration categorized
as `OUTROS`.

In earlier runs on the same day, with default reasoning, the model mistranscribed
the access key in 12 of 45 extractions. `high` reasoning on extraction removed
those errors, and the descriptions for document type and potentially
non-reimbursable items were adjusted afterwards. Because those adjustments were
made against the same 15 receipts, these numbers are a regression result and do
not establish performance on unseen receipts.

### Development commands

| Command             | Purpose                                                                    |
| ------------------- | -------------------------------------------------------------------------- |
| `npm run start:dev` | Start the API with watch mode.                                             |
| `npm run build`     | Compile the application.                                                   |
| `npm run lint`      | Lint source, tests, and evaluations.                                       |
| `npm test`          | Run unit tests.                                                            |
| `npm run test:e2e`  | Run database integration tests when `TEST_DATABASE_URL` is configured.     |
| `npm run evals`     | Run paid AI receipt evaluations; see [evals/README.md](./evals/README.md). |

### Project layout

- `src/auth/` — registration, login, and token management.
- `src/reimbursement/` — receipt uploads, processing, budgets, and decisions.
- `src/llm/` — receipt extraction, recommendations, and AI call metrics.
- `src/storage/` — Supabase Storage integration.
- `src/prisma/` — Prisma service and generated client.
- `prisma/` — schema, migrations, and seed script.
- `test/` — database integration tests.
- `evals/` — standalone AI evaluation runner and test data.
