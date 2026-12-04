# Halley — Build Handoff for Claude Code

Custodial multi-chain wallet. This document is the single source of truth for building the real product from the prototype `Halley Wallet v7.dc.html`. It is written to be executed top-to-bottom by an engineer or an AI coding agent.

**Read order:** §1 scope → §2 repo layout → §3 domain rules → §4 data model → §5 API → §6 backend services → §7 frontend → §8 admin → §9 Telegram bot → §10 rails → §11 security → §12 milestones → §13 test plan → Appendix (validators, seed data).

---

## 1. Scope

### 1.1 What it is
- Users hold **USDT, TRX, SOL, BNB** and **USD, EUR, ARS** in one account. Halley holds everything in **custody**; user balances are **ledger rows**, never on-chain balances.
- **One balance per asset.** Chain (Tron / Solana / BNB Chain) is chosen only on Send or Receive.
- **Instant conversion** between any two assets (crypto↔crypto, crypto↔cash, cash↔cash) at `oracleMid × (1 − spread)`. **No fees are ever displayed** — spread is the only revenue and it's inside the rate.
- Every outgoing on-chain transfer is sent from a **fresh one-time address**.
- **No email.** Sign up with **password** or **Telegram**; both receive a **16-char recovery code**. Optional 2FA (TOTP or Telegram).
- Cash rails: **ARS** (CBU/CVU/alias + CUIT), **USD** (ACH / domestic wire), **EUR** (SEPA/IBAN). Card rails are shown "Coming soon".
- Multi-account per user (sub-accounts + imported wallets that are **swept into custody**).
- Admin console (desktop) manages custody, ledger, pricing, users, rails, risk, audit.

### 1.2 Platforms
| Surface | Stack | Notes |
|---|---|---|
| `apps/web` user app | React 18 + Vite + TypeScript, PWA (Workbox), 360px design width | Also packaged as browser-extension popup (`apps/extension` = same bundle + manifest v3) |
| `apps/admin` | React + Vite + TypeScript, desktop | RBAC, audit |
| `apps/api` | Node 20, NestJS, Prisma, Postgres 15, Redis 7, BullMQ | REST + WebSocket |
| `apps/workers` | NestJS workers: chain adapters, pricing, sweeper, notifier | Separate deployables |
| `apps/signer` | Isolated signing service, KMS/HSM-backed | Private network only |
| `apps/bot` | grammY Telegram bot | Webhook mode |
| `packages/shared` | zod schemas, types, validators (CBU, CUIT, ABA, IBAN), formatting | Used by web, admin, api |

### 1.3 Out of scope v1
dApp/WalletConnect, NFTs, staking, other EVM chains, more fiat currencies, self-custody export, email login, card rails.

---

## 2. Repository layout (monorepo, pnpm + Turborepo)

```
halley/
  apps/
    web/            # user PWA (port from prototype screens)
    extension/      # MV3 wrapper around web build
    admin/          # operator console
    api/            # NestJS HTTP+WS API
    workers/        # BullMQ processors: chains, pricing, sweeps, notifications
    signer/         # signing microservice (gRPC or HTTP over mTLS)
    bot/            # Telegram bot
  packages/
    shared/         # zod schemas, DTOs, validators, money utils
    ui/             # design tokens + primitives extracted from prototype
    db/             # Prisma schema, migrations, seed
  infra/            # docker-compose (dev), Terraform (prod), k8s manifests
  docs/             # this file, ADRs, runbooks
```

Dev bootstrap: `docker compose up postgres redis` → `pnpm i` → `pnpm db:migrate && pnpm db:seed` → `pnpm dev` (runs api, workers in mock-chain mode, web, admin, bot in polling mode).

Environment: `.env.example` per app. Chain adapters have `MODE=mock|testnet|mainnet`. Mock mode simulates confirmations so the full UX runs locally with no keys.

---

## 3. Domain rules (must hold everywhere)

1. **Ledger is truth.** Every balance change is a balanced double-entry journal. Never `UPDATE balance SET …`.
2. **Solvency invariant:** for each asset, `Σ user ledger balances ≤ Σ custody on-chain (hot+cold) balances`. A worker checks every 60s; drift beyond threshold → `withdrawals_paused=true` + page on-call.
3. **Quotes are locked.** Conversions execute against a `quoteId` created ≤30s earlier. Rate = `mid × (1 − spread_bps/10000)`; spread revenue posted to `revenue:spread:{asset}`.
4. **No fee fields in user-facing API responses.** Rails/gas costs are internal postings only.
5. **One-time outbound addresses** are derived from HD path `m/44'/coin'/1'/0/{nonce}`; status `unused → funded → spent`; never reused.
6. **Deposit addresses** are stable per `(account, chain)`: `m/44'/coin'/0'/0/{accountIndex}`.
7. **Imports sweep.** Secrets touch memory only inside the import worker; never persisted, never logged; job record stores addresses and amounts only.
8. **Auth without email.** Identity = `user.id`. Login factors: password hash and/or Telegram `chat_id`. Recovery code hash is mandatory for every user.
9. **Amounts** are `DECIMAL(38,18)` in DB, `bigint` minor units on chain, and `string` over the wire. Never floats.
10. **Idempotency** on every mutating endpoint via `Idempotency-Key` header stored 24h in Redis.

