#!/bin/bash
set -euo pipefail

# Pawtropolis Deployment Script
# Deploys to pawtropolis server (Ubuntu, user: ubuntu)
# Remote path: /home/ubuntu/pawtropolis-tech/
# PM2 processes: pawtropolis (bot), pawtropolis-web (dashboard)
#
# Hardening (2026-05-02):
#   - REMOTE_USER, REMOTE_HOST, REMOTE_PATH, PM2_PROCESS_BOT, PM2_PROCESS_WEB
#     are env-overridable. Useful for staging boxes or alternate aliases.
#   - SSH/SCP get connection timeouts so a network blip does not hang the
#     workflow indefinitely.
#   - Optional remote deploy lock prevents two deploys from racing.
#   - Optional pre-deploy DB backup on the remote (BACKUP_BEFORE_DEPLOY=1).
#   - --dry-run prints commands without running them.
#   - See docs/operations/deployment-hardening.md.

REMOTE_USER="${REMOTE_USER:-ubuntu}"
REMOTE_HOST="${REMOTE_HOST:-bash-ec2}"
REMOTE_PATH="${REMOTE_PATH:-/home/ubuntu/pawtropolis-tech}"
PM2_PROCESS_BOT="${PM2_PROCESS_BOT:-pawtropolis}"
PM2_PROCESS_WEB="${PM2_PROCESS_WEB:-pawtropolis-web}"
# Backwards-compat alias used by some inline ssh strings below.
PM2_PROCESS="${PM2_PROCESS_BOT}"
TARBALL="deploy.tar.gz"

# SSH host validation. Exit early with a clear message if the host alias
# is not configured. Fixes hard-to-diagnose "Could not resolve hostname"
# failures when running from a machine without ~/.ssh/config set up.
if ! grep -qE "^[[:space:]]*Host[[:space:]]+([[:graph:]]+[[:space:]]+)*${REMOTE_HOST}([[:space:]]|$)" "${HOME}/.ssh/config" 2>/dev/null; then
  # Fall back to ssh-keygen -F (known_hosts entry). If neither present, abort.
  if ! ssh-keygen -F "${REMOTE_HOST}" >/dev/null 2>&1; then
    echo "ERROR: SSH host '${REMOTE_HOST}' is not in ~/.ssh/config or known_hosts." >&2
    echo "       Set REMOTE_HOST=<your-alias> or configure ~/.ssh/config first." >&2
    echo "       See docs/operations/deployment-hardening.md." >&2
    exit 1
  fi
fi

# SSH options applied to every remote call. ConnectTimeout fails fast if the
# host is unreachable; ServerAliveInterval+CountMax detect a dropped connection
# during a long step (e.g., npm ci on a slow link) instead of waiting for TCP.
# BatchMode=yes avoids interactive password prompts; we expect key-based auth.
SSH_OPTS=(
  -o "ConnectTimeout=15"
  -o "ServerAliveInterval=30"
  -o "ServerAliveCountMax=3"
  -o "BatchMode=yes"
)
SCP_OPTS=(
  -o "ConnectTimeout=15"
  -o "ServerAliveInterval=30"
  -o "ServerAliveCountMax=3"
  -o "BatchMode=yes"
)

# Lockfile path on the remote. mkdir is atomic so concurrent deploys can race
# safely: the second one fails to create and exits.
DEPLOY_LOCK_DIR="${DEPLOY_LOCK_DIR:-/home/ubuntu/pawtropolis-deploy.lock}"

# Pre-deploy DB backup. On every deploy the script copies the current DB to
# data/backups/data.db.<utc_ts> on the remote before the new tarball lands.
# Default on; set BACKUP_BEFORE_DEPLOY=0 to skip (e.g. for known-safe deploys
# that only touch web assets). Litestream replication runs continuously and
# is a separate safety net.
BACKUP_BEFORE_DEPLOY="${BACKUP_BEFORE_DEPLOY:-1}"

# Helper: a single ssh invocation with the standard timeout options.
ssh_remote() {
  ssh "${SSH_OPTS[@]}" "${REMOTE_USER}@${REMOTE_HOST}" "$@"
}

