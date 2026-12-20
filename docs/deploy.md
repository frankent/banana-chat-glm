# Deploy runbook

Three environments. All run the same prod compose topology; they differ in
host, repo checkout, and compose overlays. Never store credentials here.

| Env | URL | Host | Repo | Compose entrypoint |
|---|---|---|---|---|
| Dev | `http://localhost` | this workstation | `~/trycatch/banana-chat-glm` | `make up` (`infra/docker-compose.yml`) |
| Staging | `https://chat.cloudnds.com` | this workstation (192.168.112.150) | `/data/banana-chat-glm` | `./dc` (see below) |
| Production | `https://chat.gamecoms.net` | `root@165.22.63.119` | `/opt/banana-chat` | `docker compose --env-file infra/.env -f infra/docker-compose.prod.yml` |

## Staging entrypoint

Staging on this machine is the **prod stack**, not the DEC-045 overlay
(`docker-compose.staging.yml` needs `apps/api/.env.staging`, which does not
exist here, and port 8081 is taken by the unrelated `v2-parity` container).
It runs from `/data/banana-chat-glm` behind Cloudflare via its `dc` wrapper:

```sh
cd /data/banana-chat-glm
./dc   # = docker compose --env-file infra/.env \
       #     -f infra/docker-compose.prod.yml \
       #     -f infra/docker-compose.minio-quay.yml \
       #     -f infra/docker-compose.livekit-ports.yml
```

## Deploy steps (staging and production)

Work only from committed `origin/main`; both hosts fast-forward to it.

```sh
# 1. Preflight (dev checkout)
git status --short                     # must be clean
./vendor/bin/pint --test <changed files>
# run affected pest suites

# 2. On the target host — snapshot rollback images first
cd /data/banana-chat-glm               # or ssh root@165.22.63.119, cd /opt/banana-chat
for s in api worker scheduler; do
  cid=$(./dc ps -q "$s")               # prod: dc() { docker compose --env-file infra/.env -f infra/docker-compose.prod.yml "$@"; }
  docker image tag "$(docker inspect --format '{{.Image}}' "$cid")" banana-chat-rollback-$s:<prev-sha>
done

# 3. Fast-forward and rebuild the fpm image (api/worker/scheduler share it)
git fetch origin main && git merge --ff-only origin/main
./dc build api worker scheduler        # takes >4 min cold; use a generous timeout

# 4. Recreate only the app services
./dc up -d --no-deps --no-build --wait --wait-timeout 120 api worker scheduler
```

nginx, postgres, redis, minio, clamav, livekit, reverb are untouched by a
normal deploy — recreate them only when their image/config changed.

### Verify after deploy

```sh
git rev-parse --short HEAD                                  # matches origin/main
./dc exec -T worker php artisan horizon:status              # "Horizon is running."
./dc exec -T scheduler php artisan schedule:list | grep ReapStuckAiGenerations
curl -sS https://chat.cloudnds.com/api/v1/health            # staging
curl -sS https://chat.gamecoms.net/api/v1/health            # production
# all checks "ok", queue lag 0
```

For AI changes: force the provider to fail once, send a new message in a 1-1
chat, confirm old dangling questions are not re-answered; `@ai` in a busy
room answers only the mention.

### Rollback

```sh
git merge --ff-only <prev-sha>                         # or git checkout <prev-sha>
./dc build api worker scheduler && ./dc up -d --no-deps --no-build --wait api worker scheduler
# or retag the saved image without rebuilding:
docker image tag banana-chat-rollback-api:<prev-sha> banana-chat-prod-api:latest
./dc up -d --no-deps api
```

Rollback images kept: production `banana-chat-rollback-*:92548ad`
(services at 165.22.63.119), staging `banana-chat-rollback-*:92548ad-150`
(services on this workstation).

## Environment access notes

- **Production SSH**: `ssh root@165.22.63.119`. Keyfile `~/trycatch/vip89.pub`
  is **not** in the host's `authorized_keys` (server offers-then-denies it);
  password auth works. The host runs fail2ban: several failed attempts cause
  `Connection refused` for tens of minutes — never retry rapidly.
- **Staging**: no SSH — `/data/banana-chat-glm` is on this workstation.
- Dev's `apps/api/.env` points at remote Neon/remote Redis. It is never
  bind-mounted into staging/prod (those use their own `.env` on the host).

## First install (both server envs)

```sh
touch apps/api/.env && chown 82:82 apps/api/.env   # must exist before first `up`
<compose> up -d --build
# open /setup wizard, fill DB/Redis/mail creds (it migrates)
<compose> restart worker scheduler reverb
```

## Known build gotcha

Root-owned leftovers under `apps/api/storage/framework/testing/disks*`
(700, from test runs) make the build context transfer fail with
`permission denied` even though `.dockerignore` lists them. Remove without
sudo:

```sh
docker run --rm -v "$PWD/apps/api/storage/framework/testing:/mnt" alpine \
  rm -rf /mnt/disks /mnt/disks.root-stale
```
