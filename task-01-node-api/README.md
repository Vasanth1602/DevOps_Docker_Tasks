# 🔥 Production Node.js API — Containerized with Docker

> **End-to-end containerization of a Node.js REST API**: local build → Docker Hub registry → AWS EC2 Ubuntu deployment. Production-grade Dockerfile with multi-stage build, non-root execution, structured logging, and graceful shutdown.

---

## 📌 Real-World Scenario

The backend team delivered a Node.js API that runs locally but fails in staging due to environment inconsistencies — different Node versions, missing dependencies, and OS-level differences. As the DevOps engineer, the objective was to containerize the application so it runs identically across every environment: developer laptops, CI pipelines, staging, and production.

**Deployment path completed:**
```
Local Docker Desktop (Windows)
        │
        │  docker push
        ▼
   Docker Hub Registry
        │
        │  docker pull (on EC2)
        ▼
  AWS EC2 Ubuntu (t3.micro)
        │
        │  docker run -p 80:3000
        ▼
  Public IP accessible via browser/curl
```

---

## 🏗 Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│  Developer Machine (Windows + Docker Desktop)               │
│                                                             │
│  docker build -t node-api:1.0.0 .                          │
│  docker push username/node-api:1.0.0                        │
└───────────────────────┬─────────────────────────────────────┘
                        │
                        ▼
           ┌────────────────────────┐
           │   Docker Hub Registry  │
           │  username/node-api     │
           └────────────┬───────────┘
                        │  docker pull
                        ▼
┌─────────────────────────────────────────────────────────────┐
│  AWS EC2 Ubuntu (t3.micro)                                  │
│                                                             │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  Docker Container                                   │   │
│  │  Image: node-api:1.0.0 (node:20-alpine, ~85MB)     │   │
│  │  User: appuser (non-root)                           │   │
│  │  PID 1: node src/server.js (exec form)              │   │
│  │  Port: 3000 → mapped to host :80                    │   │
│  │                                                     │   │
│  │  /health/live   ← Docker HEALTHCHECK               │   │
│  │  /health/ready  ← Load Balancer probe              │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  Security Group: port 80 open, 22 (SSH) restricted         │
└─────────────────────────────────────────────────────────────┘
```

---

## ⚙ Technologies Used

| Technology | Version | Purpose |
|---|---|---|
| Node.js | 20 LTS | Runtime |
| Express | 4.18.x | HTTP framework |
| Docker | 24+ | Containerization |
| Alpine Linux | 3.x | Minimal base image |
| Docker Hub | — | Container registry |
| AWS EC2 | Ubuntu 22.04 | Cloud deployment target |

---

## 🚀 Implementation Breakdown

### Folder Structure

```
test-01-node-api/
├── src/
│   ├── server.js                  # Entry point — port binding + graceful shutdown
│   ├── app.js                     # Express factory — testable, no port binding
│   ├── config/index.js            # Centralized env var config + fail-fast validation
│   ├── routes/health.route.js     # GET /health, /health/live, /health/ready
│   ├── controllers/
│   │   └── health.controller.js   # Liveness + readiness probe logic (separated)
│   ├── middlewares/
│   │   ├── logger.middleware.js   # Structured JSON request logging + requestId
│   │   └── error.middleware.js    # Centralized error handler — consistent response shape
│   └── utils/logger.js            # JSON logger → stdout (CloudWatch/Datadog ready)
├── .env                           # Local only — in .dockerignore + .gitignore
├── .env.example                   # Committed — documents all required env vars
├── .dockerignore                  # Excludes node_modules, secrets, tests, git
├── Dockerfile                     # Multi-stage production build
└── package.json                   # engines field pinned to Node >=20
```

### Multi-Stage Dockerfile Design

```dockerfile
# Stage 1 — Builder: installs all deps (including devDeps), prunes to prod
FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci                          # deterministic, lock-file exact
COPY src/ ./src/
RUN npm prune --production          # strip devDependencies before copy

