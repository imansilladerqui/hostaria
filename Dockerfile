FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/cli/package.json apps/cli/
COPY vendor vendor
RUN pnpm install --frozen-lockfile
COPY apps apps
# The addresses the web app forwards to are fixed at build time.
ENV API_URL=http://api:4100 NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @hostaria/api build && pnpm --filter @hostaria/web build \
  && pnpm --filter @hostaria/api deploy --legacy --prod /out/api

# What runs holds no sources, no build tools and no development dependencies.
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS api
ENV NODE_ENV=production
WORKDIR /repo/apps/api
COPY --from=build /out/api/node_modules node_modules
COPY --from=build /repo/apps/api/package.json ./
COPY --from=build /repo/apps/api/dist dist
COPY --from=build /repo/apps/api/src/modules/activity/migrations src/modules/activity/migrations
COPY --from=build /repo/apps/api/src/modules/platform/migrations src/modules/platform/migrations
# Where mail is kept while there is no mail service.
RUN mkdir /repo/.mail && chown node /repo/.mail
USER node
CMD ["sh", "-c", "node dist/kernel/db/migrate.js && exec node dist/main.js"]

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3100 HOSTNAME=0.0.0.0
WORKDIR /repo
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static apps/web/.next/static
USER node
CMD ["node", "apps/web/server.js"]
