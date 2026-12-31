# Engineering Improvements Report — DataGuard, PipelineLab, QueryLab

Date: 2026-12-31 · Scope: implementation of the priorities identified in `TECHNICAL_GAP_AUDIT.md`

## Summary

All three applications received the same hardening pass: per-user storage quotas, configurable rate limits on expensive endpoints, structured request logging with request IDs, security headers, Prometheus-compatible metrics, health endpoints with storage visibility, and idempotent cleanup jobs runnable via `python -m app.maintenance --cleanup`. PipelineLab additionally gained a bounded run queue, and DataGuard gained an Isolation Forest ML anomaly-scoring feature. QueryLab gained a 59-test adversarial security suite.

## Changes by application

### DataGuard (`71b5843`)

- `app/core/ratelimit.py` — in-memory sliding-window limiter (single-process appropriate; resets on restart, documented)
- `app/core/metrics.py` — request counters + duration tracking for `/api/metrics`
- `app/core/middleware.py` — request ID + security headers + structured request log
- `app/services/quotas.py` — per-user dataset count (`max_datasets_per_user=25`) and byte (`max_user_storage_bytes=500 MiB`) quotas enforced inside the import path
- `app/services/maintenance.py` — temp-file cleanup, orphaned upload cleanup, validation-result retention (`results_retention_days=365`), all dry-run capable and logged
- `app/services/ml_anomalies.py` + `app/api/routes/ml.py` — optional Isolation Forest scoring (`POST /api/datasets/{id}/ml-scan`), clearly labeled advisory; handles insufficient/non-numeric data with explicit errors; `scikit-learn==1.6.1` pinned
- Auth rate limit now configurable (`auth_rate_limit`, `auth_rate_window_seconds`) via the shared limiter
- `/api/health` reports uptime + `data_bytes`; `/api/health/deep` and `/api/metrics` added
- Upload/run rate limits (`*_RATE_LIMIT_PER_HOUR`) on expensive endpoints

### PipelineLab (`cef49ef`)

- `app/services/runs.py` — **bounded run queue**: `ExecutionManager` now holds one active subprocess plus a deque of queued runs (`max_queued_runs=3`); a dispatcher thread promotes queued runs via an atomic `queued→running` claim. Queue-full → HTTP 429. Cancel of a queued run marks it `cancelled` immediately.
- **Bug fix**: `_wait_for_run` could return early (run row deleted) without calling `MANAGER.finish`, permanently wedging the execution slot — found by the new queue tests and fixed.
- `app/services/quotas.py` — dataset count/bytes, run-history cap (`max_runs_per_user=100`), global storage cap (`max_total_storage_bytes=4 GiB`)
- `app/services/maintenance.py` — temp cleanup, run-artifact retention (`run_retention_days=90`, metadata preserved, active runs never touched), orphaned run/dataset dir cleanup, `storage_report`
- Rate limits on dataset upload and run creation; auth limit configurable
- `/api/health` + `/api/health/deep` + `/api/metrics`; request ID/security-header middleware (already partially present, extended)

### QueryLab (`3d35820`)

- `app/services/quotas.py` — per-user database count (`max_databases_per_user=25`), per-user bytes (`max_user_storage_bytes=500 MiB`), total cap (`max_total_storage_bytes=2 GiB`); import size now configurable (`max_import_size_bytes`, was hardcoded 500 MB)
- `app/services/maintenance.py` — temp-upload cleanup, backup retention (`backup_max_age_days=30`, `max_backups_per_database=10` keep-newest), orphaned `.sqlite3` file cleanup; managed DBs are never touched
- Rate limits: `query_rate_limit_per_hour=300` on `/api/query`, `/api/query/explain`, CSV export; `database_rate_limit_per_hour=60` on create/import; auth limits configurable
- Same observability stack: request IDs, security headers, `/api/health` (+`data_bytes`, `uptime_seconds`), `/api/health/deep`, `/api/metrics`
- `tests/test_security.py` — 30+ adversarial cases: ATTACH/DETACH/PRAGMA/VACUUM/LOAD prefix bypass attempts (comments, case, CTE wrapping), transaction-control blocking, multi-statement rejection, `load_extension()` function denial, write-confirmation enforcement across DDL/DML, read-only sample-DB denial (incl. `CREATE TEMP TABLE`), runaway-query timeout (408), result row/byte caps, SQL length cap, database-ID path traversal, cross-user isolation, non-SQLite import rejection, configurable import cap, auth boundary
- `tests/test_hardening.py` — quotas, rate limits (incl. disabled=0), observability, maintenance/dry-run

