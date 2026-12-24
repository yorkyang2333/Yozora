ARG REGISTRY=mirror.gcr.io/library
FROM --platform=$BUILDPLATFORM ${REGISTRY}/node:22-bookworm-slim AS frontend
WORKDIR /src
RUN npm install --global pnpm@10.28.2
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN pnpm fetch --frozen-lockfile
COPY . .
RUN pnpm install --offline --frozen-lockfile && node scripts/art.mjs --check && pnpm build:web

FROM --platform=$BUILDPLATFORM ${REGISTRY}/golang:1.25-bookworm AS backend
WORKDIR /src
COPY server/go.* ./
RUN go mod download
COPY server/ ./
COPY --from=frontend /src/server/internal/httpapi/dist ./internal/httpapi/dist
ARG TARGETARCH
ARG TARGETOS
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /app/yozora ./cmd/yozora && install -d -o 10001 -g 10001 -m 0700 /data

FROM scratch
COPY --from=frontend /src/LICENSE /src/ASSET-LICENSES.md /app/
COPY --from=backend /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=backend /usr/share/zoneinfo /usr/share/zoneinfo
COPY --from=backend --chown=10001:10001 /data /data
COPY --from=backend /app/yozora /app/yozora
ENV TZ=Asia/Shanghai TMPDIR=/data
USER 10001:10001
WORKDIR /app
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 CMD ["/app/yozora","healthcheck"]
ENTRYPOINT ["/app/yozora"]
