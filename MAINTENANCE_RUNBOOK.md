# Maintenance Runbook — Scythe3D apps on Hack Club Nest

Last verified: 2026-12-31

## Scheduled jobs

### On Nest (systemd timers, enabled)

| Timer | Schedule | Service | Logs |
|---|---|---|---|
| `scythe3d-cleanup.timer` | Daily 04:30 UTC | `scythe3d-cleanup.service` → `/root/apps/maintenance/cleanup.sh` | `/root/apps/maintenance/cleanup.log` |
| `scythe3d-healthcheck.timer` | Every 15 min (first run 3 min after boot) | `scythe3d-healthcheck.service` → `healthcheck.sh` | `/root/apps/maintenance/healthcheck.log` |
| `scythe3d-depcheck.timer` | Sundays 05:00 UTC | `scythe3d-depcheck.service` → `depcheck.sh` | `/root/apps/maintenance/depcheck.log` |

All timers use `Persistent=true` where supported, so missed runs fire at next boot.

**What they do**

- **cleanup.sh** — sources each app's `app.env`, runs `python -m app.maintenance --cleanup --json` in each backend. Deletes only: stale temp uploads, expired run artifacts (PipelineLab, metadata kept), old/orphaned backup files (QueryLab), orphaned dataset/run dirs, expired validation results (DataGuard). Never touches active runs, managed databases, or user-owned files. Idempotent; every deletion is logged.
- **healthcheck.sh** — `systemctl is-active` for the three app services, `curl /api/health` on ports 8101–8103, disk >85% and memory >90% checks. Appends one line per run; on any failure posts to ntfy. If `/root/apps/maintenance/healthchecks.env` exists containing `PING_URL=<healthchecks.io ping URL>`, it also pings that URL every run (dead-man switch: alerts if the container or timer stops entirely) and hits `<url>/fail` on failed checks.
- **depcheck.sh** — creates/uses `/root/apps/maintenance-venv` with `pip-audit`, audits each app's pinned `requirements.txt`. Report-only — it never upgrades anything. Findings trigger an ntfy alert.

**Alerts** — ntfy.sh topic `scythe3d-nest-alerts-x7k2q`. Subscribe at https://ntfy.sh/scythe3d-nest-alerts-x7k2q (or the ntfy app) to receive push notifications. The topic is unguessable-ish but public-by-design; it carries only failure notices, never data. Optional dead-man switch: create a free check at https://healthchecks.io and put its ping URL in `/root/apps/maintenance/healthchecks.env` as `PING_URL=...`. (Email alerting was evaluated and dropped: FormSubmit is defunct, Web3Forms free tier blocks server-side calls, and Gmail SMTP needs an App Password.)

### On this Windows PC (Task Scheduler)

| Task | Schedule | Purpose |
|---|---|---|
| `Scythe3D-Nest-Backup` | Weekly, Sunday 10:00 AM (runs at next logon if missed) | `backup-nest.ps1` — pulls all DBs + data dirs via scp, SHA-256 manifest + verify, 12-backup retention → `C:\Users\Justice K\Backups\scythe3d-nest\` |

## Manual operations

```bash
ssh -i ~/.ssh/serv00_deploy scythe3d@hackclub.app

# Health now
systemctl status DataGuard PipelineLab QueryLab
curl -s localhost:8101/api/health/deep   # 8102, 8103 likewise

# Cleanup dry-run (see what would be deleted)
cd /root/apps/DataGuard/backend && set -a && . ../app.env && set +a && \
  ./venv/bin/python -m app.maintenance --cleanup --dry-run --json

# Force a cleanup now
systemctl start scythe3d-cleanup.service && tail -50 /root/apps/maintenance/cleanup.log

# Force healthcheck / read last result
systemctl start scythe3d-healthcheck.service && tail -5 /root/apps/maintenance/healthcheck.log
```

## Deploy / update workflow

```
# locally: commit + push each repo, then on Nest:
cd /root/apps/<App>/backend && git pull --ff-only
./venv/bin/pip install -r requirements.txt   # only if deps changed
systemctl restart <App>
curl -s localhost:<port>/api/health           # expect 200
```

Ports: DataGuard 8101, PipelineLab 8102, QueryLab 8103. Frontend `dist/` is unchanged by backend-only deploys — no `npm run build` needed unless frontend code changed (then `cd frontend && npm ci && npm run build` first).

**Rollback:** `cd backend && git checkout <previous-sha> && systemctl restart <App>`. Data is never touched by code rollback; DB schemas are additive-only.

**Pre-deploy safety:** run `backup-nest.ps1` locally before any deploy that changes data handling.

## Restore

See `RESTORE-NEST.md` — verified procedure: push backup files to `/root/restore-test/`, `PRAGMA integrity_check` all DBs, compare row counts to live, spot-check files, then delete the test dir. Never restore over live paths.

## Resource budget (2 vCPU / 2 GB / 16 GB)

- Each app service: `MemoryMax=700M`, `Restart=always`
- Observed idle usage after hardening: ~12% disk, ~12% memory at deploy time
- Cleanup/depcheck run `Nice=10` and are oneshot — they cannot starve the apps
- Rate limits + quotas are the primary defense against disk/memory exhaustion; metrics endpoints are cheap in-process counters

## What is NOT automated (by design)

- Dependency upgrades — depcheck only reports; apply updates manually after review
- Major version bumps, schema migrations, or anything destructive — require explicit approval
- Public showcase submissions or any externally visible change