---

## 4. Data model (Prisma — `packages/db/schema.prisma`)

```prisma
model User {
  id               String   @id @default(uuid())
  authMethod       AuthMethod            // PASSWORD | TELEGRAM
  passwordHash     String?               // argon2id
  telegramChatId   String?  @unique
  telegramUsername String?
  recoveryCodeHash String                // argon2id of 16-char code, rotated on use
  twofaMethod      TwofaMethod?          // TOTP | TELEGRAM | null
  totpSecretEnc    Bytes?                // KMS-encrypted
  kycTier          Int      @default(0)
  status           UserStatus @default(ACTIVE)   // ACTIVE | FROZEN | CLOSED
  displayCurrency  String   @default("USD")
  theme            String   @default("dark")
  accent           String   @default("orange")
  hideBalances     Boolean  @default(false)
  hiddenAssets     String[] @default([])
  assetSort        String   @default("value")
  createdAt        DateTime @default(now())
  accounts         Account[]
  sessions         Session[]
  beneficiaries    Beneficiary[]
}

model Account {                      // "Main", "Savings", imported wallets
  id        String @id @default(uuid())
  userId    String
  index     Int                     // HD accountIndex, unique per user
  name      String
  kind      AccountKind             // MAIN | SUB | IMPORTED
  createdAt DateTime @default(now())
  @@unique([userId, index])
}

model Asset  { symbol String @id; name String; decimals Int; kind AssetKind /* CRYPTO | FIAT */; priceSource String? ; logo String? }
model Chain  { id String @id; name String; standard String; confirmations Int; coinType Int; explorerTx String }
model AssetChain { asset String; chain String; contract String?; @@id([asset, chain]) }

// ---- Ledger ----
model LedgerAccount { id String @id; asset String; kind LedgerKind; ownerId String?  // USER | CUSTODY_HOT | CUSTODY_COLD | PENDING_WITHDRAWAL | REVENUE_SPREAD | EXPENSE_GAS | PSP | SUSPENSE
  @@unique([kind, asset, ownerId]) }
model Journal  { id String @id @default(uuid()); type JournalType; refId String?; idempotencyKey String? @unique; actor String; note String?; createdAt DateTime @default(now()); postings Posting[] }
model Posting  { id String @id @default(uuid()); journalId String; ledgerAccountId String; amount Decimal @db.Decimal(38,18) /* +credit / −debit */ ; @@index([ledgerAccountId]) }
model Balance  { ledgerAccountId String @id; amount Decimal @db.Decimal(38,18); version Int }   // materialised, updated in same tx

// ---- Chain ----
model DepositAddress  { id String @id; accountId String; chain String; address String @unique; hdIndex Int }
model OutboundAddress { id String @id; chain String; address String @unique; hdIndex Int; status OutboundStatus /* UNUSED|FUNDED|SPENT */; withdrawalId String? }
model Deposit    { id String @id; accountId String; asset String; chain String; address String; txid String; amount Decimal; confirmations Int; status DepositStatus /* DETECTED|CONFIRMED|CREDITED|SWEPT */; createdAt DateTime }
model Withdrawal { id String @id; accountId String; asset String; chain String; toAddress String; amount Decimal; fromAddress String?; txid String?; status WithdrawalStatus /* REQUESTED|RISK_CHECKED|APPROVED|ADDRESS_ASSIGNED|GAS_FUNDED|BROADCAST|CONFIRMED|FAILED|REFUNDED */; riskScore Int?; approvedBy String?; createdAt DateTime; updatedAt DateTime }
model Conversion { id String @id; accountId String; fromAsset String; toAsset String; amountIn Decimal; amountOut Decimal; rate Decimal; spreadBps Int; quoteId String; createdAt DateTime }
model Quote      { id String @id; userId String; fromAsset String; toAsset String; amountIn Decimal; rate Decimal; spreadBps Int; expiresAt DateTime; usedAt DateTime? }
model SpreadRule { id String @id; pair String /* "SOL/USDT" or "*" */; operation String /* CONVERT|SEND|CASH */; tier Int; bps Int; updatedBy String; updatedAt DateTime }
model Import     { id String @id; userId String; accountId String?; kind ImportKind /* MNEMONIC|PRIVATE_KEY */; status ImportStatus /* SCANNED|CONFIRMED|SWEEPING|CREDITED|FAILED */; found Json; createdAt DateTime }

// ---- Fiat ----
model FiatTransfer { id String @id; accountId String; currency String; direction Direction /* IN|OUT */; rail String /* AR_TRANSFER|US_ACH|US_WIRE|EU_SEPA */; amount Decimal; reference String @unique; beneficiaryId String?; pspId String?; status FiatStatus /* PENDING|MATCHED|SETTLED|RETURNED|FAILED */; createdAt DateTime }
model Beneficiary  { id String @id; userId String; currency String; rail String; holderName String; details Json /* see §10 */; verified Boolean @default(false); createdAt DateTime }
model DepositInstruction { currency String @id; rail String; details Json }      // operator's receiving accounts (§10)

// ---- Auth ----
model Session      { id String @id; userId String; refreshHash String; deviceLabel String?; ip String?; createdAt DateTime; expiresAt DateTime; revokedAt DateTime? }
model TelegramLink { code String @id; userId String?; purpose String /* SIGNUP|LINK_2FA */; expiresAt DateTime; chatId String? }
model OtpCode      { id String @id; userId String; purpose OtpPurpose /* LOGIN|TWOFA|LINK|SENSITIVE */; codeHash String; expiresAt DateTime; attempts Int @default(0) }

// ---- Admin ----
model AdminUser { id String @id; email String @unique; passwordHash String; role AdminRole /* OWNER|OPS|SUPPORT|COMPLIANCE|READONLY */; totpSecretEnc Bytes }
model AuditLog  { id String @id; adminId String?; action String; target String?; before Json?; after Json?; ip String?; createdAt DateTime }
model Approval  { id String @id; action String; payload Json; requestedBy String; approvedBy String?; status String; createdAt DateTime }
model RiskFlag  { id String @id; userId String?; refType String; refId String; rule String; score Int; status String; createdAt DateTime }
```

