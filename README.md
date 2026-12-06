# Talvo: Pay With Any Solana Token, Settle Clean USDC

Multi-fiat Solana Pay checkout, shareable Solana Actions/Blinks, and a plain-English, RWA-aware Pre-Pay Token Safety Shield powered by **CoinGecko API**.

Built fresh for the **CoinGecko x Superteam "Long Tail" Hackathon** (Track 4: **Consumer Apps**).

- **Live Production App:** https://talvo-pay.onrender.com
- **Live Solana Actions Manifest:** https://talvo-pay.onrender.com/actions.json
- **Live Health Check:** https://talvo-pay.onrender.com/api/health
- **Repository:** https://github.com/DonCarlosz/talvo

*(Hosted on Render Free tier: if the service has been idle for 15+ minutes, the very first request takes ~30 seconds to wake up, then responds instantly.)*

---

## Why Talvo Exists

Freelancers, creators, and shops worldwide want to invoice in their local currency (`NGN`, `USD`, `EUR`, `GBP`, `CAD`, `AUD`, `MYR`, `PHP`) and settle clean `USDC`, while customers hold `SOL`, `BONK`, `JUP`, `WIF`, tokenized stocks (`xStocks` like `NVDAx`), or any of Solana's 51M+ long-tail SPL tokens.

Talvo hides complex DeFi verification behind a clean, responsive Porcelain Mint checkout:

- **15-Second Multi-Fiat Payment Links:** Create an invoice in 8 fiat currencies with live CoinGecko FX preview while typing, a scannable **Solana Pay QR code**, and a shareable **Solana Blink** action URL.
- **Pay With Any Solana Token:** Customers select popular tokens (`SOL`, `USDC`, `BONK`, `JUP`, `WIF`, `NVDAx`) or paste any Solana SPL mint address.
- **RWA-Aware Pre-Pay Safety Shield:** Verifies live pool liquidity, LP-stripped Top-10 non-LP whale share, GeckoTerminal GT Score, mint/freeze authority, developer holding %, pool age, recent 100-trade DEX buy/sell pressure, and live **Jupiter vs. CoinGecko quote spread**. Regulated tokenized stocks (such as NVIDIA xStock `NVDAx`) are recognized via CoinGecko's RWA issuer registry so they are never falsely blocked.
- **1-Click Live Risky Pool Stress Test:** Fetches a brand-new thin-liquidity Solana pool live from CoinGecko so anyone can watch Talvo block a risky checkout in real time.
- **Real-Time Background Streaming:** Checkout quotes, live FX rates, QR codes, remote `PAID` status, and 7-day token sparklines refresh silently in the background (`15s` to `20s`) with race-condition guards and tab-visibility auto-pause.
- **Real Solana Devnet Settlement:** Connects to Phantom, Solflare, or Backpack (Devnet) to sign and verify real Devnet transactions (`SystemProgram.transfer` + SPL Memo encoding the exact CoinGecko FX quote) with clickable Solscan Devnet receipts.

---

## Screenshots

### Multi-Fiat Checkout & Live CoinGecko FX Quote
![Talvo Multi-Fiat Solana Checkout](./docs/screenshots/checkout-safe.png)

### Live Thin-Liquidity Risky Pool Automatically Blocked Before Payment
![Talvo Pre-Pay Safety Shield Blocking Risky Pool](./docs/screenshots/checkout-risky-blocked.png)

### 3-Second Token Safety Check (Verified RWA NVIDIA xStock, 7D Sparkline & DEX Buy/Sell Flow)
![Talvo Verified RWA Token Check](./docs/screenshots/token-check-rwa.png)

---

## How CoinGecko API Is Used

All CoinGecko Pro API requests run strictly **server-side** inside Express (`server/qelvo/`) with per-endpoint TTL caching (`10s` to `25s`) and in-flight request coalescing. Zero API keys ever enter the browser bundle.

