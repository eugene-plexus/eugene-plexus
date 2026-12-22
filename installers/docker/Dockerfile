# Eugene Plexus — self-hosted control-plane container image (monorepo multi-stage build).
#
# Build from the repository root:
#   docker build -f installers/docker/Dockerfile -t ghcr.io/eugene-plexus/control-plane:edge .
#   docker compose -f installers/docker/compose.yaml up -d --build

# --- Stage 1: Build Next.js static web console --------------------------------
FROM node:22-bookworm-slim AS ui-builder

WORKDIR /src
COPY contracts/ contracts/
COPY packages/ui/package.json packages/ui/package-lock.json packages/ui/
RUN npm --prefix packages/ui ci
COPY packages/ui/ packages/ui/
RUN npm --prefix packages/ui run build:python

# --- Stage 2: Build workspace Python wheels -----------------------------------
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim AS wheel-builder

ARG COMMIT_SHA=""
ARG COMMIT_DATE=""

WORKDIR /src
COPY pyproject.toml uv.lock README.md LICENSE ./
COPY src/ src/
COPY packages/common/ packages/common/
COPY packages/agent/ packages/agent/
COPY packages/control/ packages/control/
COPY packages/gateway/ packages/gateway/
COPY packages/inference-driver/ packages/inference-driver/
COPY packages/library/ packages/library/
COPY packages/site-host/ packages/site-host/
COPY packages/store/ packages/store/
COPY packages/tool-driver/ packages/tool-driver/
COPY packages/ui/pyproject.toml packages/ui/README.md packages/ui/LICENSE packages/ui/
COPY packages/ui/python/ packages/ui/python/
COPY --from=ui-builder /src/packages/ui/python/eugene_plexus_ui/static/ packages/ui/python/eugene_plexus_ui/static/

RUN if [ -n "$COMMIT_SHA" ]; then \
      printf 'COMMIT = "%s"\nCOMMITTED_AT = "%s"\n' "$COMMIT_SHA" "$COMMIT_DATE" \
        > packages/common/src/eugene_plexus_common/_build.py; \
    fi \
 && mkdir -p /wheels \
 && for pkg in . packages/common packages/agent packages/control packages/gateway \
               packages/inference-driver packages/library packages/site-host \
               packages/store packages/tool-driver packages/ui; do \
      uv build --wheel --out-dir /wheels "$pkg"; \
    done

# --- Stage 3: Slim runtime container ------------------------------------------
FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0

LABEL org.opencontainers.image.source="https://github.com/eugene-plexus/eugene-plexus"

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl libgomp1 \
 && rm -rf /var/lib/apt/lists/*

# Unmodified upstream Caddy, pinned by version AND release-archive SHA-512.
# Runs only when EUGENE_PLEXUS_AGENT_ENTRYPOINT_CONFIG or /data/entrypoint.json is configured.
COPY installers/docker/caddy-checksums.sha512 /tmp/caddy-checksums.sha512
RUN arch="$(dpkg --print-architecture)" \
 && case "$arch" in amd64|arm64) ;; *) echo "Unsupported proxy architecture: $arch"; exit 1 ;; esac \
 && cd /tmp \
 && curl -fsSL --retry 3 "https://github.com/caddyserver/caddy/releases/download/v2.11.7/caddy_2.11.7_linux_${arch}.tar.gz" -o "caddy_2.11.7_linux_${arch}.tar.gz" \
 && sha512sum --check --ignore-missing caddy-checksums.sha512 \
 && tar -xzf "caddy_2.11.7_linux_${arch}.tar.gz" -C /usr/local/bin caddy \
 && mkdir -p /usr/local/share/licenses/caddy \
 && tar -xzf "caddy_2.11.7_linux_${arch}.tar.gz" -C /usr/local/share/licenses/caddy LICENSE \
 && rm "caddy_2.11.7_linux_${arch}.tar.gz" caddy-checksums.sha512

RUN useradd --create-home --uid 10001 --shell /usr/sbin/nologin plexus \
 && mkdir -p /opt/eugene-plexus /data \
 && chown plexus:plexus /opt/eugene-plexus /data

USER plexus

COPY --chown=plexus:plexus --from=wheel-builder /wheels /tmp/wheels
COPY --chown=plexus:plexus installers/install.sh /tmp/install.sh
RUN sh /tmp/install.sh --prefix /opt/eugene-plexus --wheelhouse /tmp/wheels --no-service --no-start \
 && rm -rf /tmp/install.sh /tmp/wheels

ARG EP_IMAGE=ghcr.io/eugene-plexus/control-plane:edge
ENV EUGENE_PLEXUS_CONTAINER_IMAGE=$EP_IMAGE

ARG EP_UPDATE_CHANNEL=edge
ENV EUGENE_PLEXUS_AGENT_DEFAULT_UPDATE_CHANNEL=$EP_UPDATE_CHANNEL

ENV EUGENE_PLEXUS_AGENT_CONFIG_FILE=/data/agent.yaml \
    EUGENE_PLEXUS_AGENT_ENGINE_ROOT=/data/engines \
    CUDA_CACHE_PATH=/data/cuda-cache \
    CUDA_CACHE_MAXSIZE=4294967296 \
    NVIDIA_DRIVER_CAPABILITIES=compute,utility \
    EUGENE_PLEXUS_AGENT_BIND_HOST=0.0.0.0 \
    EUGENE_PLEXUS_CONTROL_BIND_HOST=0.0.0.0 \
    EUGENE_PLEXUS_GATEWAY_BIND_HOST=0.0.0.0 \
    EUGENE_PLEXUS_LIBRARY_BIND_HOST=0.0.0.0 \
    EUGENE_PLEXUS_STORE_BIND_HOST=0.0.0.0 \
    EUGENE_PLEXUS_DRIVER_BIND_HOST=0.0.0.0 \
    EUGENE_PLEXUS_TOOL_DRIVER_BIND_HOST=0.0.0.0 \
    EUGENE_PLEXUS_LIBRARY_DEFAULT_MODEL_ROOTS=/models \
    PATH=/opt/eugene-plexus/venv/bin:/usr/local/bin:/usr/bin:/bin

WORKDIR /data
VOLUME ["/data"]

EXPOSE 8079 8080 8083 8443

HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
    CMD curl -fsS -o /dev/null http://127.0.0.1:8079/healthz \
     && { test ! -f "${EUGENE_PLEXUS_AGENT_ENTRYPOINT_CONFIG:-/data/entrypoint.json}" || curl -fsS --unix-socket /data/entrypoint/admin.sock -o /dev/null http://localhost/config/; } || exit 1

CMD ["eugene-plexus-agent", "--unattended"]