# Stage 2 — Production: lean runtime, no build tools
FROM node:20-alpine AS production
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/src ./src
COPY --from=builder /app/package.json ./
USER appuser
ENV NODE_ENV=production
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://localhost:3000/health || exit 1
CMD ["node", "src/server.js"]
```

**Key decisions:**

| Decision | Rationale |
|---|---|
| `npm ci` not `npm install` | Deterministic — uses `package-lock.json` exactly, fails on drift |
| `npm prune --production` in builder | Strips devDeps before copying to final stage |
| Multi-stage build | Final image has no compilers, no devDeps, no build tools |
| `node:20-alpine` | ~85MB vs ~950MB for `node:20` — 11x smaller |
| Exec form CMD | Node is PID 1 → receives SIGTERM → graceful shutdown works |
| Non-root user | Limits blast radius if container is compromised |
| `HEALTHCHECK` | Orchestrators stop routing traffic to unhealthy instances |

### Graceful Shutdown

```javascript
// server.js — SIGTERM handler
function shutdown(signal) {
  server.close(() => {
    logger.info('HTTP server closed — all connections drained');
    process.exit(0);
  });
  // Force exit after 10s — prevents keep-alive connections hanging shutdown
  setTimeout(() => process.exit(1), 10_000);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
```

Without this: `docker stop` sends SIGTERM → Node ignores it → Docker sends SIGKILL after 10s → in-flight requests dropped.

### Structured JSON Logging

Every request produces a machine-parseable log line:
```json
{
  "timestamp": "2026-02-18T07:46:10.952Z",
  "level": "info",
  "message": "HTTP request",
  "service": "node-api",
  "requestId": "hwaz4ka80",
  "method": "GET",
  "url": "/health",
  "statusCode": 200,
  "durationMs": 3
}
```

`requestId` traces a single request across all log lines — essential for debugging in distributed systems.

---

## 🔐 Security Considerations

| Control | Implementation |
|---|---|
| Non-root execution | `USER appuser` — dedicated system user, no shell |
| Secret isolation | `.env` in `.dockerignore` + `.gitignore` — never baked into image |
| No secrets in ENV layer | Runtime injection via `docker run -e` or orchestrator |
| Minimal base image | Alpine — fewer packages = smaller attack surface |
| devDeps excluded | `npm prune --production` — no test/build tools in prod image |
| Stack traces hidden | Error middleware returns generic 500 message in production |

**What's NOT in the image:**
- No `.env` file
- No `node_modules` from host (platform-specific binaries excluded)
- No test files, coverage reports, CI configs, or git history
- No `nodemon`, `jest`, `dotenv`, or other devDependencies

---

## 📊 Performance & Optimization Highlights

### Image Size

| Approach | Size |
|---|---|
| `node:20` single-stage | ~950MB |
| `node:20-slim` single-stage | ~240MB |
| `node:20-alpine` multi-stage | **~85MB** |

### Layer Cache Strategy

```dockerfile
# CORRECT — npm ci cached separately from source
COPY package.json package-lock.json ./   # Layer 1 — changes rarely
RUN npm ci                               # Layer 2 — cached if Layer 1 unchanged
COPY src/ ./src/                         # Layer 3 — changes frequently
```

Source code changes do not invalidate the `npm ci` cache layer — saves 30–120 seconds per CI build.

### Build Performance

```bash
# Enable BuildKit for parallel layer processing
DOCKER_BUILDKIT=1 docker build -t node-api:1.0.0 .
```

---

## 🧪 Failure Simulation & Debugging

### Scenario 1 — Container exits immediately (code 1)

```bash
docker ps -a                        # see exited container
docker logs <container_id>          # read crash output
docker run --rm node-api:1.0.0 sh  # override CMD, inspect filesystem
```

**Common cause:** Missing `package-lock.json` → `npm ci` fails during build.

### Scenario 2 — Container running but port unreachable

```bash
docker exec node-api ss -tlnp       # check what port app binds to
# App must bind 0.0.0.0:3000, not 127.0.0.1:3000
```

**Common cause:** App listens on loopback only — unreachable from outside container.

### Scenario 3 — Works locally, crashes on EC2 (platform mismatch)

```bash
docker inspect node-api:1.0.0 | grep Architecture
# Build for target platform explicitly:
docker buildx build --platform linux/amd64 -t node-api:1.0.0 .
```

**Common cause:** Built on Apple M1 (arm64), EC2 runs x86_64 (amd64).

---

## 📈 Production-Grade Enhancements

| Enhancement | Tool | Status |
|---|---|---|
| CI/CD pipeline | GitHub Actions | Next step |
| Private registry | AWS ECR | Upgrade from Docker Hub |
| Secrets management | AWS Secrets Manager | Replace env vars |
| Image vulnerability scanning | Trivy / Docker Scout | Add to CI pipeline |
| Image signing | Cosign | Supply chain security |
| Multi-arch builds | `docker buildx` | linux/amd64 + linux/arm64 |
| Orchestration | AWS ECS Fargate / K8s | Replace bare EC2 |
| Reverse proxy + TLS | Nginx + Certbot | HTTPS on EC2 |
| Log aggregation | CloudWatch Logs | Replace docker logs |

---

## 🛠 Commands to Reproduce

### Local Build & Test

```bash
# Clone and install
git clone <repo-url> && cd node-api
npm install

# Build image
docker build -t node-api:1.0.0 .

# Run container
docker run -d -p 3000:3000 --name node-api node-api:1.0.0

# Test endpoints
curl http://localhost:3000/health
curl http://localhost:3000/health/live
curl http://localhost:3000/health/ready

# Inspect
docker logs node-api
docker inspect --format='{{.State.Health.Status}}' node-api
```

### Push to Docker Hub

```bash
docker login
docker tag node-api:1.0.0 <dockerhub-username>/node-api:1.0.0
docker push <dockerhub-username>/node-api:1.0.0
```

### Deploy on AWS EC2 Ubuntu

```bash
# On EC2 instance (Ubuntu 22.04)
# Install Docker
sudo apt-get update
sudo apt-get install -y docker.io
sudo systemctl enable --now docker
sudo usermod -aG docker ubuntu

# Pull and run
docker pull <dockerhub-username>/node-api:1.0.0
docker run -d \
  --name node-api \
  --restart unless-stopped \
  -p 80:3000 \
  -e NODE_ENV=production \
  <dockerhub-username>/node-api:1.0.0

# Verify from anywhere
curl http://<EC2-PUBLIC-IP>/health
```

---

## 🎯 Skills Demonstrated

- Multi-stage Docker builds with Alpine base images
- Docker layer caching optimization (`package.json` before source)
- `npm ci` for deterministic, reproducible dependency installation
- Non-root container execution (principle of least privilege)
- Exec-form `CMD` for PID 1 SIGTERM handling and graceful shutdown
- Structured JSON logging to stdout for log aggregator compatibility
- Separate liveness and readiness health probes (K8s/ECS pattern)
- Centralized error handling with consistent API response shape
- `.dockerignore` to prevent secret leakage and reduce build context
- End-to-end deployment: local → registry → cloud (EC2 Ubuntu)
- `app.js` / `server.js` separation for testability

---

## 💼 Resume-Ready Bullet Points

> **Containerized a production Node.js REST API** using multi-stage Docker builds with Alpine base images, reducing final image size from 950MB to ~85MB; implemented non-root execution, exec-form CMD for SIGTERM-based graceful shutdown, and Docker HEALTHCHECK for orchestrator integration.

> **Delivered end-to-end container deployment pipeline** — built and tested image locally on Docker Desktop, pushed to Docker Hub registry, and deployed to AWS EC2 Ubuntu via `docker pull`, with public endpoint verification and structured JSON logging compatible with CloudWatch and Datadog.

---

## 🧠 Key DevOps Learnings

| Concept | Production Insight |
|---|---|
| `npm ci` vs `npm install` | `npm ci` is deterministic — mandatory in CI/CD |
| Layer cache order | `COPY package*.json` before `COPY src/` saves minutes per build |
| Exec vs shell form CMD | Shell form breaks SIGTERM — graceful shutdown silently fails |
| `.dockerignore` first | One leaked `.env` in a public image = security incident |
| Liveness vs readiness | Different probes serve different orchestrator purposes |
| stdout logging | Files inside containers are lost on restart — always log to stdout |
| Non-root user | Root in container = root on host if container escapes |
| `dotenv` as devDep | Production env vars come from the orchestrator, not files |
