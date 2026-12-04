# Halley

Custodial multi-chain wallet (USDT · TRX · SOL · BNB · USD · EUR · ARS). Built from the Claude Design
prototype `Halley Wallet v7` and the hand-off spec — both kept in [`docs/`](docs/).

- **What it is:** [`docs/OVERVIEW.md`](docs/OVERVIEW.md) — the product, for people who don't need the code.
- **Run it:** [`QUICKSTART.md`](QUICKSTART.md) — one Docker command, the developer setup, testnet, or mainnet.
- **Deploy live:** [`docs/DEPLOY.md`](docs/DEPLOY.md) — Cloudflare Pages (wallet) + Docker mainnet stack.
- **Brand:** [`brand/halley-premium/`](brand/halley-premium/) — Halley Premium 1.0 (tokens wired into `packages/ui`).
- **Spec (source of truth):** [`docs/HALLEY-SPEC.md`](docs/HALLEY-SPEC.md)
- **Send it to someone:** `corepack pnpm package` → a clean zip next to this folder (no `node_modules`,
  no `.env` files, no signer keys).

## What is in the box

| Path | What | Status |
|---|---|---|
| `apps/web` | User wallet: every screen of the prototype, PWA, in-browser mock backend + HTTP client | Done for v1 scope |
| `apps/admin` | Operator console: dashboard, custody, users, transactions, approvals, pricing, rails, risk, settings, audit | Done (rails = instructions only until the bank integration) |
| `apps/api` | NestJS + Prisma + Redis + BullMQ. User API (spec §5), admin API (§8), chain workers, solvency monitor | Done for mock + real chains; see "Not built yet" |
| `apps/signer` | Isolated signing service: holds the HD seed, derives addresses, verifies every transaction against its stated intent, enforces outflow caps | Done (file-based key; KMS/HSM is the production swap) |
| `apps/extension` | MV3 popup wrapper around the wallet build | Done; needs PNG icons for the store |
| `packages/shared` | Validators, address checks, money, quote math, ledger rules, networks, DTOs | Done |
| `packages/ui` | Design tokens + primitives from the prototype | Done |
| `packages/db` | Prisma schema, migrations, seed | Done |

Tests: `corepack pnpm test` — shared 38 · wallet mock 22 · signer 16 · API + admin e2e 36 (the API suite
needs Postgres + Redis up and uses its own `halley_test` database).

## Modes

`MODE` in `apps/api/.env*` (and `apps/signer/.env`) decides what is real:

| | mock | testnet | mainnet |
|---|---|---|---|
| Chains | simulated | Tron Nile · Solana devnet · BNB testnet | Tron · Solana · BNB Chain |
| Keys | none | `apps/signer` | `apps/signer` (needs `MAINNET_ACK`) |
| Prices | deterministic mock market | live median (Kraken, OKX, Coinbase, CoinGecko; ECB + MEP for fiat), ≥1 source | same, ≥2 agreeing sources |
| New users | demo balances | empty | empty |
| Cash rails, wallet import | simulated | **off** | **off** |
| Withdrawal limits | effectively none | tiered, auto-approve ≤ $250 | same + solvency auto-pause |

A database belongs to one mode: the API writes the mode into it on first boot and refuses to start
against a database from another mode, so demo money can never become withdrawable.

## How money moves on real chains

- **Deposit addresses** are derived per (account, chain) from a global HD index — `m/44'/coin'/0'/0/i`
  (Solana: `m/44'/501'/0'/i'`). A watcher credits confirmed deposits to the ledger (idempotent per
  transaction), then sweeps them to the hot wallet, topping up gas from the hot wallet when a token
  needs it. Tron and Solana are watched through confirmed per-address history; BNB Chain through
  confirmed balance deltas (public BSC nodes throttle log queries, and coin arriving via a contract
  never appears as a plain transaction). Minimum deposits apply (`MIN_DEPOSIT` in `packages/shared`).
- **Withdrawals** reserve the user's funds in the ledger immediately, wait for an operator when they
  are above the auto-approve limit, and then run: hot wallet → fresh one-time address → recipient →
  leftover gas swept back. Every transaction id is persisted *before* it is broadcast, so a crash can
  never pay twice. A failed leg refunds the user and raises a flag in the console.
- **The signer** treats the API as untrusted. Deposit keys may only pay the hot wallet; the hot wallet
  may only pay Halley-derived addresses; one-time keys are the only way out of custody and are capped
  per transaction and per rolling 24 h (`SIGNER_MAX_PER_TX`, `SIGNER_MAX_DAILY`). It rebuilds or decodes
  each transaction and refuses anything that does not match the declared recipient, asset and amount,
  carries an unknown instruction, or overpays fees. It keeps its own append-only journal.
- **Solvency monitor** compares, per asset, what users are owed with hot wallets + unswept deposits +
  transfers in flight, every minute. On mainnet a shortfall pauses withdrawals. Note that instant
  conversions move liabilities between assets without moving coin — the operator has to keep each
  hot wallet stocked (the dashboard shows exactly where it is short).

