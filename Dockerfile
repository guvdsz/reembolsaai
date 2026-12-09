FROM node:26.13.0-slim AS build-dependencies

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

FROM build-dependencies AS build

COPY prisma/schema.prisma ./prisma/schema.prisma
COPY prisma7.config.ts nest-cli.json tsconfig.json tsconfig.build.json ./
COPY src ./src

RUN npx prisma generate \
  && npm run build \
  && find dist -type f \( -name '*.map' -o -name '*.d.ts' \) -delete

FROM node:26.13.0-slim AS production-dependencies

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --omit=optional

FROM node:26.13.0-slim AS runner

ENV NODE_ENV=production \
  PORT=3000

WORKDIR /app

COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./package.json

USER node

EXPOSE 3000

CMD ["node", "dist/main.js"]
