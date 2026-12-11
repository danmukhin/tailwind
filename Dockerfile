# Production image for Tailwind: one image runs both the app (API + built website) and the
# collector; docker-compose.prod.yml picks which with `command`. Runs TypeScript with tsx, the same
# way as in development (there's no separate compile step).
FROM node:22-bookworm-slim

WORKDIR /app

# Install dependencies first so code changes don't redo this slow step. Dev dependencies are
# included on purpose: tsx runs the code, Vite builds the site and drizzle-kit creates the tables.
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/collector/package.json apps/collector/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build -w @tw/web

ENV NODE_ENV=production
EXPOSE 3001

# Default: create or update the database tables, then start the API (which serves the site too).
CMD ["sh", "-c", "npm run db:push; exec ./node_modules/.bin/tsx apps/api/src/index.ts"]
