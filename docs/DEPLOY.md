# Halley — deploy to live

Two production surfaces:

| Surface | What | Where |
|---|---|---|
| **Wallet PWA** | Static `apps/web` (mock by default, or HTTP against the API) | Cloudflare Pages |
| **Full stack** | API + signer + Postgres + Redis + wallet + console | Docker on the host behind `wallet.hardallow.online` |

## A. Cloudflare Pages (wallet UI)

Repo settings in the Cloudflare dashboard:

| Setting | Value |
|---|---|
| Build command | `bash build.sh` |
| Build output directory | `apps/web/dist` |
| Root directory | `/` (repo root) |
| Node | 20+ (Pages provides it; `packageManager` pins pnpm 9 via Corepack) |

`wrangler.toml` already points `pages_build_output_dir` at `./apps/web/dist`.
SPA routing is covered by `apps/web/public/_redirects`.

### Demo (mock backend in the browser)

No env vars. `build.sh` defaults to `VITE_API_MODE=mock`.

### Live API

In Pages → Settings → Environment variables (Production):

```
VITE_API_MODE=http
VITE_API_URL=https://wallet.hardallow.online/api
```

Redeploy after changing them. CORS / cookies must allow the Pages origin on the API
(`WEB_ORIGIN` in the API env).

Local dry-run:

```bash
bash build.sh
npx wrangler pages dev apps/web/dist
```

## B. Full stack at wallet.hardallow.online

Requires a Linux host with Docker, a TLS terminator (Caddy/nginx/Cloudflare Tunnel)
that forwards `https://wallet.hardallow.online` → `127.0.0.1:18080`, and secrets.

```bash
cp .env.prod.example .env
# fill POSTGRES_PASSWORD JWT_SECRET DATA_KEY_HEX SIGNER_TOKEN (+ optional keys)

# Generate mainnet signer keys on this machine only (never commit / never copy off-box):
corepack pnpm install
corepack pnpm mainnet:setup
mkdir -p secrets
cp apps/signer/.secrets/mnemonic.mainnet.txt secrets/
# also copy signer data dir if setup created one

# Acknowledge mainnet in the running containers via docker-compose.prod.yml (already set).

docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec api node dist/cli/create-admin.js you@example.com OWNER
```

Health: `https://wallet.hardallow.online/api/health`  
Wallet: `https://wallet.hardallow.online/`  
Console: `https://wallet.hardallow.online/console/`  
Docs: `https://wallet.hardallow.online/docs/`

### Before trusting real funds

See README “Before mainnet”. Minimum ops checklist:

1. Fund hot wallets with tiny amounts; run a deposit → swap → withdrawal per chain.
2. Keep `AUTO_APPROVE_USD=0` until dual-control operators exist.
3. Set `TRONGRID_API_KEY`. Back up `./secrets` offline.
4. Point Cloudflare / DNS at the host; confirm TLS and WebSocket upgrade on `/api/`.

## C. What is intentionally not live yet

Bank rails, Telegram bot, KMS/HSM signer roots, address screening, and Playwright E2E
are documented as open work in the root README. Shipping mock/testnet UI + the Docker
mainnet stack is the deploy stage; those items are product/compliance follow-ups.
