# Halley Wallet

Custodial multi-chain wallet monorepo (pnpm). Source lives at the repo root — not in a zip.

| Path | Role |
|---|---|
| `apps/web` | User wallet PWA (+ mock backend) |
| `apps/admin` | Operator console |
| `apps/api` | NestJS API, workers, admin API |
| `apps/signer` | Isolated HD signer |
| `apps/extension` | MV3 popup wrapper |
| `packages/{shared,ui,db}` | Validators/DTOs, design system, Prisma |
| `brand/halley-premium` | Brand manual + Premium 1.0 tokens (source of truth) |
| `docs/DEPLOY.md` | Cloudflare Pages + Docker live deploy |
| `build.sh` / `wrangler.toml` | Cloudflare Pages entry |

## Sistema de diseño vigente: Halley Premium 1.0

Fuente de verdad: `brand/halley-premium/` (ver su README). Tokens de la app en
`packages/ui/src/tokens.css` (contrato `--bg/--panel/--fg` alineado a Premium).

Reglas que no se negocian:

- Tema oscuro único en grafito cálido: fondo `#141312`, superficies `#1e1d1c` / `#282726` / `#343331`. La jerarquía la dan los escalones de superficie, no las sombras. Bordes: líneas de `rgba(255,255,255,0.07)`.
- Un solo acento: Naranja Halley `#ff5c1a`. Como máximo un bloque naranja lleno por pantalla (botón principal o QR central).
- Blanco sobre naranja solo en texto grande (botón principal 19 px / 700). Texto chico sobre naranja: tinta `#131210`.
- Tipografía: Manrope en toda la interfaz; JetBrains Mono para direcciones, CBU y códigos. Montos con cifras tabulares; el saldo va siempre en una línea.
- Radios 8 / 10 / 14 / 18 / 24 y pastilla. Espacios en base 4. Margen lateral de 16 px. Botón principal: pastilla de 56 px.
- Voz: español rioplatense con voseo, verbo primero en los botones, sin jerga cripto. Formatos es-AR: `US$ 3.450,00`, `ARS 12.500,00`, `2.500,00 USDT`.
- Referencia visual: estructura y nivel de terminación de Fiwind con la piel de Halley.
- Un reskin cambia la piel, nunca las funciones: se conservan las 32 rutas de `apps/web` (inventario en `brand/halley-premium/src/brand/content.ts`).

## Deploy

- Pages (wallet): `bash build.sh` → `apps/web/dist`. Detalle en `docs/DEPLOY.md`.
- Live stack: `docker compose -f docker-compose.prod.yml up -d --build` → `https://wallet.jailbroken.tech`.