# Helper: a single scp invocation with the standard timeout options.
scp_remote() {
  scp "${SCP_OPTS[@]}" "$@"
}

# Acquire/release the deploy lock. mkdir is atomic on POSIX filesystems so
# parallel invocations contend safely. The trap ensures we release the lock
# even if a later step fails.
acquire_deploy_lock() {
  if ! ssh_remote "mkdir ${DEPLOY_LOCK_DIR} 2>/dev/null"; then
    echo "ERROR: another deploy is already in progress (lock at ${DEPLOY_LOCK_DIR})." >&2
    echo "If you are sure no other deploy is running, ssh to ${REMOTE_HOST} and remove the lock:" >&2
    echo "  ssh ${REMOTE_HOST} rm -rf ${DEPLOY_LOCK_DIR}" >&2
    exit 1
  fi
  trap 'release_deploy_lock' EXIT
}

release_deploy_lock() {
  ssh_remote "rm -rf ${DEPLOY_LOCK_DIR}" >/dev/null 2>&1 || true
}

# Check that Litestream is configured and running on the remote. Non-fatal
# warning only - Litestream is a separate concern from the bot deploy itself,
# but the warning surfaces drift between intended replication topology and
# actual running services. If Litestream is not configured at all (no systemd
# unit), skip the check silently.
check_litestream_status() {
  local status
  status=$(ssh_remote "systemctl is-active litestream 2>/dev/null || systemctl is-active litestream.service 2>/dev/null || echo 'not-configured'") || status="ssh-failed"
  case "${status}" in
    active)
      echo "  Litestream: active (continuous SQLite replication healthy)"
      ;;
    not-configured)
      echo "  Litestream: not configured on remote (no systemd unit; data/backups/ is the only safety net)"
      ;;
    ssh-failed)
      echo "  Litestream: status check failed (ssh error); skipping"
      ;;
    *)
      echo "  WARNING: Litestream systemd unit reports '${status}' (expected 'active'). Replication may be stalled."
      echo "  Inspect on remote: ssh ${REMOTE_HOST} sudo systemctl status litestream"
      ;;
  esac
}

# Optional pre-deploy DB backup on remote. Copies data/data.db to a timestamped
# file so a botched migration can be reverted by hand.
maybe_backup_remote_db() {
  if [ "${BACKUP_BEFORE_DEPLOY}" != "1" ]; then
    return 0
  fi
  local ts
  ts="$(date -u +%Y%m%d-%H%M%S)"
  echo "Backing up remote DB before deploy..."
  # Mirror switch.sh/start.sh: checkpoint WAL into the main file and copy
  # -wal/-shm so the backup is consistent. A missing DB is a warning, but a
  # real copy failure (disk full, permissions, I/O) MUST abort the deploy so
  # we never run destructive migrations without a valid backup.
  if ! ssh_remote "
    set -e
    db='${REMOTE_PATH}/data/data.db'
    dst='${REMOTE_PATH}/data/backups/data.db.${ts}'
    mkdir -p '${REMOTE_PATH}/data/backups'
    if [ ! -f \"\$db\" ]; then
      echo '  -> WARNING: data.db not found on remote, skipping backup'
      exit 0
    fi
    sqlite3 \"\$db\" 'PRAGMA wal_checkpoint(TRUNCATE);' 2>/dev/null || true
    cp \"\$db\" \"\$dst\"
    [ -f \"\$db\"-wal ] && cp \"\$db\"-wal \"\$dst\"-wal || true
    [ -f \"\$db\"-shm ] && cp \"\$db\"-shm \"\$dst\"-shm || true
    echo \"  -> backup at data/backups/data.db.${ts}\"
  "; then
    echo "ERROR: pre-deploy DB backup failed. Aborting deploy before any migration runs." >&2
    return 1
  fi
}

# Parse arguments
SHOW_LOGS=false
RESTART_ONLY=false
STATUS_ONLY=false
SKIP_TESTS=false
DEPLOY_WEB=false
DEPLOY_BOT=false
DRY_RUN=false

for arg in "$@"; do
  case $arg in
    --logs)
      SHOW_LOGS=true
      shift
      ;;
    --restart)
      RESTART_ONLY=true
      shift
      ;;
    --status)
      STATUS_ONLY=true
      shift
      ;;
    --fast|--no-tests)
      SKIP_TESTS=true
      shift
      ;;
    --web)
      DEPLOY_WEB=true
      shift
      ;;
    --bot)
      DEPLOY_BOT=true
      shift
      ;;
    --graceful)
      GRACEFUL=true
      shift
      ;;
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    *)
      echo "Unknown argument: $arg"
      echo "Usage: $0 [--logs] [--restart] [--status] [--fast] [--web] [--bot] [--graceful] [--dry-run]"
      echo ""
      echo "Env overrides:"
      echo "  REMOTE_USER, REMOTE_HOST, REMOTE_PATH"
      echo "  PM2_PROCESS_BOT, PM2_PROCESS_WEB"
      echo "  BACKUP_BEFORE_DEPLOY=1   take a remote DB backup before deploy"
      echo "  DEPLOY_LOCK_DIR          override the lock path (default /home/ubuntu/pawtropolis-deploy.lock)"
      exit 1
      ;;
  esac
