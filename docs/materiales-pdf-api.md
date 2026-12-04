# Material para el PDF — API del escritorio y de la billetera

Todo esto está en desarrollo. Los endpoints existen en el código. No es una API publicada ni congelada.

La misma API sirve a dos clientes. La billetera de la persona llama a las rutas públicas. El escritorio del operador llama a `/admin`. El orquestador (`/orchestrator`) es el puente: un pago entra, queda pendiente, y solo suma cuando alguien lo acredita.

## Escritorio del operador

El cliente está en `apps/admin`. Hoy corre en el puerto 5175 y pide `http://localhost:3000`. Sin esa API, todas las rutas muestran el login y no hay sesión.

| Pantalla | Ruta | Para qué sirve | Qué llama |
| --- | --- | --- | --- |
| Dashboard | `/` | Custodia, solvencia, volumen de 24 horas, saldos que se deben | `GET /admin/metrics` |
| Custody | `/custody` | Billeteras calientes y barrido de depósitos | `GET /admin/custody`, `POST /admin/custody/:chain/sweep` |
| Users | `/users`, `/users/:id` | Lista, ficha, estado, tier, cierre de sesión, 2FA | `GET /admin/users`, `GET /admin/users/:id`, y los `POST` de estado, logout, kyc y reset-2fa |
| Transactions | `/tx` | Cola de retiros, depósitos, cambios y fiat | `GET /admin/tx/withdrawals`, `deposits`, `conversions`, `fiat` |
| Approvals | `/approvals` | Segunda firma | `GET /admin/approvals`, `POST .../approve`, `POST .../reject` |
| Pricing | `/pricing` | Reglas de spread | `GET /admin/pricing`, `PUT /admin/pricing/rules`, `DELETE /admin/pricing/rules/:id` |
| Rails | `/rails` | Instrucciones de depósito por moneda | `GET /admin/rails`, `PUT /admin/rails/:currency` |
| Orquestador | `/orchestrator` | Cola Vita: payin, depósito, swap, USDT, payout. Acreditar a mano | `GET /admin/vita`, `POST /admin/vita/payins/:id/accredit`, `POST /admin/vita/wallets/:id/swap` |
| Risk | `/risk` | Banderas abiertas | `GET /admin/risk/flags`, `POST /admin/risk/flags/:id` |
| Settings | `/settings` | Pausa de retiros, mantenimiento, otros interruptores | `GET /admin/settings`, `PUT /admin/settings/:key` |
| Audit | `/audit` | Quién hizo qué | `GET /admin/audit` |

Sesión del operador:

- `POST /admin/auth/login`
- `GET /admin/auth/me`
- `POST /admin/auth/logout`
- `GET /admin/meta`
- `POST /admin/ledger/adjustments`
- `POST /admin/tx/withdrawals/:id/approve`, `reject`, `retry`
- `GET /admin/admins`, `POST /admin/admins`, `POST /admin/admins/:id/disabled`

## Billetera de la persona

La app de `apps/web` usa las mismas reglas de libro, por las rutas públicas.

| Paso de la persona | Ruta |
| --- | --- |
| Alta e ingreso por Telegram, recuperación, 2FA | `/auth/signup/telegram/start`, `/auth/signup/telegram/verify`, `/auth/login/telegram/send`, `/auth/login/telegram/verify`, `/auth/2fa/verify`, `/auth/recover` |
| Perfil y seguridad | `/me`, `/security`, `/security/totp/setup`, `/security/telegram/link/start` |
| Cuentas, saldos, historial, dirección de depósito | `/accounts`, `/accounts/:id/balances`, `/accounts/:id/activity`, `/accounts/:id/deposit-address` |
| Cambio | `POST /quotes`, `POST /conversions` |
| Retiro cripto | `POST /withdrawals/preview`, `POST /withdrawals` |
| Pesos | `GET /cash/instructions`, `POST /cash/deposits`, `POST /cash/withdrawals`, `/beneficiaries` |
| Precios | `GET /prices` |

## Cómo se propone usarlas juntas

1. La persona abre un link, transfiere con comprobante, cambia o pide un retiro. Eso entra por la API pública o por `/orchestrator` (`payins`, `deposits`, `swaps`, `usdt/addresses`, `payouts/crypto`, `payouts/pesos`).
2. El asiento queda pendiente. El saldo no se mueve solo.
3. En Orquestador, el operador acredita con `POST /admin/vita/payins/:id/accredit` o cierra el payout. Un retiro cripto grande pasa por `POST /admin/tx/withdrawals/:id/approve`.
4. El historial de la persona lee `/accounts/:id/activity` y ve el mismo movimiento que el escritorio vio en la cola.

Vita es la capa de pantallas. La custodia y la liquidación siguen en la wallet de abajo. La API de arriba es la que las dos pantallas comparten.
