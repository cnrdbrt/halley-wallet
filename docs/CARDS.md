# Halley cards (Cryptocardium riel v0)

Provider-opaque card product. Swap the issuer later without rewriting the wallet.

## User flow

1. Hold USDT in Halley.
2. Issue virtual card (default BIN **489517** Visa Platinum — Apple/Google Pay). **$2** issuance + optional load + **2%** rail.
3. Load / freeze / unload / reveal PAN (not stored).
4. Spend is on Cryptocardium’s BIN. Apple Pay is **their** tokenisation.

## Operator

```
CRYPTOCARDIUM_API_KEY=ccm_live_…
CRYPTOCARDIUM_API_URL=https://api.cryptocardium.com/v1
CRYPTOCARDIUM_WEBHOOK_URL=https://wallet.hardallow.online/api/cards/webhooks/cryptocardium
# optional if you paste the signing_secret from POST /v1/webhooks
CRYPTOCARDIUM_SIGNING_SECRET=
```

Without `CRYPTOCARDIUM_API_KEY`, `features.cards` is false on mainnet (true in mock).

Keep **CCM treasury** funded: `POST /admin/cards/topups` `{ "amountUsd": 100 }` → USDT on Tron (min $100). User loads debit Halley USDT and call `POST /v1/cards/:id/load`.

Webhook HMAC: `Cryptocardium-Signature: t=…,v1=…` over `{t}.{rawBody}`.

## Cutover to a BIN sponsor

Issued PANs / Wallet tokens **do not migrate**. Freeze → unload → new cards. Internal ids stay Halley `Card.id`.
