# Halley Wallet

- Código de la app: `HALLEY WALLET WEB3.zip` (monorepo pnpm: `apps/web`, `apps/api`, `packages/ui`, …). Se compila con `build.sh` para Cloudflare Pages.
- La entrega más reciente (`HALLEY_WALLET_WEB3-20260924-0929.zip`, reskin "Halley Everyday") todavía no está en el repo.

## Sistema de diseño vigente: Halley Premium 1.0

Fuente de verdad: `brand/halley-premium/` (ver su README). El sistema "Halley Everyday" (tokens `--h-*` en `packages/ui`) queda reemplazado.

Reglas que no se negocian:

- Tema oscuro único en grafito cálido: fondo `#141312`, superficies `#1e1d1c` / `#282726` / `#343331`. La jerarquía la dan los escalones de superficie, no las sombras. Bordes: líneas de `rgba(255,255,255,0.07)`.
- Un solo acento: Naranja Halley `#ff5c1a`. Como máximo un bloque naranja lleno por pantalla (botón principal o QR central).
- Blanco sobre naranja solo en texto grande (botón principal 19 px / 700, contraste 3,09:1). Texto chico sobre naranja: tinta `#131210`.
- Tipografía: Manrope en toda la interfaz; JetBrains Mono para direcciones, CBU y códigos. Montos con cifras tabulares; el saldo va siempre en una línea.
- Radios 8 / 10 / 14 / 18 / 24 y pastilla. Espacios en base 4. Margen lateral de 16 px. Botón principal: pastilla de 56 px.
- Voz: español rioplatense con voseo, verbo primero en los botones, sin jerga cripto. Formatos es-AR: `US$ 3.450,00`, `ARS 12.500,00`, `2.500,00 USDT`.
- Referencia visual: estructura y nivel de terminación de Fiwind con la piel de Halley.
- Un reskin cambia la piel, nunca las funciones: se conservan las 32 rutas de `apps/web` (inventario en `brand/halley-premium/src/brand/content.ts`).
