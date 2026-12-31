# Technical Gap Audit — DataGuard, PipelineLab & QueryLab

**Scope:** Static code review of the three repositories plus deployment/ops artifacts. No production code, data, or configuration was modified. Findings cite concrete files; anything not directly verified is marked *unverified*.

**Audited revisions:** local clones at `Scythe3D-{DataGuard,PipelineLab,QueryLab}` matching the deployed Nest builds (backend ~4.5k / 3.3k / 2.3k LOC Python; frontend ~3.4k / 2.2k / 2.0k LOC TypeScript).

---

## 1. Executive summary

This is an unusually strong portfolio for the target level. All three apps share a consistent, defensible architecture (React + Vite SPA, FastAPI, SQLite, cookie-session auth, per-user isolation) and — more importantly — each contains at least one piece of genuinely non-trivial engineering that most junior portfolios lack:

- **DataGuard** ships a custom ReDoS-safety analyzer for user-supplied regexes (`backend/app/services/regex_safety.py`) and five classical statistical anomaly detectors with honest "skip, don't guess" semantics (`anomaly_methods.py`).
- **PipelineLab** executes pipelines in an isolated subprocess worker with SHA-256 dataset fingerprinting, pre-execution join cardinality/memory estimation, artifact staging→commit, cancellation via process-group kill, and crash recovery on restart (`pipeline/worker.py`, `services/runs.py`, `pipeline/handlers.py`).
- **QueryLab** implements a real SQLite sandbox: an authorizer callback that denies `ATTACH`/`PRAGMA`/`LOAD_EXTENSION` and all write actions, a progress-handler timeout, single-statement enforcement, a write-confirmation flow, and read-only `mode=ro` connections (`services/executor.py`, `services/databases.py`).

The honest gaps are concentrated in **operability and scale ceilings**, not core engineering: no metrics/observability beyond request IDs, no storage quotas or retention policies, in-memory-only rate limiting on auth endpoints, no e2e tests in CI, and zero applied ML. None of these are embarrassing at this scale — but two of them (unbounded disk growth, unthrottled expensive endpoints) are real operational risks on a 16 GB container and are the highest-value fixes.

**Portfolio verdict:** the three apps complement each other cleanly (ingest+quality → transform/orchestrate → query/learn) and collectively demonstrate full-stack engineering, data engineering, SQL depth, security design, and testing. No fourth flagship project is needed; the missing skill areas (observability, ML, ops maturity) are better added *inside* these apps than as new projects.

---

## 2. Individual project assessments

### 2.1 DataGuard — data quality & validation platform

