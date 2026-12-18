# Supporters list on `/support`

The block under the three payment cards. Every entry shows a name, an optional message, the
amount in the currency it was paid in (never converted), the channel and the date. Ko-fi and
爱发电 entries come from the platforms themselves and are public at once. Crypto claims are
also public automatically once the on-chain check passes (the owner's choice, 2026-12-18).
On `/support/admin`, any entry can be hidden, rejected or deleted later; existing pending
entries still need review. A private Ko-fi donation is listed by name and amount without its message.
Crypto entries on the review page show a shortened transaction hash with the full hash in its
title, a copy button, a network-specific block explorer link, and a 链上已核对 badge. Unknown
networks or malformed dedupe keys do not produce links.

## Endpoints

| Path | What |
|---|---|
| `GET /support/api/supporters` | the public list: approved entries only, newest first, `limit` / `offset`, cached for 30 s |
| `POST /support/api/claim` | a crypto supporter asks for their name to be shown |
| `POST /support/api/webhook/kofi` | Ko-fi payment push |
| `POST /support/api/webhook/afdian` | 爱发电 order push |
| `GET /support/admin` | the review page, behind Cloudflare Access |
| `GET /support/api/admin/entries`, `POST …/{id}/approve`, `POST …/{id}/reject`, `DELETE …/{id}` | the review API, behind Cloudflare Access |
| `POST /support/api/admin/afdian-backfill` | pulls orders 爱发电 already has (also runs on the cron trigger) |

## Storage: D1

`src/supporters/schema.sql`, bound as `DB`. D1 rather than KV because the list needs a unique
key that makes a repeated push or a second claim of the same transaction a no-op even when two
requests land at once, an ordered page of approved entries, and a count for "show more". KV
reads are eventually consistent, so a claim could pass twice; KV list is not ordered or cheap to
page.

## What has to be set up before it works

Until the database is bound, every supporters endpoint answers 503 and the rest of the site is
untouched.

1. **Create the database and load the schema.**

   ```sh
   npx wrangler d1 create sc117-supporters
   npx wrangler d1 execute sc117-supporters --remote --file=src/supporters/schema.sql
   ```

   Then uncomment `d1_databases` in `wrangler.jsonc` and paste the `database_id` the create
   command printed.

2. **Secrets** (`npx wrangler secret put <NAME>`):

   | Name | What it is |
   |---|---|
   | `KOFI_VERIFICATION_TOKEN` | the verification token on https://ko-fi.com/manage/webhooks |
   | `AFDIAN_USER_ID` | the creator id on https://afdian.com/dashboard/dev |
   | `AFDIAN_TOKEN` | the API token on the same page |
   | `SUPPORTERS_ADMIN_EMAIL` | the owner's email, the only one the review page lets in |
   | `CF_ACCESS_TEAM_DOMAIN` | the Access team domain, e.g. `sc117.cloudflareaccess.com` |
   | `CF_ACCESS_AUD` | the audience tag of the Access application |
   | `AFDIAN_WEBHOOK_PUBLIC_KEY` | optional: only if 爱发电 ever replaces its platform key |

3. **Ko-fi.** https://ko-fi.com/manage/webhooks → webhook URL
   `https://sc117.org/support/api/webhook/kofi`. The token shown on that page is the secret in
   step 2.

4. **爱发电.** https://afdian.com/dashboard/dev → webhook URL
   `https://sc117.org/support/api/webhook/afdian`. The same page has the user id and the API
   token. The API token is what lets a push without a signature be checked and what the backfill
   uses.

5. **Cloudflare Access** (Zero Trust → Access → Applications → Add an application → Self-hosted):

   | Field | Value |
   |---|---|
   | Application domain | `sc117.org` |
   | Path | `support/admin*` and `support/api/admin/*` (two entries, or one each) |
   | Policy | Allow → Emails → the owner's address |
   | Session duration | anything; the page itself is not cached |

   Copy the **Application audience (AUD) tag** into `CF_ACCESS_AUD` and the team domain into
   `CF_ACCESS_TEAM_DOMAIN`. The Worker checks the signed assertion Cloudflare sends, the
   audience and the email on it; without a valid one it answers 403. There is no password in
   the code.

6. **The backfill** is optional: uncomment `triggers` in `wrangler.jsonc` to pull orders every
   night, or press 补拉爱发电订单 on the review page.

## What each source checks

- **Ko-fi** — the `verification_token` in the push has to equal the secret, `is_public` has to
  be true and the type has to be `Donation` or `Subscription`. Dedupe by `kofi_transaction_id`.
- **爱发电** — the push carries an RSA-SHA256 `sign` over
  `out_trade_no + user_id + plan_id + total_amount` since 2025-07-01; it is verified against the
  platform public key in `src/supporters/afdian-sign.mjs`. A push without a signature is only
  accepted when the API confirms the order exists. Orders that paid nothing (a redeem code) are
  skipped. The sponsor's name comes from the sponsor list, because an order carries no name.
  Dedupe by `out_trade_no`.
- **Crypto** — the Worker looks the transaction up on the chain and only files what the chain
  says: a confirmed, successful transaction that paid the address in
  `public/assets/support-crypto.js`. A node that does not answer is an error, never a pass. One
  claim per transaction, five claims an hour per address (the address is stored hashed), and
  the page never shows the sender's wallet address, only the name they typed.

  | Network | Accepted | Source of the contract addresses |
  |---|---|---|
  | Ethereum | ETH, USDC, USDT | Circle and Tether, see `src/supporters/chains.mjs` |
  | Base | ETH, USDC | Circle; Base has no USDT from Tether |
  | Arbitrum | ETH, USDC, USDT | Circle; the USDT contract is the USD₮0 deployment |
  | BNB Chain | BNB, USDC, USDT | the Binance-Peg tokens (18 decimals), checked on chain |
  | Solana | SOL, USDC | Circle |
  | Bitcoin | BTC | outputs paying the address |

## Tests

```sh
node --test test/*.test.mjs      # webhooks, signatures, chain parsing, claims, review metadata
node scripts/test-crypto-addresses.js
```

The chain tests replay recorded mainnet responses from `test/fixtures/`, so they never touch
the network; `node scripts/record-chain-fixtures.mjs` records new ones.

## Known limits

- The public list is cached for 30 s, so a new verified claim or an approval shows up within half a minute.
- The page text changed, so the font subset was regenerated with `scripts/subset-font.py` from
  the Plinth app's copy of Resource Han Rounded CN 0.990; the fallback metrics it prints moved
  by under 1 % and the hand-tuned values in `support.css` were left as they are.