Ledger account naming: `USER:{accountId}:{asset}`, `CUSTODY_HOT:{chain}:{asset}`, `CUSTODY_COLD:{chain}:{asset}`, `PENDING_WITHDRAWAL:{asset}`, `REVENUE_SPREAD:{asset}`, `EXPENSE_GAS:{chain}`, `PSP:{currency}`, `SUSPENSE:{currency}`.

---

## 5. API (`apps/api`) — REST + WS, all JSON, amounts as strings

Auth: `Authorization: Bearer <accessJWT>` (15 min) + `refresh` cookie (30 d, rotating). Errors: `{error:{code, message, field?}}`.

### 5.1 Auth
```
POST /auth/signup/password        {password}                   → {access, refresh, recoveryCode}
POST /auth/signup/telegram/start                                → {linkCode, deepLink}      // deepLink = https://t.me/HalleyAuthBot?start=<linkCode>
POST /auth/signup/telegram/verify {linkCode, code}              → {access, refresh, recoveryCode}
POST /auth/login/password         {userHandle?, password}       → {access, refresh} | {twofaRequired:true, challengeId}
POST /auth/login/telegram/send    {telegramUsername}            → {challengeId}
POST /auth/login/telegram/verify  {challengeId, code}           → {access, refresh}
POST /auth/2fa/verify             {challengeId, code}           → {access, refresh}
POST /auth/recover                {recoveryCode}                → {resetToken}
POST /auth/recover/password       {resetToken, password}        → {access, refresh, recoveryCode}  // new code, old invalid
POST /auth/refresh · POST /auth/logout
```
> Prototype note: login has no username field; production needs a handle. Use `userHandle` = the recovery code's first 4 chars + user-chosen nickname **or** simply the Telegram username. Decide in Phase 0 (recommended: 6–20 char nickname chosen at signup, unique, shown under the account chip).

### 5.2 Profile & security
```
GET  /me · PATCH /me {displayCurrency, theme, accent, hideBalances, hiddenAssets, assetSort}
GET  /security                                 → {authMethod, twofaMethod, telegramLinked, sessions[]}
POST /security/password           {current?, password}                 // re-auth required
POST /security/recovery/regenerate                                     → {recoveryCode}     // re-auth + 2FA
POST /security/totp/setup → {secret, otpauthUrl} · POST /security/totp/enable {code} · DELETE /security/2fa {code}
POST /security/telegram/link/start → {linkCode, deepLink} · POST /security/telegram/link/verify {linkCode, code}
DELETE /security/sessions/:id
```

### 5.3 Accounts, balances, activity
```
GET  /accounts                     → [{id, name, kind, totalDisplay}]
POST /accounts {name}              → sub-account
PATCH /accounts/:id {name}
GET  /accounts/:id/balances        → [{asset, kind, amount, price, change24h, valueDisplay}]  (fiat included)
GET  /accounts/:id/activity?cursor → [{id, type, title, sub, amount, asset, direction, status, ts, detail:{…}}]
GET  /activity/:id                 → full detail incl. network, to/from addresses, txid, explorerUrl, rail, reference, rate
GET  /accounts/:id/deposit-address?asset=USDT&chain=tron → {address, chain, standard, note}
GET  /assets/:symbol/stats         → {price, change24h, change7d, range24h, marketCap, sparkline7d[], chains[]}
```