## What was verified, and what was not

Verified by tests or by hand: the full mock stack end to end (wallet UI, API, console, approvals);
signer derivation against the public BIP-39 vectors on all three chains; signer refusal of tampered,
mismatched, over-cap and fee-draining transactions; live testnet reads on all three chains through
the adapters (address derivation, balances, gas pricing, deposit scanning); the API in testnet mode
with live prices, signer-derived deposit addresses and the deposit/solvency jobs running clean.

**Not verified:** an actual broadcast on any chain. The Solana devnet faucet was dry and the Tron/BNB
faucets need a human. After funding the hot wallets, run `corepack pnpm testnet:check:send` (Solana
round trip) and then a small deposit → swap → withdrawal through the wallet on each chain before
trusting it with anything. Expect to tune gas constants (`TOKEN_GAS_TRX`, `TOKEN_GAS`) from what you see.

## Before mainnet

`MODE=mainnet` boots only with `MAINNET_ACK` set in both the API and the signer. That flag is a
speed bump, not a safety case. Still open, in rough priority order:

1. **Keys.** The signer reads a mnemonic from a file. Production needs KMS/HSM-held roots, the signer
   on a private subnet with mTLS instead of a shared token, and a cold wallet with a multisig ceremony.
   Hot wallets should hold only what a day of withdrawals needs.
2. **Testnet soak.** See above — nothing has been broadcast yet.
3. **Risk.** Withdrawals are checked against limits and an approval threshold only: no address
   screening (Chainalysis/TRM), no velocity rules, no KYC provider. Sensitive user actions have no
   step-up re-authentication yet (spec §6.7 `X-Reauth`).
4. **Gas accounting.** Network fees are paid by the hot wallet but not yet posted to `EXPENSE_GAS`
   in the ledger, so revenue reporting overstates margin by the gas spent.
5. **Treasury.** Conversions are filled from house inventory with no hedging; someone has to own that book.
6. **Ops.** Alerting/paging, backups, DR drills, pen test, dependency + secret scanning in CI.
7. **Legal.** Custodial/VASP licensing per jurisdiction, KYC/AML program, Travel Rule (spec §11).

## Not built yet

- **ARS rail** is [Vita Orchestrator](docs/VITA.md) (`https://pumatex.hardallow.online`): CVU payin,
  accreditation, hold until 50,000 ARS, swap to USDT on TRC20, external-wallet rotation with a
  USD 2,500 monthly cap. USD and EUR still use MockRail and only settle in mock mode.
- **Telegram bot** (`apps/bot`): the API already has link codes, login challenges and Telegram 2FA;
  in mock mode any 6 digits pass. On real networks Telegram sign-up/login must stay disabled until
  the bot exists. Needed: a bot token from @BotFather, the bot's username, and either a public HTTPS
  URL for the webhook or permission to run it in long-polling mode.
- **Wallet import** on real chains (scan + sweep from a user-supplied secret in an isolated worker).
- `apps/workers` as a separate deployable: the processors already run standalone via
  `corepack pnpm --filter @halley/api start:worker` with `RUN_WORKERS=false` on the API.
- Playwright E2E, Terraform/k8s, cold-transfer flow in the console.

## Decisions taken where the spec left a gap

1. **Login handle** (spec §5.1 note, Appendix C): a 6–20 char username is chosen at password sign-up and
   asked for at login; Telegram login asks for the Telegram username.
2. **Recovery code "view"**: only a hash is stored (§6.7), so Settings offers "Generate a new code"
   (shown once) instead of showing the old one. A keyed lookup (`User.recoveryLookup`) lets
   `/auth/recover` find the account from the code alone; argon2id still verifies it.
3. **Change password** returns to Settings and signs out other devices; it does not rotate the recovery code.
4. **Imports** are two-step as in §5.4: "Scan wallet" → found balances → "Sweep into Halley".
5. **API additions:** `GET /config`, `POST /withdrawals/preview`, `GET /withdrawals/:id`, `GET /prices`,
   `POST /auth/2fa/resend`, `POST /stream/ticket`; `userHandle` on password signup; USD values instead
   of server-formatted display strings.
6. **Ledger:** `TREASURY:{asset}` takes the other side of conversions so journals net to zero per asset;
   manual adjustments post against `SUSPENSE`.
7. **Forms** use zod + a draft store instead of react-hook-form, so drafts survive Send → Confirm → Done.
8. **Assets are bundled** (fonts, coin logos, flags) for offline PWA use and the extension CSP.
9. **Auto-lock** is real: 5 minutes without input logs out.
10. **HD paths:** index 0 of every role is reserved (hot wallet = `hot/0`); Solana uses hardened-only
    SLIP-0010 paths; USDT is 18 decimals on BNB Chain and 6 elsewhere — the ledger keeps 6.
11. **Dual control:** with a single eligible operator the OWNER may approve their own request, and the
    approval records that it was single-operator. Add a second operator to get real four-eyes.