- `GET /simple/price`: Live FX rates converting `NGN`, `USD`, `EUR`, `GBP`, `CAD`, `AUD`, `MYR`, and `PHP` into live `USDC` and `SOL` equivalents, plus canonical spot pricing for SOL/USDC.
- `GET /onchain/simple/networks/solana/token_price/{addresses}`: Live USD pricing, 24h change, volume, and pool reserve depth across 51M+ Solana SPL tokens.
- `GET /onchain/networks/solana/tokens/{address}/info`: GeckoTerminal GT Score, mint/freeze authorities, developer holding %, and holder count.
- `GET /onchain/networks/solana/tokens/{address}/top_holders`: Top 20 holders with DEX liquidity pool vaults stripped out to measure genuine Top-10 non-LP whale concentration.
- `GET /onchain/networks/solana/tokens/{address}/pools` & `/trades`: Active DEX pool age, liquidity depth, and recent 100-trade buy vs. sell pressure.
- `GET /onchain/networks/solana/tokens/{address}/ohlcv/hour`: 7-day hourly price candles powering the Token Check sparkline chart.
- `GET /onchain/networks/solana/new_pools`: Live freshly launched thin-liquidity Solana pools for testing the red merchant safety block.
- `GET /rwas/issuers/list` & `/rwas/issuers/{id}`: Cached 24h index of 1,300+ verified Solana RWA mints for regulated issuer awareness.