done

# Preflight summary so the operator can confirm before anything destructive.
echo "Pawtropolis deploy preflight"
echo "  remote      : ${REMOTE_USER}@${REMOTE_HOST}:${REMOTE_PATH}"
echo "  bot process : ${PM2_PROCESS_BOT}"
echo "  web process : ${PM2_PROCESS_WEB}"
echo "  ssh timeout : ConnectTimeout=15s, KeepAlive=30s x3"
echo "  lock        : ${DEPLOY_LOCK_DIR}"
echo "  backup      : $([ "${BACKUP_BEFORE_DEPLOY}" = "1" ] && echo enabled || echo disabled)"
echo "  dry-run     : ${DRY_RUN}"
echo ""

if [ "$DRY_RUN" = true ]; then
  echo "Dry run: exiting before any remote command."
  exit 0
fi

# Validate: --web and --bot are mutually exclusive
if [ "$DEPLOY_WEB" = true ] && [ "$DEPLOY_BOT" = true ]; then
  echo "Error: --web and --bot are mutually exclusive. Use neither for a full deploy."
  exit 1
fi

# ─────────────────────────────────────────────────────────────────────────────
# install_remote_deps - run npm ci on the remote unless node_modules there was
# installed from the lockfile that is on the remote now, under the Node that is
# on the remote now.
# Args: $1 = remote directory holding package-lock.json, $2 = label for output,
#       $3 = more flags for npm ci (optional)
# One SSH round-trip (~1s) saves ~20-30s of npm ci when nothing changed.
#
# npm leaves no record of what it installed from, so a key is written to
# node_modules/.install-key after a successful npm ci: the sha256 of the
# lockfile and the module ABI number of the host's Node. npm ci removes
# node_modules first, so a failed install leaves no key and the next deploy
# installs again.
#
# The ABI number is in the key because a compiled module is built for one of
# them. After the host moves to another Node major the lockfile is the same and
# better-sqlite3 no longer loads. The dashboard deploy workflow
# (.github/workflows/deploy-handbook.yml) writes the same key.
#
# The check this replaces compared the local lockfile with the remote one. It
# ran after the tarball was extracted, and the tarball carries the lockfile, so
# the two always matched and npm ci never ran on the host.
# ─────────────────────────────────────────────────────────────────────────────
# Runs on the remote, in the directory that holds the lockfile.
INSTALL_KEY_CMD="echo \"\$(sha256sum package-lock.json | cut -d' ' -f1) node-abi-\$(node -p process.versions.modules)\""