### 5.4 Imports (sweep)
```
POST /imports/preview  {kind: MNEMONIC|PRIVATE_KEY, secret, name}  → {importId, found:[{chain, address, asset, amount}]}
POST /imports/:id/confirm                                           → {accountId}
```
`secret` accepted only over TLS, excluded from all logs (Nest interceptor strips body), request body max 4 KB.

### 5.5 Conversions (swap crypto↔crypto↔fiat)
```
POST /quotes      {accountId, fromAsset, toAsset, amountIn}  → {quoteId, rate, amountOut, expiresAt}
POST /conversions {quoteId}                                  → {conversionId, activityId}
```

### 5.6 On-chain send / receive
```
POST /withdrawals {accountId, asset, chain, toAddress, amount}  → {id, status, fromAddress /* one-time */, etaText}
GET  /withdrawals/:id
```
Address validation server-side per chain (Tron base58check `T…` 34 chars; Solana base58 32–44 & on-curve check; BNB `0x`+40 hex with EIP-55 tolerance).

### 5.7 Cash (fiat rails)
```
GET  /cash/instructions?currency=ARS&amount=…   → {rail, fields:[{label,value}], reference, timing, minAmount}
POST /cash/deposits   {accountId, currency, amount}            → {fiatTransferId, reference}   // user declares "I've made the transfer"
GET  /beneficiaries?currency= · POST /beneficiaries {currency, rail, holderName, details} · DELETE /beneficiaries/:id
POST /cash/withdrawals {accountId, currency, amount, beneficiaryId | beneficiary:{…}, save:boolean} → {fiatTransferId, status, etaText}
```
Beneficiary `details` schema per rail in §10.

### 5.8 Realtime
`WS /stream` (auth via ticket) → events `balance.updated`, `activity.created`, `withdrawal.status`, `fiat.status`, `price.tick`.

### 5.9 Admin API
`/admin/*` mirrors §8 modules; every mutation goes through `AuditInterceptor`; sensitive ones through `ApprovalService` (dual control).

---

## 6. Backend services

### 6.1 LedgerService (`apps/api/src/ledger`)
- `post(journal: {type, refId, idempotencyKey, actor, postings:[{account, amount}]})` in a single Postgres transaction with `SELECT … FOR UPDATE` on affected `Balance` rows; rejects if Σ postings ≠ 0 or any `USER:*` balance would go negative.
- Helpers: `creditDeposit`, `reserveWithdrawal`, `settleWithdrawal`, `refundWithdrawal`, `convert`, `fiatIn`, `fiatOut`, `sweepImport`.
- Nightly `reconcile` job rebuilds balances from postings and diffs.

### 6.2 PricingService (`apps/workers/pricing`)
- Sources: Binance + Coinbase + Kraken (crypto/USD), ECB + open.er-api (USD/EUR), BCRA "dólar oficial/MEP" feed or Bluelytics (USD/ARS — **decide which ARS rate is used; default MEP**). Median of sources; publish `price.tick` to Redis every 5s; mark stale after 60s.
- `quote(from, to, amountIn, tier)`: `mid = price(from)/price(to)`; `spread = SpreadRule(pair||"*", op, tier)`; `rate = mid × (1 − bps/1e4)`; store `Quote` 30s.
- `stats(symbol)`: 24h/7d changes and sparkline from stored ticks.

### 6.3 Chain adapters (`apps/workers/chains/{tron,solana,bnb}`)
Interface:
```ts
interface ChainAdapter {
  chain: 'tron'|'sol'|'bnb';
  deriveDepositAddress(accountIndex:number): Address;          // via signer.derive (xpub-only in workers)
  deriveOutboundAddress(nonce:number): Address;
  watchDeposits(cursor): AsyncIterable<DepositEvent>;          // native + token transfers to known addresses
  getBalance(address, asset): Promise<bigint>;
  buildTransfer(from, to, asset, amount): UnsignedTx;
  estimateFee(tx): Promise<bigint>;
  fundGas(address, amount): Promise<txid>;                     // from hot wallet
  broadcast(signed): Promise<txid>;
  getStatus(txid): Promise<{confirmations, success}>;
  sweep(address, asset, toHot): Promise<txid>;
  scanFromSecret(secret): Promise<{address, asset, amount}[]>; // import preview (runs in import worker only)
  sweepFromSecret(secret, targets): Promise<txid[]>;
  validateAddress(addr): boolean;
  explorerTx(txid): string;
}
```
Libraries: TronWeb (TRC-20 USDT `TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t`), @solana/web3.js + spl-token (USDT mint `Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB`), viem (BEP-20 USDT `0x55d398326f99059fF775485246999027B3197955`). Confirmations: Tron 19, Solana finalized, BNB 15.

Workers (BullMQ queues): `deposits:{chain}`, `sweeps`, `withdrawals`, `gas`, `imports`, `pricing`, `solvency`, `notify`.

