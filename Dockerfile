FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/cli/package.json apps/cli/
COPY packages/design-system/package.json packages/design-system/
RUN pnpm install --frozen-lockfile
COPY apps apps
COPY packages packages
# The addresses the web app forwards to are fixed at build time.
ENV API_URL=http://api:4100 NEXT_TELEMETRY_DISABLED=1
RUN pnpm build:ds && pnpm --filter @hostaria/api build && pnpm --filter @hostaria/web build \
  && pnpm --filter @hostaria/api deploy --legacy --prod /out/api

# What runs holds no sources, no build tools and no development dependencies.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS api
ENV NODE_ENV=production
WORKDIR /repo/apps/api
COPY --from=build /out/api/node_modules node_modules
COPY --from=build /repo/apps/api/package.json ./
COPY --from=build /repo/apps/api/dist dist
COPY --from=build /repo/apps/api/src/modules/activity/migrations src/modules/activity/migrations
COPY --from=build /repo/apps/api/src/modules/platform/migrations src/modules/platform/migrations
COPY --from=build /repo/apps/api/src/modules/hotels/migrations src/modules/hotels/migrations
COPY --from=build /repo/apps/api/src/modules/checkin/migrations src/modules/checkin/migrations
COPY --from=build /repo/apps/api/src/modules/assistant/migrations src/modules/assistant/migrations
COPY --from=build /repo/apps/api/src/modules/imports/migrations src/modules/imports/migrations
# Where mail is kept while there is no mail service.
RUN mkdir /repo/.mail && chown node /repo/.mail
USER node
CMD ["sh", "-c", "node dist/kernel/db/migrate.js && exec node dist/main.js"]

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3100 HOSTNAME=0.0.0.0
WORKDIR /repo
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static apps/web/.next/static
USER node
CMD ["node", "apps/web/server.js"]
