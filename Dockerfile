# syntax=docker/dockerfile:1
# Single image for both Node processes: the API (`node apps/api/dist/index.js`)
# and the web SSR server (`pnpm --dir apps/web start`). docker-compose.yml selects
# the command per service.

FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@9.15.9
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/api ./apps/api
COPY apps/agent ./apps/agent
COPY apps/web ./apps/web
RUN pnpm install --frozen-lockfile
RUN pnpm build

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN npm install -g pnpm@9.15.9
COPY --from=build /app ./
EXPOSE 3201 3200
CMD ["node", "apps/api/dist/index.js"]