### 6.4 Withdrawal state machine (`apps/workers/withdrawals`)
```
REQUESTED → RISK_CHECKED (limits, velocity, address screening) → APPROVED (auto < threshold | admin) 
→ ADDRESS_ASSIGNED (OutboundAddress UNUSED→FUNDED) → GAS_FUNDED (hot → address: amount + fee) 
→ BROADCAST (signer signs transfer from one-time address) → CONFIRMED (ledger PENDING→CUSTODY_HOT outflow, address SPENT, notify) 
| FAILED → REFUNDED (ledger PENDING→USER)
```
Ledger at REQUESTED: `USER −amount`, `PENDING_WITHDRAWAL +amount`. Gas posted `CUSTODY_HOT → EXPENSE_GAS`. Spread on sends (if configured) posted at CONFIRMED.

### 6.5 Import worker
Runs in its own process with no DB write access to secrets. Flow: receive secret → derive (BIP39/BIP44 for Tron 195, Solana 501 incl. Phantom path `m/44'/501'/0'/0'`, BNB 60; raw key detection) → `scanFromSecret` → persist `Import{found}` → wait for confirm → `fundGas` where needed → `sweepFromSecret` → credit via `LedgerService.sweepImport` → zero buffers → done.

### 6.6 SignerService (`apps/signer`)
- Holds HD roots in KMS/HSM; exposes `derivePublic(path)`, `sign(path, payloadHash, policyContext)` over mTLS only from workers.
- Policy checks before signing: destination ∈ approved withdrawal, amount matches, address status FUNDED, daily hot outflow cap, chain-specific sanity.
- Cold wallets: multi-sig (Tron multisig / Solana Squads / BNB Safe) with 2-of-3 hardware signers; hot ≤ 10% of AUC; sweep excess nightly.

### 6.7 AuthService
- Argon2id (m=64MB, t=3, p=1). Recovery code: 16 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, shown once, stored as Argon2id hash; single use → rotates.
- Telegram: `linkCode` 8 chars/10 min; bot binds `chatId`; login/2FA codes 6 digits, 5 min, 5 attempts, per-user + per-IP rate limits.
- TOTP: otplib, 30s, ±1 window, secret KMS-encrypted; 8 one-time backup codes optional.
- Sensitive actions require `X-Reauth` step-up token (≤5 min old).

### 6.8 NotificationService
Telegram DM (if linked), Web Push (PWA), in-app feed. Events: deposit credited, withdrawal confirmed/failed, fiat matched/settled/returned, new login, 2FA change.

### 6.9 RiskService
Rules: tier limits (daily/monthly per currency), velocity (n withdrawals/hour), first-time destination cooling (optional), address screening via Chainalysis/TRM API, mismatch holder-name vs KYC name for fiat. Output score → auto/manual.

---

## 7. Frontend — `apps/web` (port of the prototype)

### 7.1 Design tokens (`packages/ui`)
Font Manrope (400–800), `font-feature-settings:'tnum'`. Themes (CSS vars on `[data-theme]`):
dark `--bg #0b0c0f --panel #14161b --panel2 #1b1e25 --line #262a33 --fg #f2f3f5 --mute #8f94a0 --up #3ddc84 --down #ff4d4f --warn #ffb020`;
light `--bg #f4f4f1 --panel #ffffff --panel2 #eeeee9 --line #e1e2dd --fg #0e0f12 --mute #61666f --up #13944f --down #d8302f --warn #b26a00`.
Accents `orange #ff5c1a/ink #0b0c0f`, `blue #3b7cff/#fff`, `green #22c55e/#0b0c0f`, `violet #8b5cf6/#fff`, `gold #f5b90b/#0b0c0f` set `--acc/--accInk`. Radii 10–12px, buttons 44–48px, popup frame 360×600, min tap 44px.

### 7.2 Routes ↔ prototype screens
| Route | Prototype block | Data |
|---|---|---|
| `/welcome` | ONBOARD | — |
| `/signup` `/signup/password` `/signup/telegram` `/signup/recovery` | SIGNUP, SET PASSWORD, TELEGRAM LINK, RECOVERY CODE | §5.1 |
| `/login` `/login/otp` `/recover` | LOG IN, OTP, RECOVER | §5.1 |
| `/` | HOME (+ Accounts sheet) | balances, activity, `/me` prefs |
| `/asset/:symbol` | ASSET DETAIL | `/assets/:symbol/stats` |
| `/activity/:id` | TX DETAIL | `/activity/:id` |
| `/manage` | MANAGE ASSETS | `PATCH /me {hiddenAssets, assetSort}` |
| `/accounts/new` | ADD ACCOUNT | `/accounts`, `/imports/*` |
| `/send` `/send/confirm` `/send/done` | SEND, CONFIRM, DONE | `/withdrawals` |
| `/receive` | RECEIVE | `/deposit-address` |
| `/swap` (+ picker sheet) | SWAP, ASSET PICKER | `/quotes`, `/conversions` |
| `/cash` `/cash/deposit` `/cash/confirm` | CASH, DEPOSIT DETAILS, WITHDRAW CONFIRM | §5.7 |
| `/settings` `/settings/2fa` `/settings/recovery` | SETTINGS, 2FA, RECOVERY (settings mode) | §5.2 |

