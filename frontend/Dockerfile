# Stage 1: Base image
FROM node:20-alpine AS base
WORKDIR /app

# Stage 2: Install dependencies
FROM base AS deps
RUN if ! wget -q --spider -T 3 https://dl-cdn.alpinelinux.org/ 2>/dev/null; then \
      if http_proxy=http://http.docker.internal:3128 https_proxy=http://http.docker.internal:3128 wget -q --spider -T 4 https://dl-cdn.alpinelinux.org/ 2>/dev/null; then \
        export http_proxy=http://http.docker.internal:3128 https_proxy=http://http.docker.internal:3128 HTTP_PROXY=http://http.docker.internal:3128 HTTPS_PROXY=http://http.docker.internal:3128; \
      fi; \
    fi && \
    apk add --no-cache libc6-compat
COPY package.json package-lock.json* ./
RUN if ! wget -q --spider -T 3 https://registry.npmjs.org/ 2>/dev/null; then \
      if http_proxy=http://http.docker.internal:3128 https_proxy=http://http.docker.internal:3128 wget -q --spider -T 4 https://registry.npmjs.org/ 2>/dev/null; then \
        export http_proxy=http://http.docker.internal:3128 https_proxy=http://http.docker.internal:3128 HTTP_PROXY=http://http.docker.internal:3128 HTTPS_PROXY=http://http.docker.internal:3128; \
      fi; \
    fi && \
    npm ci

# Stage 3: Build the application
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Public URLs are compiled into the browser bundle, so they must be known at build time
ARG NEXT_PUBLIC_API_URL=http://localhost:8080
ARG NEXT_PUBLIC_WS_URL=http://localhost:8080/ws
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_WS_URL=$NEXT_PUBLIC_WS_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN if ! wget -q --spider -T 3 'https://fonts.googleapis.com/css2?family=Inter' 2>/dev/null; then \
      if http_proxy=http://http.docker.internal:3128 https_proxy=http://http.docker.internal:3128 wget -q --spider -T 4 'https://fonts.googleapis.com/css2?family=Inter' 2>/dev/null; then \
        export http_proxy=http://http.docker.internal:3128 https_proxy=http://http.docker.internal:3128 HTTP_PROXY=http://http.docker.internal:3128 HTTPS_PROXY=http://http.docker.internal:3128; \
      fi; \
    fi && \
    npm run build

# Stage 4: Production Runner
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Copy static files & standalone build output
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

CMD ["node", "server.js"]