install_remote_deps() {
  local remote_dir="$1"
  local label="$2"
  local npm_flags="${3:+ $3}"

  if ssh_remote "cd ${remote_dir} && [ -s node_modules/.install-key ] && [ \"\$(${INSTALL_KEY_CMD})\" = \"\$(cat node_modules/.install-key)\" ]"; then
    echo "  -> ${label} dependencies match the lockfile and the host's Node, skipping npm ci"
    return 0
  fi

  echo "  -> ${label} dependencies do not match the lockfile or the host's Node, running npm ci..."
  ssh_remote "cd ${remote_dir} && npm ci --omit=dev${npm_flags} && ${INSTALL_KEY_CMD} > node_modules/.install-key"
}

# The chat research job (dist/scripts/research.js, started by cron, see
# scripts/quality-cron.txt) needs two things the bot does not: its embedding
# library in research/node_modules and the model files next to the database.
# The library is installed without its install scripts: the one of the ONNX
# runtime downloads GPU binaries from a second source, and the job runs on the
# CPU with the binaries that are in the package. fetch-model downloads a model
# file only when it is missing or is not the pinned one, so on most deploys it
# reads four files and is done.
#
# The bot and the dashboard run without either, and the job says what is missing
# every time cron starts it. So a failure here warns and the deploy goes on.
prepare_research_job() {
  if ! install_remote_deps "${REMOTE_PATH}/research" "Research" "--ignore-scripts"; then
    echo "WARNING: the research library did not install, so the chat research job cannot score. The next deploy tries again. By hand on the remote: cd ${REMOTE_PATH}/research && npm ci --omit=dev --ignore-scripts"
  fi
  echo "  -> Checking the model files of the chat research job..."
  if ! ssh_remote "cd ${REMOTE_PATH} && node dist/scripts/research.js fetch-model"; then
    echo "WARNING: the model files of the chat research job could not be checked or fetched. Run on the remote: cd ${REMOTE_PATH} && node dist/scripts/research.js fetch-model"
  fi
}

# pm2 startOrRestart applies ecosystem.config.cjs to the running daemon and to
# nothing else. When the daemon itself starts again (a reboot, a restart of its
# systemd unit), PM2 brings the apps back from its dump file, so what was just
# applied has to be saved there too. A failed save does not undo the restart,
# so it only warns.
save_pm2_process_list() {
  ssh_remote "pm2 save" || echo "WARNING: 'pm2 save' failed. Run it on the remote: until then a restart of the PM2 daemon brings back the process definitions of the last save."
}

# Status only
if [ "$STATUS_ONLY" = true ]; then
  echo "Checking PM2 status on remote server..."
  ssh_remote "pm2 status"
  exit 0
fi

# Restart only
if [ "$RESTART_ONLY" = true ]; then
  echo "Restarting PM2 processes..."
  ssh_remote "cd ${REMOTE_PATH} && pm2 startOrRestart ecosystem.config.cjs"
  save_pm2_process_list
  echo "Process restarted successfully!"
  exit 0
fi

# ═══════════════════════════════════════════════════════════════════════════════
# WEB-ONLY DEPLOY (--web)
# ═══════════════════════════════════════════════════════════════════════════════
if [ "$DEPLOY_WEB" = true ]; then
  echo "Starting WEB-ONLY deployment to ${REMOTE_HOST}..."
  acquire_deploy_lock
  TARBALL="deploy-web.tar.gz"

  # Step 1: Build web
  echo "Step 1/4: Building web dashboard..."
  (cd web && npm run build)

  # Step 2: Create tarball (web/build only)
  echo "Step 2/4: Creating web tarball..."
  tar -czf ${TARBALL} web/build web/package.json web/package-lock.json

  # Step 3: Upload + extract
  echo "Step 3/4: Uploading and extracting..."
  scp_remote ${TARBALL} ${REMOTE_USER}@${REMOTE_HOST}:${REMOTE_PATH}/
  ssh_remote "cd ${REMOTE_PATH} && tar -xzf ${TARBALL}"

  install_remote_deps "${REMOTE_PATH}/web" "Web"

  # Step 4: Restart web process + cleanup
  echo "Step 4/4: Restarting web dashboard..."
  # The shop runs the same build. It only exists on the host once it was opened.
  ssh_remote "cd ${REMOTE_PATH} && pm2 restart ${PM2_PROCESS_WEB} && { ! pm2 describe pawtropolis-merch > /dev/null 2>&1 || pm2 restart pawtropolis-merch; } && rm -f ${TARBALL}"
  rm -f ${TARBALL}

  echo ""
  echo "╔══════════════════════════════════════════════════════════════╗"
  echo "║                                                              ║"
  echo "║   ✅ WEB DEPLOY COMPLETE                                     ║"
  echo "║                                                              ║"
  echo "╚══════════════════════════════════════════════════════════════╝"
  echo ""
  echo "::DEPLOY_DONE::"

  if [ "$SHOW_LOGS" = true ]; then
    echo "Showing recent web logs..."
    ssh_remote "pm2 logs ${PM2_PROCESS_WEB} --lines 50"
  fi
  exit 0