State: TanStack Query for server state, Zustand for UI (theme, sheet open, form drafts). Forms: react-hook-form + zod schemas from `packages/shared`. Money display: `Intl.NumberFormat`; ARS with 0 decimals. Hidden-balances renders `••••`.

### 7.3 Behaviours to preserve
- Asset list: sort `value | valueAsc | default`; hidden assets excluded from list but included in total.
- Send: asset segmented → network segmented (only chains of that asset) → address input placeholder per chain → amount + Max → Review → Confirm shows one-time from-address → Done shows it again.
- Swap: picker sheet with Crypto and Cash groups; CTA text `Buy X` / `Sell X for Y` / `Swap`; quote refresh every 10s, execute with `quoteId`.
- Cash Deposit: rail card (card rail disabled "Coming soon") → instructions screen with copy-per-row and mandatory reference → "I've made the transfer" creates PENDING transfer.
- Cash Withdraw: per-currency form (§10), inline validation on Review, confirm screen masks account numbers, save-beneficiary checkbox.
- Activity row → detail: date/time, account, network·standard, to/from, method, rate, txid + explorer button, reference.
- Settings: rename inline, sign-in method, switch/add/import, theme, accent, display currency, assets shown & order, hide balances, 2FA, recovery code view/regenerate, change password or linked Telegram, auto-lock, log out.

### 7.4 PWA / extension
`manifest.webmanifest` (standalone, 360 min width), service worker caches shell + logos/flags; `apps/extension/manifest.json` (MV3, `action.default_popup=index.html`, 360×600). Same build.

---

## 8. Admin — `apps/admin`

Modules → routes → key API:
1. **Dashboard** `/` — AUC per asset (ledger vs on-chain), solvency status, hot/cold split, pending withdrawals count, 24h volume, spread revenue, gas reserves, oracle health. `GET /admin/metrics`.
2. **Custody** `/custody/:chain` — hot/cold balances, address pools, sweep queue; actions `POST /admin/custody/:chain/sweep`, `/gas/topup`, `/cold-transfer` (approval), `/addresses/generate`.
3. **Users** `/users/:id` — profile, accounts, balances, addresses, activity, auth method, Telegram, 2FA, sessions, KYC; actions freeze/unfreeze, force-logout, reset 2FA (approval), reset recovery (approval), manual ledger adjustment (approval + note).
4. **Transactions** `/tx` — tabs Deposits / Withdrawals / Conversions / Fiat / Imports; approve/reject withdrawals; retry/cancel; explorer links; one-time address shown.
5. **Pricing** `/pricing` — source status, spread rules CRUD (pair × operation × tier), effective-rate preview, history.
6. **Rails** `/rails` — deposit instructions per currency (the receiving accounts shown to users), PSP status, unmatched incoming transfers → match to reference, payout batches, returns.
7. **Risk** `/risk` — flags, limits per tier, screening results, cases.
8. **Settings** `/settings` — admin users & roles, Telegram bot config, TOTP issuer, code TTLs, feature flags (`cardRails=false`), maintenance mode, `withdrawals_paused`.
9. **Audit** `/audit` — searchable log.

Admin auth: email + password + mandatory TOTP; IP allow-list; every route behind `RolesGuard`.

---

## 9. Telegram bot — `apps/bot`

- `/start <linkCode>` → validates `TelegramLink` → binds `chatId` → replies with 6-digit verification code (stored as `OtpCode{purpose:LINK}`).
- Plain-text 8-char link code also accepted.
- On API request `POST /auth/login/telegram/send` → bot DMs a 6-digit login code. Same for 2FA and sensitive-action codes.
- `/unlink` → requires confirmation in app.
- Never sends balances/addresses. Webhook with secret token; per-chat rate limit 5 msgs/min; codes never logged.

---

## 10. Cash rails — field specs & validation (implemented in `packages/shared/rails.ts`)

All validators below exist in the prototype and must be ported 1:1.

### 10.1 ARS — `AR_TRANSFER` (CVU, via Vita Orchestrator at `https://pumatex.hardallow.online`)

Payins are created with `POST /api/payins` (`cuit`, `amount_ars`, `reference`). The orchestrator assigns the collection wallet with the lowest monthly volume under a USD 2,500 cap (up to 20 wallets). The user transfers to that wallet's CVU. The ledger credits only after `POST /api/payins/{id}/accredit` (operator) and the poller sees `accredited`. When a wallet's ARS balance reaches 50,000, `POST /api/wallets/{id}/swap` converts it to USDT and Vita sends that USDT to the next external TRC20 address. User USDT withdrawals are TRC20 only. Pesos are not paid back out over CBU. See `docs/VITA.md`.

