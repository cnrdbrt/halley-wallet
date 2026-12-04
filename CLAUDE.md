# Halley Wallet

Custodial multi-chain wallet monorepo (pnpm). Source lives at the repo root.

| Path | Role |
|---|---|
| `apps/web` | User wallet PWA (+ mock backend) |
| `apps/admin` | Operator console |
| `apps/api` | NestJS API, workers, admin API |
| `apps/signer` | Isolated HD signer |
| `apps/extension` | MV3 popup wrapper |
| `packages/{shared,ui,db}` | Validators/DTOs, design system, Prisma |
| `brand/halley-premium` | Earlier Premium brand manual (historical reference) |
| `docs/DEPLOY.md` | Cloudflare Pages + Docker live deploy |
| `build.sh` / `wrangler.toml` | Cloudflare Pages entry |

## Live domain

Production host: **`wallet.hardallow.online`** (replaces jailbroken.tech). Landing: `hardallow.online`.

## UI vigente: clon VitaWallet

La piel del producto copia la UX de Vita Wallet (app LATAM fintech):

- Tema claro primero: fondo blanco, bandas `#F2F2F2`, cards con sombra suave.
- Acento primario `#005FEE` (azul Vita). Éxito / underline activo `#00BB8D`.
- Nav inferior charcoal `#333` con ítems **Inicio · Cripto · Depositar · Enviar**.
- Home: saludo + chip verificado, dos cards de saldo lado a lado, banner promo, Historial.
- Tipografía: Lato (Manrope de respaldo). Botones rectángulo 12 px, no pastilla.
- Voz es-AR con voseo en pantallas principales (Welcome, Signup, Login, Home, Shell).

Tokens en `packages/ui/src/tokens.css` / `base.css`. `brand/halley-premium` queda como archivo histórico; no pisa esta piel.

Un reskin cambia la piel, nunca las funciones: se conservan las rutas de `apps/web`.

## Deploy

- Pages (wallet): `bash build.sh` → `apps/web/dist`. Detalle en `docs/DEPLOY.md`.
- Live stack: `docker compose -f docker-compose.prod.yml up -d --build` → `https://wallet.hardallow.online`.