fi

# ═══════════════════════════════════════════════════════════════════════════════
# BOT-ONLY DEPLOY (--bot)
# ═══════════════════════════════════════════════════════════════════════════════
if [ "$DEPLOY_BOT" = true ]; then
  echo "Starting BOT-ONLY deployment to ${REMOTE_HOST}..."
  acquire_deploy_lock
  check_litestream_status
  maybe_backup_remote_db
  TARBALL="deploy-bot.tar.gz"

  # Step 1: Build bot
  echo "Step 1/5: Building bot..."
  npm run build

  # Step 2: Inject build metadata
  echo "Step 2/5: Injecting build metadata..."
  npx tsx scripts/inject-build-info.ts

  # Step 3: Create tarball (dist + .env.build, and the package files of the
  # research job's library, because dist holds the code that calls it)
  echo "Step 3/5: Creating bot tarball..."
  tar -czf ${TARBALL} dist .env.build package.json package-lock.json research/package.json research/package-lock.json

  # Step 4: Upload + extract
  echo "Step 4/5: Uploading and extracting..."
  scp_remote ${TARBALL} ${REMOTE_USER}@${REMOTE_HOST}:${REMOTE_PATH}/
  ssh_remote "cd ${REMOTE_PATH} && tar -xzf ${TARBALL}"

  install_remote_deps "${REMOTE_PATH}" "Bot"
  # The word lists (scripts/) and the effort model (models/) of the research job
  # travel with a full deploy only.
  prepare_research_job

  # Step 4.5: refuse to restart new code against a schema that has not caught up.
  # --bot uploads neither migrations/ nor scripts/ and never runs the migrator, so a
  # commit that adds a migration would otherwise restart against the old schema and
  # throw at runtime on the missing column. The full deploy guards this at step 6.5;
  # this is the same guard, checking rather than applying.
  echo "Step 4.5/5: Checking remote schema is current..."
  LOCAL_MIGRATIONS=$(find migrations -maxdepth 1 -name '[0-9][0-9][0-9]_*.ts' -exec basename {} \; | cut -c1-3 | sort -u)
  REMOTE_MIGRATIONS=$(ssh_remote "cd ${REMOTE_PATH} && sqlite3 -readonly data/data.db 'SELECT version FROM schema_migrations;'" | tr -d '' | sort -u)
  MISSING_MIGRATIONS=$(comm -23 <(echo "${LOCAL_MIGRATIONS}") <(echo "${REMOTE_MIGRATIONS}"))
  if [ -n "${MISSING_MIGRATIONS}" ]; then
    echo "ERROR: remote schema is behind. Unapplied migrations:" >&2
    echo "${MISSING_MIGRATIONS}" | sed 's/^/  /' >&2
    echo "--bot does not ship or run migrations. Use a full ./deploy.sh instead." >&2
    exit 1
  fi
  echo "  -> schema up to date"

  # Step 5: Restart bot process + cleanup
  echo "Step 5/5: Restarting bot..."
  ssh_remote "cd ${REMOTE_PATH} && pm2 restart ${PM2_PROCESS_BOT} && rm -f ${TARBALL}"
  rm -f ${TARBALL}

  echo ""
  echo "╔══════════════════════════════════════════════════════════════╗"
  echo "║                                                              ║"
  echo "║   ✅ BOT DEPLOY COMPLETE                                     ║"
  echo "║                                                              ║"
  echo "╚══════════════════════════════════════════════════════════════╝"
  echo ""
  echo "::DEPLOY_DONE::"

  if [ "$SHOW_LOGS" = true ]; then
    echo "Showing recent bot logs..."
    ssh_remote "pm2 logs ${PM2_PROCESS_BOT} --lines 50"
  fi
  exit 0