### 10.1a ARS field checks (CBU/CVU/Alias — still used if a bank payout rail is added later)
Withdraw form:
- `destinationType`: `CBU_CVU | ALIAS`
- `cbu`: exactly 22 digits; **check digits** — block1 = digits 1–8 (bank 3 + branch 4 + check), weights `[7,1,3,9,7,1,3]`; block2 = digits 9–22 (account 13 + check), weights `[3,9,7,1,3,9,7,1,3,9,7,1,3]`; check = `(10 − Σ mod 10) mod 10`. CVU shares the format (bank code `000`).
- `alias`: 6–20 chars `[a-zA-Z0-9.-]`.
- `cuit`: 11 digits, mod-11 with weights `[5,4,3,2,7,6,5,4,3,2]` (11→0, 10→9). Display `XX-XXXXXXXX-X`.
- `holderName`: required. PSP must return holder for CBU/alias lookup; compare to KYC name; mismatch → block.
Deposit instructions come from the Vita wallet assigned to the payin (CVU, alias, holder) plus the reference (`HAL-{accountId}-{6}`) in the transfer concept. Min ARS 1,000. The balance stays pending until Vita accredits it.

### 10.2 USD — `US_ACH` / `US_WIRE` (via PSP e.g. Bridge, Modern Treasury, Increase)
Withdraw form:
- `type`: `ACH | WIRE`
- `routingNumber`: 9 digits, ABA checksum `3(d1+d4+d7)+7(d2+d5+d8)+(d3+d6+d9) ≡ 0 mod 10`; show bank name from FedACH directory lookup.
- `accountNumber`: 4–17 digits.
- `accountType` (ACH): `CHECKING | SAVINGS`.
- `bankName` (WIRE): required. Domestic only in v1 (no SWIFT).
- `holderName`: required; must match KYC.
Deposit instructions: beneficiary, bank, routing (ACH & wire), account, type, bank address, reference in memo. Min $10. Timing: ACH 1–3 business days, wire same day.

### 10.3 EUR — `EU_SEPA` (via PSP e.g. Modulr, Railsr, Swan)
Withdraw form:
- `iban`: strip spaces, uppercase, `^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$`, **mod-97 == 1**; country must be SEPA; display grouped by 4.
- `bic` optional: `^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$`.
- `holderName`: required.
Deposit instructions: beneficiary, IBAN, BIC, bank, reference. Min €10. Timing: SEPA Instant seconds, else next business day.

### 10.4 Reconciliation
Incoming transfers arrive via PSP webhook → match on `reference` (fallback: amount + sender name within 3 days) → `FiatTransfer PENDING→MATCHED→SETTLED`, ledger `PSP:{cur} → USER`. Unmatched → `SUSPENSE:{cur}` + admin queue. Returns → reverse posting + notify.

PSP adapters implement:
```ts
interface FiatRail { currency; createDepositInstructions(user); lookupBeneficiary(details) /* holder name */; createPayout(beneficiary, amount, reference); onWebhook(payload) }
```
ARS is reconciled by polling Vita, not by a PSP webhook (§10.1). USD and EUR still use `MockRail`, which auto-settles after 30s in dev, until those providers are contracted.

---

## 11. Security checklist (gates for launch)

- [ ] Keys only in KMS/HSM; signer on private subnet; mTLS; policy checks before every signature.
- [ ] Hot ≤ 10% AUC; nightly excess sweep to cold; cold is 2-of-3 multi-sig.
- [ ] Solvency monitor + auto-pause; on-call paging.
- [ ] Import secrets never persisted/logged; body-stripping interceptor; memory zeroing.
- [ ] Recovery codes hashed, single-use, rotate on use; re-auth for regenerate.
- [ ] Telegram: bound `chatId` only; TTL/attempt limits; user education that the bot never asks for codes.
- [ ] Rate limits (login 5/min/IP, OTP 5 attempts), CAPTCHA on signup, device/session list.
- [ ] Admin: TOTP mandatory, RBAC, IP allow-list, dual approval, immutable audit.
- [ ] CSP, HSTS, SameSite cookies, dependency scanning, secrets scanning in CI.
- [ ] Legal: custodial/VASP registration per jurisdiction (AR: UIF/CNV PSAV registry; US: MSB/state MTL or partner sponsor; EU: MiCA CASP or EMI partner), KYC/AML program, Travel Rule.
- [ ] Plain-language disclosures in app: custodial, no seed, imports sweep, sends from one-time addresses, rate includes spread.

---

## 12. Milestones (build in this order)

**M0 Foundations (wk 1–3)** — monorepo, CI, Prisma schema + migrations + seed (Appendix B), LedgerService with invariant tests, AuthService (password + recovery), PricingService (mock sources + spread rules), `packages/ui` tokens, `packages/shared` validators with unit tests (Appendix A).