Data by [CoinGecko API](https://www.coingecko.com/en/api). On-chain data by [CoinGecko API / GeckoTerminal](https://www.geckoterminal.com). Safety verdicts, risk scores, and checkout blocks are computed by Talvo from live CoinGecko API market data and are not official CoinGecko fields or financial advice.

---

## How Solana Is Used

- **Solana Devnet Settlement (`server/solanaTx.js`):** Builds unsigned `SystemProgram.transfer` + SPL Memo (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) transactions signed in Phantom, Solflare, or Backpack. Server always recomputes live FX server-side, caps Devnet test transfers at `0.02 Devnet SOL` so small faucet balances work smoothly, and strictly verifies the transaction signature on Solana Devnet RPC before marking an invoice `PAID`.
- **Solana Pay QR Codes:** Generates spec-compliant `solana:<merchant>?amount=...&label=...&memo=...` QR codes scannable by Phantom Mobile.
- **Solana Actions / Blinks:** Serves `GET /actions.json`, `OPTIONS /api/actions/pay/:id` (with `X-Action-Version: 2.1.3` and Devnet `X-Blockchain-Ids` headers registered before global CORS), and `GET/POST /api/actions/pay/:id`.
- **Jupiter Lite Quote Verification:** Compares live `https://lite-api.jup.ag/swap/v1/quote` execution output against CoinGecko market truth to catch excessive slippage or bad routes.

---

## Security & Production Hardening

- **Base58 Mint & Wallet Validation:** Every route rejects malformed or path-traversal strings (`400`) before reaching CoinGecko or Solana RPC.
- **Tamper-Proof Settlement Verification:** `POST /api/settlement/prepare` ignores client-supplied SOL/fiat totals and recomputes live CoinGecko FX server-side. `POST /api/settlement/confirm` verifies the Base58 signature directly against Solana Devnet RPC and hard-rejects (`400`) spoofed or unconfirmed signatures.
- **Rate Limiting & Headers:** Sliding-window per-IP rate limiting (with `trust proxy` enabled for Render), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy: frame-ancestors 'self'`, `100kb` JSON payload limits, XSS angle-bracket sanitization, bounded in-memory invoice store (`150` max), and clean JSON error responses with zero stack traces.

---

## Local Setup (Zero-Friction Run)

### Prerequisites
- **Node.js 20+**
- **CoinGecko Pro / Analyst API Key**
- Optional: Phantom, Solflare, or Backpack switched to **Solana Devnet** with a small free faucet balance from `https://faucet.solana.com` to test live on-chain signing.

### 1. Clone & Install
```bash
git clone https://github.com/DonCarlosz/talvo.git
cd talvo
npm install
```

### 2. Configure Environment
```bash
cp .env.example .env
```
Edit `.env` (never commit `.env` to Git):
```env
PORT=4001
COINGECKO_API_KEY=CG-YOUR-PRO-KEY
COINGECKO_API_BASE_URL=https://pro-api.coingecko.com/api/v3
SOLANA_RPC_URL=https://api.devnet.solana.com
```

### 3. Run in Development or Production Mode
Development (Express API on `http://localhost:4001`, Vite UI on `http://localhost:5171`):
```bash
npm run dev
```

Production (single server serving both built React UI and API on `http://localhost:4001`):
```bash
npm run build
npm run audit:secrets
npm start
```

---

## Deploying Your Own Copy on Render

Talvo is a **single-service full-stack app** (Express serves both `/api/*`, `/actions.json`, and the compiled React `dist/` bundle on one HTTPS origin so Solana Blinks work with zero CORS friction).

1. Fork or connect `DonCarlosz/talvo` in the [Render Dashboard](https://dashboard.render.com) via **New + -> Web Service** (or **Blueprint** using [render.yaml](./render.yaml)).
2. Use these exact settings:
   - **Runtime:** `Node` (Node 20+ via `package.json` `engines`)
   - **Build Command:** `npm install --include=dev && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
   - **Instance Type:** `Free` (or Starter for zero cold starts)
3. Set Environment Variables in Render:
   - `NODE_ENV` = `production`
   - `PORT` = `10000`
   - `COINGECKO_API_KEY` = your CoinGecko Pro key
   - `COINGECKO_API_BASE_URL` = `https://pro-api.coingecko.com/api/v3`
   - `SOLANA_RPC_URL` = `https://api.devnet.solana.com`
   - `PUBLIC_BASE_URL` = your live Render URL (no trailing slash, e.g. `https://talvo-pay.onrender.com`)
   - Optional ecosystem links: `NCHEDO_PUBLIC_URL`, `EFUA_PUBLIC_URL`
4. Keep **Auto-Deploy** enabled on `main` so future pushes rebuild automatically.

---

## Troubleshooting & Deployment Gotchas (Already Fixed in This Repo)

If you customize or redeploy this codebase, keep these lessons in mind:

- **`sh: 1: vite: not found` during Render build:** When `NODE_ENV=production` is configured in Render, plain `npm install` skips `devDependencies`. We moved `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, and `rollup` into `dependencies` (and set `npm install --include=dev && npm run build` in `render.yaml`) so production builds always succeed cleanly.
- **Windows Smart App Control blocking native Rollup binaries (`ERR_DLOPEN_FAILED`):** `package.json` pins `"rollup": "npm:@rollup/wasm-node@^4.70.0"` with an `overrides` entry so Vite builds work identically on Windows, macOS, and Linux Render containers.
- **Windows PowerShell `npm` script policy error:** Use `npm.cmd` (for example `npm.cmd install` and `npm.cmd run build`) in PowerShell.
- **Blinks preflight headers missing on `OPTIONS`:** `/actions.json` and `/api/actions/pay/:id` `OPTIONS` handlers must remain registered **before** `app.use(cors())` in `server/index.js`.
- **Testing Devnet payments with 0 SOL:** Public Solana Devnet RPC airdrops frequently rate-limit (`410`/`429`). Fund your Devnet wallet once via `https://faucet.solana.com` (only `0.03 Devnet SOL` is needed).

---

## Open Ecosystem Interoperability (Optional)

Talvo runs 100% standalone. Its shared verification engine lives in [qelvo-core](https://github.com/DonCarlosz/qelvo-core) (vendored into `server/qelvo/`), and it optionally links to sibling tools [Nchedo](https://github.com/DonCarlosz/nchedo) and [Efua](https://github.com/DonCarlosz/efua) via URL handoffs.

## License

MIT