fi

# ═══════════════════════════════════════════════════════════════════════════════
# FULL DEPLOYMENT
# ═══════════════════════════════════════════════════════════════════════════════
echo "Starting FULL deployment to ${REMOTE_HOST}..."
acquire_deploy_lock
check_litestream_status
maybe_backup_remote_db

# Step 1: Run tests (unless --fast)
if [ "$SKIP_TESTS" = true ]; then
  echo "Step 1/9: Skipping tests (--fast mode)..."
else
  echo "Step 1/9: Running tests..."
  npm test
fi

# Step 2: Build bot + web
echo "Step 2/9: Building project..."
npm run build
echo "Step 2b/9: Building web dashboard..."
(cd web && npm run build)

# Step 3: Inject build metadata
# ─────────────────────────────────────────────────────────────────────────────
# This generates .env.build with:
#   BUILD_GIT_SHA     - Git commit hash for exact code identification
#   BUILD_TIMESTAMP   - ISO 8601 timestamp of when this build was created
#   BUILD_DEPLOY_ID   - Unique deployment identifier (date+sha)
#
# These values are read by src/lib/buildInfo.ts at runtime, enabling:
#   - Error correlation to exact commits in Sentry
#   - Wide event logs with build identity
#   - Error cards showing version+SHA
#   - /health command with deployment info
# ─────────────────────────────────────────────────────────────────────────────
echo "Step 3/9: Injecting build metadata..."
npx tsx scripts/inject-build-info.ts

# Step 4: Create tarball
# Include .env.build so the build metadata is available on the server
echo "Step 4/9: Creating deployment tarball..."
tar -czf ${TARBALL} dist src migrations scripts assets models package.json package-lock.json .env.build ecosystem.config.cjs web/build web/package.json web/package-lock.json research/package.json research/package-lock.json

# Step 5: Upload to remote
echo "Step 5/9: Uploading to remote server..."
scp_remote ${TARBALL} ${REMOTE_USER}@${REMOTE_HOST}:${REMOTE_PATH}/

# Step 6: Extract on remote, then install where node_modules is behind its lockfile
echo "Step 6/9: Extracting on remote..."
ssh_remote "cd ${REMOTE_PATH} && tar -xzf ${TARBALL}"

install_remote_deps "${REMOTE_PATH}" "Bot"
install_remote_deps "${REMOTE_PATH}/web" "Web"
# Before the migrations, so that a first download of the model does not add to
# the time the old code runs on the new schema.
prepare_research_job

# Step 6.5: Run migrations on remote
# A migration failure MUST abort the deploy: restarting new code against an
# un-migrated (or half-migrated) schema produces a green-looking deploy and a
# bot that throws at runtime on missing columns/tables. Do not swallow the exit
# code (the old `|| echo` always returned 0, defeating set -e). The lock trap
# still releases the lock on this abort.
echo "Step 6.5/9: Running migrations on remote..."
if ! ssh_remote "cd ${REMOTE_PATH} && node scripts/migrate-remote.js"; then
  echo "ERROR: remote migration failed. Aborting deploy; code NOT restarted." >&2
  exit 1
fi