## Test results (all run locally, Windows, Python 3.13)

| Repo | Before | After |
|---|---|---|
| DataGuard | ~130 | **153 passed** |
| PipelineLab | 23 | **41 passed** |
| QueryLab | 10 | **69 passed** |

New coverage: quotas, rate limiting (429 + Retry-After), run queue promotion/cancel/full, retention & orphan cleanup (dry-run verified), metrics format, security headers, ML scoring edge cases, and the QueryLab adversarial suite.

## Bugs found and fixed during implementation

1. **PipelineLab execution-slot leak** — `_wait_for_run` early return skipped `MANAGER.finish`; slot stayed occupied forever. Fixed + regression-covered by queue tests.
2. **QueryLab bare `REINDEX`** bypasses the SQLite authorizer (runs without confirmation). Assessed as low-risk — rebuilds indexes only, cannot alter logical data. Documented as a known limitation in README and test comments rather than weakening controls.

## Dependency security remediation

The first scheduled `pip-audit` run found real advisories; all were remediated and re-audited clean (`found=0` on 2026-12-31):

- **starlette 0.45.3 PYSEC advisories** (via fastapi 0.115.8) → upgraded all three apps to `fastapi==0.170.8` (starlette 1.x). One test-visible change: Starlette 1.x strips the router prefix from `route.path`, so metrics labels are `route="/health"` rather than `"/api/health"` — assertions updated in DataGuard and PipelineLab `test_hardening.py`. Full suites re-run green after the upgrade.
- **python-multipart 0.0.20 PYSEC-2026-3036/3037/3038/3039/3040/1852** → `python-multipart==0.0.31` in DataGuard and PipelineLab (QueryLab does not use multipart uploads).
- **pytest 8.3.5 PYSEC-2026-1845** → `pytest==9.0.3` in DataGuard `requirements.txt` (pytest is pinned there because CI installs only that file); DataGuard suite re-run: 153 passed.
- **depcheck.sh false positive** — the findings detector matched the string "vulnerabilities" inside pip-audit's "No known vulnerabilities found" line, producing `found=1` and a spurious ntfy alert. Fixed to match only `Found N known vulnerabilities`; verified `found=0` on the clean audit.

## Deployment

Deployed to Hack Club Nest 2026-12-31: `git pull` + `pip install` + `systemctl restart` per app. All three services `active`, all `/api/health` endpoints 200, new `/api/metrics` and `/api/health/deep` verified over public HTTPS. DataGuard's new `scikit-learn==1.6.1` installed successfully (1.6.1 confirmed on server). Post-deploy public smoke test: **29/29 PASS** (registration/login isolation, dataset upload/profile/report, pipeline run + artifacts, QueryLab samples/query/ATTACH and `load_extension` blocked). Backup taken before deployment; isolated restore previously verified against backup `20261230-225444` (integrity ok, row counts match live).

## Maintenance automation (Nest systemd)

| Timer | Schedule | Purpose |
|---|---|---|
| `scythe3d-cleanup.timer` | daily 04:30 UTC | runs `python -m app.maintenance --cleanup` for all three apps; logs to `/root/apps/maintenance/cleanup.log` |
| `scythe3d-healthcheck.timer` | every 15 min (3 min after boot) | checks systemd state, health endpoints, disk (>85%) and memory (>90%); logs + email alert on failure |
| `scythe3d-depcheck.timer` | Sundays 05:00 UTC | `pip-audit` against each `requirements.txt` in `/root/apps/maintenance-venv`; report-only, alerts on findings |

Alerts are emailed to `justicekankam920@gmail.com` via FormSubmit (see `MAINTENANCE_RUNBOOK.md` for the activation step and provider caveats). No secrets stored; scripts contain only public config.

## Remaining limitations

- In-memory rate limiting resets on restart and is per-process (fine for single-instance Nest; would need Redis for multi-instance)
- Playwright e2e specs still not wired into CI
- pip-audit runs against pinned requirements; major-version upgrades still require manual review
- Nest has no SLA; the weekly `backup-nest.ps1` Task Scheduler job remains the independent backup path