**M1 User app core (wk 3–8)** — all routes in §7.2 against mock chain/rails; Home/Assets/Activity/Asset detail/Manage; Swap with quotes (crypto & fiat); Cash forms + instructions + confirm; Settings; Telegram bot signup/login; Tron adapter real on testnet (Nile) incl. one-time outbound; WS stream.

**M2 Admin core (wk 5–9, parallel)** — Dashboard, Custody, Users, Transactions queue with approvals, Pricing, Rails (instructions + matching), Audit.

**M3 Chains & rails (wk 9–14)** — Solana + BNB adapters on testnets then mainnet; PSP integrations ARS/USD/EUR behind `FiatRail`; import/sweep worker; TOTP + Telegram 2FA; notifications.

**M4 Hardening (wk 14–18)** — signer isolation, cold storage ceremony, risk rules + screening, KYC tiers, pen test, load test, DR drills, monitoring/alerting.

**M5 Launch** — legal sign-off, limited beta with caps, GA. Feature flag `cardRails` stays off.

---

## 13. Test plan

- **Unit**: validators (CBU/CUIT/ABA/IBAN/BIC/alias), money formatting, quote math, ledger balance rules, address validation per chain, recovery code generation/verification.
- **Integration**: ledger journals (concurrency, negative-balance rejection, idempotency), withdrawal state machine with mock adapter (happy path, fail→refund), import preview/confirm, quote expiry, fiat webhook matching (reference, fallback, unmatched→suspense).
- **E2E (Playwright, 360×600)**: signup password → recovery → home; signup Telegram (mock bot) → home; login both modes; recover flow; send TRX testnet; receive address per chain; swap SOL→USD; cash withdraw ARS with invalid then valid CBU; deposit instructions copy; manage hide/sort; settings theme/accent/currency; 2FA enable/login.
- **Security**: authz matrix per role, rate-limit tests, secret-leak grep in logs, dependency audit.
- **Ops**: solvency drift simulation → pause; hot wallet low-gas alert; oracle stale → quotes blocked.

---

## Appendix A — Reference validators (port to TypeScript in `packages/shared`)

```ts
export const digits = (s='') => s.replace(/\D/g,'');
export function cbuValid(v:string){ v=digits(v); if(v.length!==22) return false;
  const w1=[7,1,3,9,7,1,3], w2=[3,9,7,1,3,9,7,1,3,9,7,1,3]; const b1=v.slice(0,8), b2=v.slice(8);
  const c1=(10-w1.reduce((a,w,i)=>a+w*+b1[i],0)%10)%10, c2=(10-w2.reduce((a,w,i)=>a+w*+b2[i],0)%10)%10;
  return c1===+b1[7] && c2===+b2[13]; }
export function cuitValid(v:string){ v=digits(v); if(v.length!==11) return false;
  const w=[5,4,3,2,7,6,5,4,3,2]; let c=11-(w.reduce((a,x,i)=>a+x*+v[i],0)%11); if(c===11)c=0; if(c===10)c=9; return c===+v[10]; }
export const aliasValid = (v='') => /^[a-zA-Z0-9.\-]{6,20}$/.test(v);
export function abaValid(v:string){ v=digits(v); if(v.length!==9) return false; const d=[...v].map(Number);
  return (3*(d[0]+d[3]+d[6])+7*(d[1]+d[4]+d[7])+(d[2]+d[5]+d[8]))%10===0; }
export function ibanValid(v:string){ v=v.replace(/\s+/g,'').toUpperCase(); if(!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(v)) return false;
  const r=v.slice(4)+v.slice(0,4); let rem=0; for(const ch of r){ const n=/\d/.test(ch)?ch:String(ch.charCodeAt(0)-55); for(const d of n) rem=(rem*10+ +d)%97; } return rem===1; }
export const bicValid = (v='') => /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(v.toUpperCase());
export const RECOVERY_ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 16 chars, groups of 4, ~80 bits
```

## Appendix B — Seed data (dev)

Assets: USDT(6), TRX(6), SOL(9), BNB(18), USD/EUR/ARS(2). Chains: tron(19 conf), sol(finalized), bnb(15). AssetChain: USDT×3 with contracts in §6.3. SpreadRule `*`/CONVERT/tier0 = 100 bps; `*`/CASH/tier0 = 150 bps; `*`/SEND/tier0 = 0. DepositInstruction rows for ARS/USD/EUR (placeholders from prototype `RAILS`). Demo user "Main"/"Savings" balances as in prototype. Admin: owner@halley.local with TOTP.

## Appendix C — Prototype → production deltas
- Login needs a user handle (see §5.1 note).
- QR codes: use `qrcode` lib (prototype draws a placeholder pattern).
- Sparkline/stats: from PricingService ticks (prototype is synthetic).
- Explorer links: `EXPLORER[chain].url + txid` (prototype uses fake txids).
- Bank names for routing/CBU hints: FedACH directory / BCRA entity list (prototype has a tiny static map).
- Deposit instructions: replace placeholder accounts with PSP-issued virtual accounts per user where available (removes reference dependency).
