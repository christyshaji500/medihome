# syntax=docker/dockerfile:1
# One image recipe for every Node microservice.
#   docker build --build-arg SERVICE=auth-service -f services/Dockerfile services
#
# Stage 1 installs the whole npm workspace once. Because this stage does not depend on SERVICE,
# Docker builds it a single time and reuses the cached layer for all 13 services.
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY common/package.json common/
COPY gateway/package.json gateway/
COPY auth-service/package.json auth-service/
COPY hospital-service/package.json hospital-service/
COPY patient-service/package.json patient-service/
COPY clinical-service/package.json clinical-service/
COPY pharmacy-service/package.json pharmacy-service/
COPY billing-service/package.json billing-service/
COPY notification-service/package.json notification-service/
COPY caregiver-service/package.json caregiver-service/
COPY ipd-service/package.json ipd-service/
COPY document-service/package.json document-service/
COPY ai-service/package.json ai-service/
COPY audit-service/package.json audit-service/
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# Stage 2: the service itself
FROM node:20-alpine
ENV NODE_ENV=production
RUN apk add --no-cache tzdata
WORKDIR /app
COPY --from=deps /app ./
COPY common ./common
ARG SERVICE
ENV SERVICE=${SERVICE}
COPY ${SERVICE} ./${SERVICE}
WORKDIR /app/${SERVICE}
USER node
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=5 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-4000}/health" >/dev/null || exit 1
CMD ["node", "src/index.js"]
