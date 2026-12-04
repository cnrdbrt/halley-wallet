# Halley — product overview

**Halley is a custodial wallet that holds crypto and cash in one account.** A person signs up with
nothing but a password or their Telegram, and can hold, send, receive and convert USDT, TRX, SOL,
BNB, US dollars, euros and Argentine pesos — without ever seeing a seed phrase, a gas fee or a
network they didn't ask about.

It runs as a mobile web app that installs to the home screen, as a browser-extension popup, and is
operated from a desktop console.

---

## Who it is for

People who want to use stablecoins and crypto the way they use a bank app: a balance, a Send button,
and cash in and out through their local bank. The first markets are Argentina (pesos via CBU/CVU and
alias), the United States (ACH and wire) and the euro area (SEPA).

## What makes it different

- **No email, no seed phrase.** An account is a password *or* a Telegram login, plus a 16-character
  recovery code shown once. Optional two-factor with an authenticator app or Telegram.
- **One balance per asset.** A user has "USDT", not "USDT on Tron" and "USDT on Solana". The network
  is only a choice at the moment of sending or receiving.
- **No fees on screen, ever.** Every conversion is quoted at a single all-in rate that is locked for
  30 seconds. Halley's revenue is the spread inside that rate; network and banking costs are absorbed.
- **Instant conversion between anything.** Crypto to crypto, crypto to cash, cash to cash — settled
  immediately inside Halley, no order book, no waiting.
- **Private by default on-chain.** Every outgoing transfer leaves from a fresh one-time address, so a
  recipient cannot link a user's payments together or trace them back to Halley's main wallets.
- **Cash is a first-class asset.** Pesos, dollars and euros sit next to crypto in the same list, with
  deposits and withdrawals over local bank rails using fully validated bank details.

---

## What a user can do

| | |
|---|---|
| **Hold** | USDT, TRX, SOL, BNB, USD, EUR, ARS — total shown in the display currency of their choice, with 24 h change. Hide balances with one tap. |
| **Receive** | Pick an asset and the sender's network → a personal deposit address and QR code. Funds are credited once the network confirms them. |
| **Send** | Pick asset and network, paste an address (checked against that network's checksum rules), enter an amount → review → confirm. The confirmation shows the one-time address the transfer will leave from. Larger transfers get a quick operator review first. |
| **Swap** | Any asset to any other at a locked, all-in rate. "Buy SOL", "Sell USDT for ARS", or a plain swap — settled instantly. |
| **Cash in / out** | Deposit by bank transfer using Halley's account details plus a personal reference; withdraw to their own bank account — CBU/CVU or alias with CUIT for pesos, ABA routing + account for dollars (ACH or wire), IBAN for euros. Saved bank accounts for next time. |
| **Accounts** | Several accounts under one login (Main, Savings, …), renamed freely. Existing self-custody wallets can be imported: Halley sweeps their balances into the account. |
| **Track** | An activity feed with full detail per entry: network, addresses, transaction id with an explorer link, rate, bank reference, live status. |
| **Personalise** | Dark/light theme, five accent colours, display currency, which assets are shown and how they are sorted. |
| **Stay safe** | Two-factor login, recovery code regeneration, password change, sign-out of other devices, automatic lock after five idle minutes. |

## What an operator can do

The console is where Halley's team runs the business:

- **Dashboard** — assets under custody, 24-hour volume, spread revenue, what is waiting for a human,
  and a live solvency check of what users are owed against what is actually held on-chain.
- **Custody** — hot-wallet addresses and balances per chain, deposit and one-time address pools,
  deposits waiting to be swept, one-click sweep.
- **Users** — search, full profile with balances and activity, freeze/unfreeze, sign out everywhere,
  KYC tier, two-factor reset.
- **Transactions** — every deposit, withdrawal, conversion and bank transfer; approve or reject
  withdrawals above the automatic limit (rejecting returns the money at once).
- **Approvals** — dual control: sensitive actions such as ledger adjustments are requested by one
  operator and only executed when a second one approves.
- **Pricing** — live oracle prices and the spread rules, per pair, per operation and per customer tier,
  with a preview of the rate a user would see right now.
- **Rails** — the bank details shown to depositing users, per currency.
- **Risk** — flags raised by the system, withdrawal limits per tier, the automatic-approval threshold.
- **Settings** — emergency switches (pause withdrawals, maintenance), operators and their roles.
- **Audit** — every sign-in and every change made in the console, with secrets redacted.

Operators sign in with email, password and an authenticator code, and see only what their role
allows: Owner, Operations, Compliance, Support or Read-only.

---

## How it works

```
   Wallet (PWA / extension)          Operator console
            │                               │
            └───────────────┬───────────────┘
                            ▼
                         Halley API  ── live prices (median of independent exchanges)
                            │
        ┌───────────────────┼──────────────────────┐
        ▼                   ▼                      ▼
   Double-entry        Chain workers            Bank rails
     ledger        Tron · Solana · BNB      ARS · USD · EUR
   (PostgreSQL)             │
                            ▼
                          Signer  ── holds the keys, on its own
```

**The ledger is the truth.** Users' balances are rows in a double-entry ledger, not on-chain
balances. Every movement — a deposit, a swap, a withdrawal — is a balanced journal entry; a balance
can never be edited directly and can never go below zero. That is what makes conversions instant
and lets one "USDT" balance span three networks.

**Custody.** Each account gets its own deposit address per network. Incoming funds are credited after
confirmation and then swept into Halley's hot wallets; the bulk of assets rests in cold storage.
Outgoing transfers are funded from the hot wallet to a one-time address, which pays the recipient —
that is the privacy feature users see on the Send screen.

**The signer stands alone.** Private keys live in a separate signing service that trusts nobody, not
even Halley's own API. For every transaction it is asked to sign, it independently checks the
recipient, asset and amount against what was declared, refuses anything it does not recognise, and
enforces hard caps on how much can leave per transaction and per day.

**Pricing.** Rates come from the median of several independent exchanges, refreshed every few
seconds. If sources disagree or go quiet, quoting stops rather than guessing. The rate a user sees is
the market mid-price minus the spread for that pair and customer tier, locked for 30 seconds and
executed exactly as quoted.

**Safety nets.** Every money-moving request is idempotent, so a double tap or a retry can never pay
twice. A solvency monitor continuously compares what users are owed with what Halley holds and can
pause withdrawals by itself. Withdrawals are limited per customer tier, and anything above the
automatic threshold waits for an operator.

**Accounts without email.** Passwords and recovery codes are stored only as slow, salted hashes — the
recovery code is shown once and can be regenerated but never viewed again. Sessions can be revoked
instantly from the app or the console. Recovering an account rotates the code and signs out every device.

---

## Supported assets and networks

| Asset | Networks / rails |
|---|---|
| USDT | Tron (TRC-20) · Solana (SPL) · BNB Chain (BEP-20) |
| TRX | Tron |
| SOL | Solana |
| BNB | BNB Chain |
| ARS | Bank transfer — CBU / CVU / alias |
| USD | ACH · domestic wire |
| EUR | SEPA / SEPA Instant |

## Where it runs

- **Wallet:** installable web app designed for phones (360 px wide), also packaged as a browser
  extension popup. Works offline for its shell; live data streams in over a WebSocket.
- **Console:** desktop web app for operators.
- **Backend:** Node.js (NestJS) API and workers, PostgreSQL, Redis, and the isolated signer.

It runs in three modes from the same code: **mock** (everything simulated, with demo balances — for
demos and development), **testnet** (real test networks, valueless coins) and **mainnet**.

To run it yourself, see [`QUICKSTART.md`](../QUICKSTART.md).
