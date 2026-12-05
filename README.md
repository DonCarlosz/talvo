# Talvo — Pay With Any Solana Token, Settle Clean USDC

Multi-fiat Solana Pay checkout, shareable Solana Actions/Blinks, and a plain-English, RWA-aware Pre-Pay Token Safety Shield powered by **CoinGecko API**.

Built fresh for the **CoinGecko x Superteam "Long Tail" Hackathon** (Track 4: **Consumer Apps**).

---

## Why Talvo Exists

Freelancers and merchants worldwide want to price invoices in their own currency (NGN, USD, EUR, GBP, CAD, AUD, MYR, PHP) and receive stable USDC — while customers hold SOL, JUP, BONK, WIF, tokenized stocks (xStocks), or any of Solana's 51M+ long-tail tokens.

**Talvo hides every complex DeFi check behind a clean, Stripe-simple checkout:**
- Merchants create a local-fiat payment link, scannable **Solana Pay QR**, and **Solana Blink** in 15 seconds.
- Customers pick **any Solana token** to pay with (from quick pills or by pasting any mint address).
- **Pre-Pay Safety Shield** checks pool liquidity, LP-stripped Top-10 whale concentration, GT Score, mint/freeze authority (with verified **RWA issuer awareness** so regulated tokenized stocks like NVIDIA xStock are not falsely flagged as scams), and live **Jupiter vs. CoinGecko quote spread** before allowing checkout.
- Settlements execute on **Solana Devnet** via Phantom / Solflare (or Solana Actions/Blinks) with verifiable **Solscan** receipts and full clickable CoinGecko API provenance.

---

## Screenshots

*(Add 2–4 screenshots or GIFs captured from the running app before final submission: `docs/01-checkout-ngn.png`, `docs/02-rwa-shield.png`, `docs/03-risky-blocked.png`, `docs/04-blink-qr.png`.)*

---

## How CoinGecko API is Used

All CoinGecko Pro API calls run strictly **server-side** through Express (`/api/*`) with TTL caching and in-flight request coalescing — zero API keys ever touch the browser bundle.

1. **Live Multi-Fiat FX (`/simple/price`):** Converts merchant invoices in `NGN`, `USD`, `EUR`, `GBP`, `CAD`, `AUD`, `MYR`, and `PHP` into live `USDC` and `SOL` equivalents.
2. **Long-Tail Token Pricing & Reserves (`/onchain/simple/networks/solana/token_price/{addresses}`):** Prices any of Solana's 51M+ tokens and reads live pool reserve depth.
3. **Pre-Pay Security & LP-Stripped Whale Checks (`/onchain/networks/solana/tokens/{address}/info`, `/top_holders`, `/pools`, `/trades`):** Evaluates GT Score, mint/freeze authority, developer holding %, pool age, recent buy/sell pressure, and strips liquidity pool addresses from Top-10 holders to measure true whale risk.
4. **RWA Issuer Awareness (`/rwas/issuers/list`, `/rwas/issuers/{id}`):** Builds a cached 24h index of 1,300+ verified Solana RWA mints so tokenized stocks (e.g., xStocks) are recognized as regulated issuer tokens rather than false-positive rug alerts.
5. **7-Day Token Sparkline & Live Risky Pool Demo (`/onchain/networks/solana/tokens/{address}/ohlcv/hour`, `/onchain/networks/solana/new_pools`):** Renders 7-day candles on the Token Check screen and lets testers pull a real newly launched thin-liquidity pool to see the merchant safety block in action.

*Data by [CoinGecko API](https://www.coingecko.com/en/api). Safety verdicts and scores are computed by Talvo from live CoinGecko API data and are not official CoinGecko fields.*

---

## How Solana is Used

- **Solana Wallet Connection & Devnet Signing:** Connects directly to Phantom, Solflare, or Backpack to sign and broadcast real Devnet settlement transactions (`SystemProgram.transfer` + SPL Memo encoding the exact CoinGecko FX & USDC settlement quote), returning clickable **Solscan Devnet** receipts.
- **Solana Pay QR Codes:** Every invoice generates a spec-compliant `solana:<merchant>?amount=...&label=...&memo=...` QR code scannable by Phantom Mobile.
- **Solana Actions / Blinks:** Full Solana Actions manifest (`GET /actions.json`) and live Action endpoints (`GET/POST /api/actions/pay/:id`) returning CoinGecko-priced Blink metadata and signable serialized transactions.
- **Live Jupiter Lite Quote Verification:** Compares live Jupiter swap quotes (`lite-api.jup.ag/swap/v1/quote`) against CoinGecko market truth to catch excessive slippage or manipulated routes before checkout.

---

## Quick Local Setup (Run Straight From This README)

Requirements: Node.js 20+ and a CoinGecko Pro/Analyst API key.

```bash
git clone https://github.com/DonCarlosz/talvo.git
cd talvo
npm install
cp .env.example .env
# Add your COINGECKO_API_KEY inside .env (never commit .env!)
npm run dev
```

Open `http://localhost:5171` in your browser (API proxy runs on `http://localhost:4001`).

### Production Build & Secret Audit
```bash
npm run build
npm run audit:secrets
npm start
```

### Deployment (Vercel + Render)
- **Single-service Render deploy:** Uses `render.yaml` (`npm install && npm run build`, `npm start`) with `COINGECKO_API_KEY` set in Render Environment Variables.
- **Split Vercel + Render deploy:** Deploy backend on Render, then deploy frontend on Vercel with `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`.

---

## Open Ecosystem Interoperability (Optional)

Talvo is 100% standalone. It is powered by our open-source [qelvo-core](https://github.com/DonCarlosz/qelvo-core) Solana x CoinGecko verification engine (vendored cleanly in `server/qelvo/` for zero-friction local runs) and optionally interoperates with sibling tools [Nchedo](https://github.com/DonCarlosz/nchedo) (AI trade firewall & treasury agent) and [Efua](https://github.com/DonCarlosz/efua) (launchpad survival observatory & broadcast media studio) via deep-link handoffs.

## License
MIT