# Step 6.6: Register slash commands with Discord
# ─────────────────────────────────────────────────────────────────────────────
# Slash commands must be registered with Discord's API separately from code
# deployment. This step syncs the local command definitions to Discord.
# Without this, new commands will show "Unknown interaction" errors.
# ─────────────────────────────────────────────────────────────────────────────
# Run this on the remote against the compiled spec, not locally through tsx. Locally it
# hangs, and the tsx path reads src/ at runtime, which a --bot deploy never refreshes.
echo "Step 6.6/9: Registering slash commands with Discord..."
if ! ssh_remote "cd ${REMOTE_PATH} && node dist/scripts/commands.js --all"; then
  echo "WARNING: Command registration failed. Run 'npm run deploy:cmds' on the remote."
fi

# Step 7: Restart PM2
if [ "${GRACEFUL:-false}" = true ]; then
  echo "Step 7/9: Graceful restart — sending SIGINT to drain active operations..."
  ssh_remote "cd ${REMOTE_PATH} && pm2 sendSignal SIGINT ${PM2_PROCESS_BOT} && sleep 5 && pm2 startOrRestart ecosystem.config.cjs"
else
  echo "Step 7/9: Restarting PM2 processes..."
  ssh_remote "cd ${REMOTE_PATH} && pm2 startOrRestart ecosystem.config.cjs"
fi
save_pm2_process_list

# Step 8: Post-deploy health check
echo "Step 8/9: Verifying deployment..."
HEALTH_RETRIES=5
HEALTH_DELAY=3
BOT_HEALTHY=false
for i in $(seq 1 $HEALTH_RETRIES); do
  sleep $HEALTH_DELAY
  # Check PM2 status + verify bot actually connected to Discord (logged "Ready" event)
  BOT_STATUS=$(ssh_remote "pm2 show ${PM2_PROCESS_BOT} 2>/dev/null | grep 'status' | head -1" 2>/dev/null || echo "unknown")
  WEB_STATUS=$(ssh_remote "pm2 show ${PM2_PROCESS_WEB} 2>/dev/null | grep 'status' | head -1" 2>/dev/null || echo "unknown")
  RESTARTS=$(ssh_remote "pm2 show ${PM2_PROCESS_BOT} 2>/dev/null | grep 'restarts' | head -1 | grep -oP '[0-9]+'" 2>/dev/null || echo "?")
  READY=$(ssh_remote "pm2 logs ${PM2_PROCESS_BOT} --lines 30 --nostream 2>/dev/null | grep -c 'Bot ready\|client_ready\|Connected to Discord'" 2>/dev/null || echo "0")

  echo "  Attempt $i/$HEALTH_RETRIES: bot=$BOT_STATUS | web=$WEB_STATUS | restarts=$RESTARTS | ready=$READY"

  if echo "$BOT_STATUS" | grep -q "online" && echo "$WEB_STATUS" | grep -q "online" && [ "$READY" != "0" ]; then
    BOT_HEALTHY=true
    break
  fi
done

if [ "$BOT_HEALTHY" = true ]; then
  echo "✅ Both processes online and bot connected to Discord."
else
  echo "⚠️  Health check inconclusive after ${HEALTH_RETRIES} attempts."
  echo "Recent bot logs:"
  ssh_remote "pm2 logs ${PM2_PROCESS_BOT} --lines 15 --nostream 2>/dev/null" || true
  echo "Check manually: ssh ${REMOTE_USER}@${REMOTE_HOST} 'pm2 logs ${PM2_PROCESS_BOT} --lines 50'"
fi

# Step 9: Remote cleanup
echo "Step 9/9: Cleaning up remote tarball..."
ssh_remote "rm -f ${REMOTE_PATH}/${TARBALL}"

# Local cleanup
echo "Cleaning up local tarball..."
rm ${TARBALL}

echo ""
echo "╔══════════════════════════════════════════════════════════════╗"
echo "║                                                              ║"
echo "║   ✅ DEPLOYMENT COMPLETE - BOT + WEB DEPLOYED ✅             ║"
echo "║                                                              ║"
echo "╚══════════════════════════════════════════════════════════════╝"
echo ""
echo "::DEPLOY_DONE::"

# Show logs if requested
if [ "$SHOW_LOGS" = true ]; then
  echo "Showing recent logs..."
  ssh_remote "pm2 logs --lines 50"
fi
