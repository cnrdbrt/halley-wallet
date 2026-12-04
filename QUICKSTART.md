# Halley — run it locally

Halley is a custodial wallet (USDT · TRX · SOL · BNB + USD · EUR · ARS): a user app, an operator
console and an API. This guide gets all three running on your machine. Pick **A** if you just want
to click around, **B** if you want to work on the code.

What the product is: [`docs/OVERVIEW.md`](docs/OVERVIEW.md).

Sections A and B run in **mock mode**: chains and bank rails are simulated, new users get demo
balances, and nothing can touch real funds — this is the mode to demo with. C and D connect the same
app to real networks.

---

## A. One command (only needs Docker Desktop)

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and start it.
2. Unzip the project, open a terminal in the `halley` folder and run:

   ```bash
   docker compose up --build
   ```

   The first build takes a few minutes. When the log shows `API listening`, open:

   | | |
   |---|---|
   | Wallet | http://localhost:8080 |
   | Operator console | http://localhost:8081 |
   | API health | http://localhost:3000/health |

3. **Wallet:** Create account → pick a username and password → save the recovery code. You land on a
   funded demo account. Try Send (use `TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t` as a valid Tron address),
   Swap, Cash, Settings → Two-factor.
4. **Console:** create yourself an operator (you type the password at a hidden prompt):

   ```bash
   docker compose exec api node dist/cli/create-admin.js you@example.com OWNER
   ```

   It prints an authenticator key **once** — add it to Google Authenticator / 1Password / Authy,
   then sign in at http://localhost:8081 with email + password + the 6-digit code.
   To see the approval queue in action, send more than $250 from the wallet: it waits under
   **Transactions** until you approve or reject it.

Stop with `Ctrl+C`. `docker compose down -v` also wipes the demo database.
Ports taken? Put `API_PORT=3300`, `WEB_PORT=8180` and `ADMIN_PORT=8181` (one per line) in a file called `.env`
next to `docker-compose.yml` and run the same command again.

---

## B. Developer setup (Node 20+ and Docker)

Every command works the same in PowerShell, cmd, macOS and Linux.

```bash
corepack pnpm install
```

Copy `apps/api/.env.example` to `apps/api/.env` (the defaults work as they are), then:

```bash
corepack pnpm infra:up              # Postgres + Redis in Docker
corepack pnpm db:setup              # migrations + seed, against the database in apps/api/.env

corepack pnpm dev:api               # http://localhost:3000
corepack pnpm dev:web:api           # http://localhost:5174  wallet, talking to the API
corepack pnpm dev:admin             # http://localhost:5175  operator console
corepack pnpm admin:create you@example.com OWNER
```

No backend at all? `corepack pnpm dev:web` runs the wallet against an in-browser mock at
http://localhost:5173.

```bash
corepack pnpm test                  # 112 tests; the API suite needs `infra:up`
corepack pnpm typecheck
```

---

## C. Real chains on testnet — optional

Moves valueless test coins through Tron Nile, Solana devnet and BNB Chain testnet. It adds the
**signer**, the separate service that holds the wallet keys and checks every transaction before
signing it. Do section B first (install, `infra:up`).

```bash
corepack pnpm testnet:setup         # this machine's own keys + config; prints the 3 hot-wallet addresses
corepack pnpm testnet:db            # separate database: halley_testnet
```

Then, each in its own terminal:

```bash
corepack pnpm testnet:signer
corepack pnpm testnet:api
corepack pnpm dev:web:api           # wallet  → http://localhost:5174
corepack pnpm dev:admin             # console → http://localhost:5175
```

```bash
corepack pnpm testnet:admin:create you@example.com OWNER
corepack pnpm testnet:check         # reads all three chains through the adapters
corepack pnpm testnet:check:send    # full Solana round trip, every leg signed by the signer
```

Fund the hot wallets from the faucets before sending anything:
[Tron Nile](https://nileex.io/join/getJoinPage) · [Solana devnet](https://faucet.solana.com) · [BNB testnet](https://www.bnbchain.org/en/testnet-faucet)

On real networks new users start empty (deposit to the address under **Receive**; it is credited once
confirmed), prices are live, and bank transfers, wallet import and Telegram sign-in are switched off
until their integrations are connected.

Tired of authenticator codes while testing? Add `ADMIN_REQUIRE_TOTP=false` to `apps/api/.env` or
`apps/api/.env.testnet`. (Mainnet refuses that setting.)

---

## D. Mainnet

Same steps as C with `mainnet:` instead of `testnet:` — and real money.

```bash
corepack pnpm mainnet:setup         # NEW keys for this machine + config with deliberately tiny limits
corepack pnpm mainnet:db            # separate database: halley_mainnet
```

`mainnet:setup` ends by printing two acknowledgement lines. **A person has to add them by hand**, one
to `apps/signer/.env.mainnet` and one to `apps/api/.env.mainnet`; neither service starts without its
line. Then:

```bash
corepack pnpm mainnet:signer
corepack pnpm mainnet:api
corepack pnpm dev:web:api
corepack pnpm dev:admin
corepack pnpm mainnet:admin:create you@example.com OWNER
```

Rules of the road:

- **Keys are per machine and never travel.** The zip contains no keys and no `.env` files. Everyone who
  runs mainnet generates their own with `mainnet:setup`, funds their own hot wallets, and backs up
  `apps/signer/.secrets/` offline. Never send that folder to anyone.
- **Start tiny.** Setup caps the signer at 25 USDT per transfer / 100 per day (similar for the other
  assets) and sends every withdrawal to the console for approval. Raise `SIGNER_MAX_*` and
  `AUTO_APPROVE_USD` deliberately, later.
- **Fund gas.** Hot wallets need their native coin: a USDT transfer on Tron burns roughly 13–27 TRX.
  Get a free `TRONGRID_API_KEY` (trongrid.io) and put it in `apps/api/.env.mainnet`.
- The console's Dashboard shows a solvency check. After a swap it may report a shortfall in the asset
  swapped *into* and pause withdrawals: top up that hot wallet, then un-pause under Settings.

More detail — architecture, security model, what is and isn't built — is in [README.md](README.md).
