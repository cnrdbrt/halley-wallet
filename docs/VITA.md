# Vita Orchestrator

ARS deposits, the treasury conversion and USDT payouts go through Vita Orchestrator at
`https://pumatex.hardallow.online`. This repository did not contain a Moni client. The previous
stand-in was MockRail, which still settles USD and EUR in mock mode. ARS no longer uses it.

## Flow

1. The user enters an amount and their CUIT. `POST /api/payins` opens a pending payin. Vita assigns
   the collection wallet with the lowest monthly volume that is still under **USD 2,500**. The app
   shows that wallet's CVU and alias.
2. The user transfers ARS. Nothing is credited in Halley until the payin is **accredited**
   (`POST /api/payins/{id}/accredit` from the console, or the same action on the Vita dashboard).
   The API polls `GET /api/payins` and then posts the ledger entry.
3. Each collection wallet holds ARS until it reaches **50,000**. `POST /api/wallets/{id}/swap`
   converts that balance to USDT. Vita sends the USDT to the next external **TRC20** address
   (`external` + `rotation_index` on `GET /api/wallets`).
4. The user can convert ARS to USDT inside Halley at any time (that is a ledger balance). The
   on-chain conversion is the wallet-level swap above. With `VITA_AUTO_SWAP=true` the worker runs
   it about once a minute, and again after an ARS deposit is credited.
5. A user withdrawal of USDT is **TRC20 only**. It is sent to the address the user typed, from
   Halley's one-time outbound address. It is not redirected to Vita's external wallets. Those
   external wallets are the treasury destinations of the swap.

The orchestrator is sized for **20** collection wallets. Halley does not invent wallets: it uses
whatever `GET /api/wallets` returns, and it will not open a payin when every wallet is at the
monthly cap.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `VITA_BASE_URL` | `https://pumatex.hardallow.online` | Orchestrator origin. No API key: the service does not require one. |
| `VITA_ENABLED` | `true` | Off switches ARS back to MockRail and leaves USDT on every configured chain. |
| `VITA_AUTO_SWAP` | `true` | Convert collection wallets that have reached 50,000 ARS. |
| `VITA_POLL_MS` | `15000` | How often a pending payin is checked. |

Tests set `VITA_ENABLED=false` so they never call the live orchestrator.

`GET /config` includes a `vita` object when the integration is on. The web app uses it to ask for
a CUIT, to hide ARS bank withdrawals, and to offer USDT only on TRC20.

## Console

`/rails` reads `GET /admin/vita` and can accredit a payin or swap a wallet (`OWNER` and `OPS`).
Accrediting credits the Halley user only after the poller sees `accredited`. Swapping moves the
whole wallet balance, not one user's amount.

## Code

- `packages/shared/src/vita.ts` — hold, cap, and the lowest-volume picker.
- `apps/api/src/vita/vita.client.ts` — HTTP client for the OpenAPI paths.
- `apps/api/src/vita/vita.service.ts` — payin, accreditation gate, auto-swap.
- `apps/api/src/cash/cash.service.ts` — ARS deposit and the "no CBU payout" rule.
- `apps/web/src/screens/Cash.tsx`, `CashDeposit.tsx`, `Swap.tsx`, `Send.tsx` — the user flow.

The in-browser demo (`VITE_API_MODE=mock`) copies the same screens against a local two-wallet book.
It does not call pumatex. Point the web app at the API (`VITE_API_MODE=http`) to use the live orchestrator.