| Area | Assessment | Evidence |
|---|---|---|
| Backend structure | Clean layered design: `api/routes` → `services` → `models`/`schemas`. Pydantic v2 settings, SQLAlchemy 2.0 typed models. | `backend/app/` layout |
| AuthN/AuthZ | PBKDF2-SHA256 (200k iterations), `hmac.compare_digest`, SHA-256-hashed session tokens in DB, `HttpOnly`+`SameSite=lax` cookies, per-IP auth rate limit (10/5 min), owner-scoped dataset access returning 404 (no existence leak). | `services/auth.py`, `api/deps.py`, `api/routes/auth.py` |
| Input validation | Streaming upload with byte cap and temp-file cleanup; extension allowlist `.csv`/`.xlsx`; stored-filename path traversal guard (`dataset_path` resolves and checks `is_relative_to`). | `services/uploads.py`, `services/datasets.py:126-136` |
| Data quality engine | Column profiling with type inference (numeric/integer/date/datetime/boolean/text/mixed), top values, distributions; rule-based validation engine producing per-cell failures; 5 anomaly methods (IQR, z-score, modified z-score, rare-category, date-anomaly) each with parameter validation, applicability-by-type, minimum-sample gates, and explanatory skip notes. | `services/profiling.py`, `services/validation.py`, `services/anomaly_methods.py` |
| Security highlights | Custom regex safety layer rejects backreferences, oversized repeats, and nested-quantifier/alternation bodies — mitigates ReDoS without a regex engine timeout. CSV export escapes formula-injection prefixes. | `services/regex_safety.py`, `services/exports.py` |
| Database | Indexed FK columns (`dataset_id`, `owner_id`, `run_id`), transactional deletes cascade across validation/anomaly tables. No migrations — `init_db()`/`create_all` only. | `models/*.py`, `database/session.py` |
| Testing | 8 backend test files (~96 test functions incl. parametrization; CI reports 132 collected), frontend Vitest + Playwright specs. Covers auth, datasets, profiling, validation, anomalies, regex safety, report, health. | `backend/tests/`, `.github/workflows/ci.yml` |
| Weaknesses | Recomputes full pandas frame on every profile/validation/anomaly request (`load_frame` with `max_data_rows=None`) — no result caching; unbounded accumulation of validation runs/failures/anomaly results; no metrics; no security-headers middleware (PipelineLab has one, this app doesn't); auth rate limit is in-memory per-process. | `services/datasets.py:138-154` |

### 2.2 PipelineLab — visual pipeline platform

| Area | Assessment | Evidence |
|---|---|---|
| Pipeline engine | Typed node registry (dataset, select, rename, filter, sort, deduplicate, handle-missing, convert-type, derive, aggregate, join, export) with per-node Pydantic config schemas, port-aware graph validation (unique UUIDs, edge/port existence, required inputs, cycle detection via Kahn's algorithm). | `pipeline/handlers.py`, `pipeline/graph.py`, `pipeline/schemas.py` |
| Execution isolation | Each run is a **subprocess** (`python -m app.pipeline.worker job.json`) — a crashed or malicious pipeline cannot take down the API process. Single active run enforced; cancel kills the process group; `run_timeout_seconds` enforced by the parent; `recover_interrupted_runs()` marks orphaned runs on restart. | `services/runs.py:40-68, 202-221, 377-389` |
| Data integrity | Dataset bindings carry SHA-256 fingerprints verified both at run creation and inside the worker — tampered/missing files fail loudly. Artifacts written to `staging/` then atomically moved to `artifacts/` only on success; artifact byte budget enforced. | `services/runs.py:117-145`, `pipeline/worker.py:17-55, 125-132` |
| Resource safety | Join handler *estimates* output cardinality (key-count cross-products incl. null-key rows) and rejects runs that would exceed row/column/memory budgets **before** executing — rare and genuinely good engineering. Row/col/memory caps threaded through `ExecutionContext`. | `pipeline/handlers.py:340-433` |
| API/ops | Owner-scoped pipeline/run/dataset access; run history with node-level metrics, previews, warnings; `SecurityHeadersMiddleware` + `X-Response-Time-Ms` (the only app with both). | `core/middleware.py`, `api/routes/runs.py` |
| Testing | 6 backend test files (~23 test functions) covering engine, runs API, pipelines API, auth, datasets, health; frontend Vitest (`pipeline.test.ts`, `format.test.ts`) + Playwright specs. **Thinnest backend coverage of the three** relative to engine complexity. | `backend/tests/` |
| Weaknesses | **Global single-run slot** — `ExecutionManager.try_start` rejects any run while one is active (`runs.py:45-50`); fine for portfolio, but it's an architectural ceiling, not a queue. **No retention/cleanup** of `data/runs/*` directories or artifacts — disk grows monotonically. In-memory rate limit on auth only; no rate limit on run creation (each spawns a subprocess — cheapest DoS vector of the three apps). | `services/runs.py` |

### 2.3 QueryLab — SQL learning sandbox

| Area | Assessment | Evidence |
|---|---|---|
| Sandbox security | The strongest piece in the portfolio. SQLite **authorizer callback** whitelists/denies at the engine level: `ATTACH`, `DETACH`, `PRAGMA`, `LOAD_EXTENSION` denied; every write action (`INSERT`/`UPDATE`/`DDL`/`REINDEX`/vtable) gated behind an explicit user confirmation flow; `trusted_schema=OFF`, `foreign_keys=ON`. Statement text pre-filtered (comments stripped, multi-statement rejected, transaction control rejected). Progress handler enforces a 5 s wall-clock interrupt. Result sets capped by rows *and* bytes with truncation flag. | `services/executor.py:14-73, 182-271` |
| Data handling | User DBs validated by SQLite header magic + `PRAGMA quick_check` on import (500 MB cap); path traversal guarded (`_path_for_id`, `get_path` allowed-roots check); per-user DB files with WAL cleanup on delete; **online backup via `sqlite3.Connection.backup`** and `quick_check` integrity endpoint — features most junior projects never touch. | `services/databases.py:31-46, 73-111, 255-279` |
| Learning features | 10 progressive exercises (SELECT → window functions) graded by **canonical result-set comparison** (column names + ordered rows), not string matching — pedagogically correct; per-user deterministic exercise DBs; saved queries, query history (capped at 500), EXPLAIN QUERY PLAN with an honest plan-summary (reports evidence, doesn't invent advice); CSV export with formula-injection escaping. | `services/exercises.py:140-176`, `api/routes/databases.py` |
| Auth | Same PBKDF2/hashed-token pattern; guest/demo accounts (`is_guest`); `_claim_legacy` migrates pre-auth databases to first user — thoughtful touch. | `services/auth.py` |
| Testing | 2 backend test files (~10 test functions) + 5 frontend spec/test files. Backend coverage is the thinnest of the three **relative to the security surface** — the sandbox deserves more adversarial tests (e.g., authorizer bypass attempts, unicode/comment edge cases). | `backend/tests/` |
| Weaknesses | **No per-user storage quota** — a user can import unlimited 500 MB DBs; on a shared 16 GB disk this is the portfolio's largest unmitigated abuse vector. Query endpoint has no rate limit (5 s timeout each, but unbounded concurrency through FastAPI's threadpool). No security-headers middleware. `GET /api/results/export.csv` takes raw `sql` as a query param — works, but URLs with big SQL are ugly and leak into logs/history. | `api/routes/databases.py:173-202` |

---

## 3. Technical coverage matrix

| Capability | DataGuard | PipelineLab | QueryLab | Portfolio-level |
|---|---|---|---|---|
| Full-stack (React+TS ↔ FastAPI) | ✅ | ✅ | ✅ | ✅ demonstrated |
| Auth (PBKDF2, hashed tokens, cookies, rate limit) | ✅ | ✅ | ✅ (+guest mode) | ✅ |
| Per-user data isolation | ✅ owner-scoped 404 | ✅ owner-scoped | ✅ owner-scoped + path guards | ✅ verified in prod smoke (29/29) |
| File upload handling | ✅ streaming + caps | ✅ streaming + caps | ✅ streaming + header validation | ✅ |
| SQL / database engineering | ✅ ORM + indexed schema | ✅ engine + graph alg. | ✅✅ deep (authorizer, EXPLAIN, backup API) | ✅ strong |
| Data engineering / orchestration | — (validation focus) | ✅✅ subprocess workers, DAG, artifacts | — | ✅ demonstrated by PipelineLab |
| Data quality / analytics | ✅✅ profiling, rules, anomalies | partial (metrics per node) | partial (query results) | ✅ demonstrated |
| Applied AI/ML | ❌ classical stats only | ❌ | ❌ | ❌ **gap** |
| Security engineering | ✅✅ ReDoS guard, injection-safe export | ✅ subprocess isolation, headers | ✅✅ SQLite authorizer sandbox | ✅ strong |
| Testing | ✅ ~132 backend + FE | ⚠️ ~23 backend + FE | ⚠️ ~10 backend + FE | ✅ good, uneven depth |
| CI (pytest+vitest+lint+build) | ✅ | ✅ | ✅ | ✅ (no e2e in CI) |
| Observability | ⚠️ request-id + logs | ⚠️ + response-time + security headers | ⚠️ request logs on errors | ⚠️ **gap** |
| Production deployment | ✅ systemd+HTTPS verified | ✅ | ✅ | ✅ |
| Backup/restore | ✅ external script verified | ✅ | ✅ (+ in-app DB backup) | ✅ |
| Docs | ✅ README+architecture | ✅✅ extensive docs/ | ✅ README | ✅ |

---

## 4. Cross-project assessment

**Complementarity:** clean narrative arc — *ingest & assure quality* (DataGuard) → *transform & orchestrate* (PipelineLab) → *query & learn* (QueryLab). Shared conventions (auth service shape, settings pattern, error types, SPA fallback, cookie names) show deliberate platform thinking without forced abstraction — each app is independently deployable, which is itself a portfolio signal.

**Duplication:** auth/session code is copy-pasted across the three backends rather than shared — acceptable (independence was a requirement) but worth noting as deliberate, not accidental.

**Skill areas convincingly demonstrated:** full-stack engineering, API design, SQL depth, data pipeline design, security-minded sandboxing, testing discipline, production deployment, documentation.

**Skill areas not convincingly demonstrated:** applied ML, observability/ops maturity, concurrent/multi-tenant scale, CI/CD beyond test-on-push.

---

## 5. Genuine skill gaps (verified, not assumed)

1. **No applied ML anywhere.** All "intelligence" is classical statistics. `requirements.txt` confirms no sklearn/torch/etc. DataGuard's anomaly detection is the natural home for one lightweight, honest ML feature.
2. **No observability.** No metrics endpoint, no structured/request logging beyond `X-Request-ID`, no error tracking, no uptime signal beyond `/api/health`. PipelineLab alone adds `X-Response-Time-Ms`.
3. **No resource quotas or retention.** QueryLab user DBs (500 MB each, unlimited count), PipelineLab run directories/artifacts, DataGuard validation/anomaly rows — all grow forever on a 16 GB disk.
4. **Rate limiting is auth-only and in-memory.** Expensive endpoints (SQL execute, pipeline run spawn, dataset upload, profiling) are unthrottled; the in-memory dict resets on restart and doesn't coordinate across workers.
5. **Backend test depth is uneven.** DataGuard is strong (~132 tests); PipelineLab's engine and QueryLab's security-critical executor have thin adversarial coverage.
6. **E2E tests exist but never run in CI** — Playwright specs are local-only in all three repos.
7. **Security headers inconsistent** — PipelineLab sets `X-Content-Type-Options`/`X-Frame-Options`/etc.; DataGuard and QueryLab don't (partially mitigated if Caddy adds headers — *unverified*).
8. **No schema migrations** — `create_all` only; fine now, but the first schema change will need a migration story.

---

## 6. Ranked improvement roadmap

| # | Project | Improvement | Skills demonstrated | Difficulty | Priority | New infra/paid? | Breakage risk |
|---|---|---|---|---|---|---|---|
| 1 | All three | **Storage quotas + retention**: per-user byte quotas (QueryLab DBs, PipelineLab artifacts, DataGuard files) and run/result retention sweeps | Ops maturity, resource management | Medium | **Critical** | No | Low |
| 2 | QueryLab | **Rate limit expensive endpoints** (query execute, import, explain) — reuse the auth deque pattern, per-user not per-IP | API security, abuse resistance | Low | **High** | No | Low |
| 3 | All three | **Observability pass**: structured request logging (method/path/status/duration via existing request-id), `/api/health` extended with uptime/version/disk checks, optional `/metrics` (Prometheus text) or a simple stats endpoint | Production engineering, monitoring | Medium | **High** | No | Low |
| 4 | PipelineLab | **Run queue instead of single slot** (bounded queue, e.g. max 3 queued) + **run/artifact retention policy** | Concurrency, job scheduling | Medium | High | No | Medium |
| 5 | DataGuard | **One honest ML feature**: e.g., Isolation-Forest or LOF anomaly scoring on numeric columns via scikit-learn, clearly labeled as ML vs. the existing statistical methods; or a learned-type-inference improvement | Applied ML, statistical reasoning | Medium | High | No (sklearn is free; ~30 MB dep) | Low |
| 6 | QueryLab | **Adversarial sandbox test suite**: authorizer-bypass attempts, comment/whitespace obfuscation, giant-result DoS, unicode tricks | Security testing | Medium | High | No | None (tests only) |
| 7 | All three | **Security-headers middleware parity** (port PipelineLab's to DataGuard/QueryLab) + verify what Caddy already adds | Security consistency | Low | Medium | No | None |
| 8 | All three | **CI e2e**: add a Playwright job (services via docker-compose or built frontend + uvicorn) | CI/CD, test automation | Medium | Medium | No (GH Actions free) | None |
| 9 | DataGuard | **Profile/validation result caching** keyed on dataset sha256 + rule-set hash | Performance engineering | Medium | Medium | No | Low |
| 10 | QueryLab | Move `export.csv` SQL from query param to POST body | API design hygiene | Low | Low | No | Low (breaking change for that endpoint only) |
| 11 | All three | **DB migrations** (Alembic) before the first schema change | Data engineering maturity | Medium | Low (not urgent) | No | Medium |
| 12 | DataGuard | Per-rule/per-column **validation templates or CSV rule import/export** | UX + data eng | Medium | Low | No | Low |

**Deliberately not recommended:** Kubernetes/Docker-swarm orchestration, Redis queues, microservice splits, vector DBs, LLM features, external SaaS analytics — all disproportionate to a portfolio on a 2 GB free container.

---

## 7. What NOT to build

- **A fourth flagship project.** The portfolio arc is complete; a new app would dilute it. Add depth to these three instead.
- **A shared "platform" monorepo or common library.** Independence is a feature here; the copied auth code is ~100 lines and acceptable.
- **Real-time/WebSocket features** — no user need; adds complexity for zero portfolio signal.
- **Postgres/Redis migration** — SQLite is a legitimate, demonstrable choice at this scale; migrating would be resume-driven, not need-driven.
- **More frontend state libraries** (Redux/Zustand) — current Context+fetch is appropriate; adding one would be cargo-culting.
- **More anomaly "methods"** — five well-explained methods beat fifteen shallow ones.
- **OAuth/social login** — no identity provider fits the no-card/no-parent constraints; cookie auth is correct.
- **GraphQL** — REST is the right call; GraphQL would add complexity without benefit.
- **Kubernetes/Helm/Terraform** — pure overengineering for three systemd units.

---

## 8. Final recommendations

1. Do items **#1–#3** first — they convert "works on my container" into "operable service," which is the difference between a student project and production engineering.
2. Add **one ML-flavored feature to DataGuard** (#5) — it's the only honest way to claim applied-ML exposure without a gimmick; keep it optional and clearly labeled.
3. Deepen **QueryLab's adversarial tests** (#6) — the sandbox is the portfolio's crown jewel; its test suite should be equally rigorous.
4. Leave the architecture alone. The three-app independence, the subprocess worker model, and the SQLite authorizer are decisions to *defend in interviews*, not replace.

---

### Verification notes

- Verified by direct file reads cited above; test counts from `backend/tests/` + CI-reported collection (DataGuard 132, PipelineLab 23, QueryLab 10 backend; plus Vitest/Playwright suites).
- *Unverified:* whether Nest's Caddy adds security headers upstream of the apps; whether Playwright specs pass currently (not run in this audit); production disk-usage growth rates (no retention observed in code).
- No code, database, or deployment was modified during this audit.
