import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  COINGECKO_ATTRIBUTION,
  SUPPORTED_FIAT_CURRENCIES,
  USDC_MINT,
  WRAPPED_SOL_MINT,
  CoinGeckoClient,
  RwaMintIndex,
  analyzeTokenSafety,
  apiErrorHandler,
  apiNotFoundHandler,
  assertValidSolanaAddress,
  buildSiblingLinks,
  convertFiatToUsdc,
  createRateLimiter,
  getComputedFieldDisclaimer,
  loadLocalEnv,
  quoteMerchantPayment,
  sanitizeText,
  securityHeaders,
} from './qelvo/index.js';
import { createInvoice, getInvoice, getOrHydrateInvoice, listInvoices, markInvoicePaid } from './invoices.js';
import { buildDevnetSettlementTx, buildSolanaPayUri, generateQrDataUrl, verifyDevnetSignature } from './solanaTx.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

// Load local repo .env first; in monorepo dev fallback to parent Coingeko/.env (never bundled in frontend!)
loadLocalEnv(path.join(repoRoot, '.env'));
loadLocalEnv(path.resolve(repoRoot, '../.env'));

const PORT = Number(process.env.PORT || 4001);
const cg = new CoinGeckoClient();
const rwaIndex = new RwaMintIndex(cg);

// Popular curated Solana pay tokens for 1-click consumer selection (plus ANY of 51M+ mints via paste!)
const POPULAR_PAY_TOKENS = [
  { symbol: 'SOL', name: 'Solana', mint: WRAPPED_SOL_MINT, badge: 'Native' },
  { symbol: 'USDC', name: 'USD Coin', mint: USDC_MINT, badge: 'Stablecoin' },
  { symbol: 'BONK', name: 'Bonk', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', badge: 'Community' },
  { symbol: 'JUP', name: 'Jupiter', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', badge: 'DeFi' },
  { symbol: 'WIF', name: 'dogwifhat', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', badge: 'Meme' },
  { symbol: 'NVDAx', name: 'NVIDIA xStock', mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', badge: 'Tokenized Stock' },
];

export const app = express();
app.set('trust proxy', 1);

// Standard Solana Actions / Blinks headers: register OPTIONS preflight BEFORE global cors()
// so Blink clients always receive X-Action-Version and X-Blockchain-Ids on preflight!
const ACTIONS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Content-Encoding, Accept-Encoding',
  'Access-Control-Expose-Headers': 'X-Action-Version, X-Blockchain-Ids',
  'X-Action-Version': '2.1.3',
  'X-Blockchain-Ids': 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1', // Solana Devnet CAIP-2
};

app.options(['/actions.json', '/api/actions/pay/:id'], (_req, res) => {
  res.set(ACTIONS_HEADERS).status(204).end();
});

app.use(securityHeaders());
app.use(cors());
app.use(express.json({ limit: '100kb' }));

const apiLimiter = createRateLimiter({ windowMs: 60_000, max: 120, label: 'Talvo API' });
const createInvoiceLimiter = createRateLimiter({ windowMs: 60_000, max: 20, label: 'Invoice creation' });
app.use('/api', apiLimiter);

function getPublicBase(req) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/+$/, '');
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  return `${proto}://${req.get('host')}`;
}

function getHostedBlinkBase(req) {
  const base = getPublicBase(req);
  if (/^https:\/\//i.test(base) && !/localhost|127\.0\.0\.1/i.test(base)) {
    return base;
  }
  return (process.env.TALVO_PUBLIC_URL || 'https://talvo-pay.onrender.com').replace(/\/+$/, '');
}

function buildBlinkUrls(req, inv) {
  const baseUrl = getPublicBase(req);
  const hostedBase = getHostedBlinkBase(req);
  const qs = inv?.shareToken ? `?d=${encodeURIComponent(inv.shareToken)}` : '';
  const blinkActionUrl = `${baseUrl}/api/actions/pay/${inv.id}${qs}`;
  const hostedBlinkActionUrl = `${hostedBase}/api/actions/pay/${inv.id}${qs}`;
  const dialToBlinkUrl = `https://dial.to/?action=solana-action:${encodeURIComponent(hostedBlinkActionUrl)}`;
  return { blinkActionUrl, hostedBlinkActionUrl, dialToBlinkUrl };
}

// --- Health & Config ---

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'Talvo',
    track: 'Consumer Apps',
    attribution: COINGECKO_ATTRIBUTION,
    disclaimer: getComputedFieldDisclaimer('Talvo'),
    stats: cg.getStats(),
  });
});

app.get('/api/config', async (_req, res) => {
  try {
    // Warm RWA index in background without delaying config response
    rwaIndex.ensureLoaded().catch(() => {});
    res.json({
      currencies: SUPPORTED_FIAT_CURRENCIES,
      popularTokens: POPULAR_PAY_TOKENS,
      attribution: COINGECKO_ATTRIBUTION,
      disclaimer: getComputedFieldDisclaimer('Talvo'),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Invoices ---

app.get('/api/invoices', (_req, res) => {
  res.json({ invoices: listInvoices() });
});

app.get('/api/invoices/:id', async (req, res) => {
  try {
    const inv = getOrHydrateInvoice(req.params.id, String(req.query.d || ''));
    if (!inv) return res.status(404).json({ error: 'Invoice not found.' });

    const fx = await convertFiatToUsdc(cg, inv.fiatAmount, inv.fiatCode, { appName: 'Talvo' });
    const solanaPayUri = buildSolanaPayUri({
      recipient: inv.merchantWallet,
      solAmount: fx.settlement.solEquivalent,
      label: inv.merchantName,
      message: `${inv.itemTitle} (${fx.fiat.symbol}${inv.fiatAmount})`,
      memo: `TALVO-${inv.id}`,
    });
    const qrDataUrl = await generateQrDataUrl(solanaPayUri);
    const { blinkActionUrl, hostedBlinkActionUrl, dialToBlinkUrl } = buildBlinkUrls(req, inv);

    res.json({
      invoice: inv,
      fx,
      solanaPayUri,
      qrDataUrl,
      blinkActionUrl,
      hostedBlinkActionUrl,
      dialToBlinkUrl,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/invoices', createInvoiceLimiter, async (req, res) => {
  try {
    const inv = createInvoice(req.body || {});
    const fx = await convertFiatToUsdc(cg, inv.fiatAmount, inv.fiatCode, { appName: 'Talvo' });
    const solanaPayUri = buildSolanaPayUri({
      recipient: inv.merchantWallet,
      solAmount: fx.settlement.solEquivalent,
      label: inv.merchantName,
      message: `${inv.itemTitle} (${fx.fiat.symbol}${inv.fiatAmount})`,
      memo: `TALVO-${inv.id}`,
    });
    const qrDataUrl = await generateQrDataUrl(solanaPayUri);
    const { blinkActionUrl, hostedBlinkActionUrl, dialToBlinkUrl } = buildBlinkUrls(req, inv);

    res.status(201).json({
      invoice: inv,
      fx,
      solanaPayUri,
      qrDataUrl,
      blinkActionUrl,
      hostedBlinkActionUrl,
      dialToBlinkUrl,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Multi-Fiat FX Live Preview (for Create Link real-time rate display) ---

app.get('/api/fx-preview', async (req, res) => {
  try {
    const fiatAmount = Number(req.query.fiatAmount);
    const fiatCode = String(req.query.fiatCode || 'NGN').toUpperCase();
    const fx = await convertFiatToUsdc(cg, fiatAmount, fiatCode, { appName: 'Talvo' });
    res.json(fx);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Multi-Fiat Pay-With-Any-Token Quote + Safety Shield ---

app.get('/api/checkout/quote', async (req, res) => {
  try {
    let fiatAmount = Number(req.query.fiatAmount);
    let fiatCode = String(req.query.fiatCode || 'NGN').toUpperCase();
    let strictMerchantMode = req.query.strict !== 'false';
    let invoice = null;

    if (req.query.invoiceId) {
      invoice = getOrHydrateInvoice(String(req.query.invoiceId), String(req.query.d || ''));
      if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });
      const requestedCustom = Number(req.query.fiatAmount);
      fiatAmount =
        invoice.openAmount && Number.isFinite(requestedCustom) && requestedCustom >= 0.01 && requestedCustom <= 100_000_000
          ? Number(requestedCustom.toFixed(2))
          : invoice.fiatAmount;
      fiatCode = invoice.fiatCode;
      strictMerchantMode = invoice.strictSafety;
    }

    const payTokenMint = assertValidSolanaAddress(req.query.payMint || WRAPPED_SOL_MINT, 'payMint');
    const result = await quoteMerchantPayment(cg, rwaIndex, {
      fiatAmount,
      fiatCode,
      payTokenMint,
      strictMerchantMode,
    });

    const siblingLinks = buildSiblingLinks({
      mint: payTokenMint,
      source: 'talvo',
      brief: {
        title: `Talvo Checkout Safety Check: ${result.safety?.token?.symbol || 'Token'}`,
        verdict: result.safety?.assessment?.verdict,
        symbol: result.safety?.token?.symbol,
        mint: payTokenMint,
        headline: result.blockReason || result.safety?.assessment?.plainEnglishSummary?.[0] || 'Verified safe for checkout',
        stats: [
          { label: 'Liquidity', value: `$${(result.safety?.market?.totalReserveUsd || 0).toLocaleString()}` },
          { label: 'Safety Score', value: `${result.safety?.assessment?.score ?? 0}/100` },
          { label: 'Quote Divergence', value: `${result.quote?.divergencePct ?? 0}%` },
        ],
      },
    });

    res.json({ invoice, ...result, siblingLinks });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Standalone 3-Second Pre-Pay Token Shield ---

app.get('/api/token-check/:mint', async (req, res) => {
  try {
    const mint = assertValidSolanaAddress(req.params.mint, 'token mint');
    const [safety, ohlcvRes] = await Promise.allSettled([
      analyzeTokenSafety(cg, rwaIndex, mint, { appName: 'Talvo' }),
      cg.getTokenOhlcv(mint, { timeframe: 'hour', aggregate: 4, limit: 42 }),
    ]);

    if (safety.status !== 'fulfilled') {
      return res.status(400).json({ error: safety.reason?.message || 'Unable to inspect token.' });
    }

    const rawCandles = ohlcvRes.status === 'fulfilled' ? ohlcvRes.value.data?.data?.attributes?.ohlcv_list || [] : [];
    const sparkline = rawCandles
      .slice()
      .reverse()
      .map((c) => ({ ts: c[0] * 1000, close: Number(c[4]) }));

    const siblingLinks = buildSiblingLinks({
      mint,
      source: 'talvo',
      brief: {
        title: `${safety.value.token.symbol} Pre-Swap Shield`,
        verdict: safety.value.assessment.verdict,
        symbol: safety.value.token.symbol,
        mint,
        headline: safety.value.assessment.plainEnglishSummary[0] || '',
        stats: [
          { label: 'Liquidity', value: `$${safety.value.market.totalReserveUsd.toLocaleString()}` },
          { label: 'Top 10 Non-LP', value: `${safety.value.security.top10ExclLpPct}%` },
        ],
      },
    });

    res.json({ ...safety.value, sparkline, siblingLinks });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Fetches a REAL live newly launched thin-liquidity Solana mint so judges can test the Red BLOCKED shield live!
app.get('/api/fresh-risky-sample', async (_req, res) => {
  try {
    const newPoolsRes = await cg.getNewPools({ ttlMs: 30_000 });
    const pools = newPoolsRes.data?.data || [];
    const risky =
      pools.find((p) => Number(p?.attributes?.reserve_in_usd || 0) < 9000) || pools[0];
    if (!risky) return res.status(404).json({ error: 'No fresh Solana pools returned right now.' });
    const baseId = risky?.relationships?.base_token?.data?.id || '';
    const mint = baseId.startsWith('solana_') ? baseId.slice('solana_'.length) : baseId;
    res.json({
      mint,
      poolName: risky.attributes?.name || 'New Solana Pool',
      reserveUsd: Math.round(Number(risky.attributes?.reserve_in_usd || 0)),
      createdAt: risky.attributes?.pool_created_at || null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Real Solana Devnet Settlement Prepare & Confirm ---

app.post('/api/settlement/prepare', async (req, res) => {
  try {
    const { invoiceId, invoiceToken = '', payerAddress, paySymbol = 'SOL', customFiatAmount = null } = req.body || {};
    const inv = getOrHydrateInvoice(invoiceId, String(invoiceToken || ''));
    if (!inv) return res.status(404).json({ error: 'Invoice not found.' });
    if (inv.status === 'PAID') return res.status(409).json({ error: 'Invoice has already been settled on Devnet.' });
    const cleanPayer = assertValidSolanaAddress(payerAddress, 'payerAddress');
    const cleanSymbol = sanitizeText(paySymbol, 16).toUpperCase() || 'SOL';

    // Always recompute live FX server-side. Fixed invoices strictly ignore client amounts; open-amount tip links validate buyer input.
    const requestedCustom = Number(customFiatAmount);
    const effectiveFiatAmount =
      inv.openAmount && Number.isFinite(requestedCustom) && requestedCustom >= 0.01 && requestedCustom <= 100_000_000
        ? Number(requestedCustom.toFixed(2))
        : inv.fiatAmount;

    const fx = await convertFiatToUsdc(cg, effectiveFiatAmount, inv.fiatCode, { appName: 'Talvo' });
    const serverFiatDisplay = `${fx.fiat.symbol}${effectiveFiatAmount.toLocaleString()} ${inv.fiatCode}`;

    const prepared = await buildDevnetSettlementTx({
      payerAddress: cleanPayer,
      merchantAddress: inv.merchantWallet,
      solEquivalent: fx.settlement.solEquivalent,
      invoiceId: inv.id,
      fiatDisplay: serverFiatDisplay,
      paySymbol: cleanSymbol,
    });

    res.json({
      ...prepared,
      serverVerifiedFx: {
        fiatDisplay: serverFiatDisplay,
        usdcAmount: fx.settlement.usdcAmount,
        solEquivalent: fx.settlement.solEquivalent,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/settlement/confirm', async (req, res) => {
  try {
    const {
      invoiceId,
      invoiceToken = '',
      signature,
      payerAddress,
      paySymbol,
      payAmount,
      usdcSettled,
      fiatDisplay,
      devnetTransferSol,
      memoText,
    } = req.body || {};
    const inv = getOrHydrateInvoice(invoiceId, String(invoiceToken || ''));
    if (!inv) return res.status(404).json({ error: 'Invoice not found.' });
    if (inv.status === 'PAID') return res.status(409).json({ error: 'Invoice is already settled.' });

    const cleanSig = String(signature || '').trim();
    if (!cleanSig) {
      return res.status(400).json({ error: 'A verified Solana Devnet transaction signature is required.' });
    }

    const verification = await verifyDevnetSignature(cleanSig);
    if (!verification.verified) {
      return res.status(400).json({
        error: `Transaction signature could not be verified on Solana Devnet (${verification.confirmationStatus}). Invoice remains OPEN.`,
        verification,
      });
    }

    const cleanSymbol = sanitizeText(paySymbol || 'SOL', 16).toUpperCase();
    const cleanFiatDisplay = sanitizeText(fiatDisplay || `${inv.fiatAmount} ${inv.fiatCode}`, 48);
    const cleanMemo = sanitizeText(
      memoText || `TALVO|inv:${inv.id}|fiat:${cleanFiatDisplay}|pay:${cleanSymbol}|settle:USDC`,
      180
    );
    const safeDevnetSol =
      Number.isFinite(Number(devnetTransferSol)) && Number(devnetTransferSol) > 0
        ? Number(Number(devnetTransferSol).toFixed(6))
        : 0.02;

    const updated = markInvoicePaid(invoiceId, {
      signature: cleanSig,
      payerAddress: payerAddress ? assertValidSolanaAddress(payerAddress, 'payerAddress') : 'Verified Devnet Payer',
      merchantWallet: inv.merchantWallet,
      paySymbol: cleanSymbol,
      payAmount: Number.isFinite(Number(payAmount)) && Number(payAmount) > 0 ? Number(payAmount) : null,
      usdcSettled: Number.isFinite(Number(usdcSettled)) && Number(usdcSettled) > 0 ? Number(usdcSettled) : null,
      fiatDisplay: cleanFiatDisplay,
      devnetTransferSol: safeDevnetSol,
      memoText: cleanMemo,
      solscanUrl: `https://solscan.io/tx/${cleanSig}?cluster=devnet`,
      solanaExplorerUrl: `https://explorer.solana.com/tx/${cleanSig}?cluster=devnet`,
      demoMode: false,
      verification,
    });

    res.json({ invoice: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Official Solana Actions / Blinks Spec Endpoints ---

app.get('/actions.json', (_req, res) => {
  res.set(ACTIONS_HEADERS).json({
    rules: [
      { pathPattern: '/pay/*', apiPath: '/api/actions/pay/*' },
      { pathPattern: '/api/actions/pay/*', apiPath: '/api/actions/pay/*' },
    ],
  });
});

app.get('/api/actions/pay/:id', async (req, res) => {
  try {
    const token = String(req.query.d || '');
    const inv = getOrHydrateInvoice(req.params.id, token);
    if (!inv) return res.set(ACTIONS_HEADERS).status(404).json({ message: 'Invoice not found' });

    const fx = await convertFiatToUsdc(cg, inv.fiatAmount, inv.fiatCode, { appName: 'Talvo' });
    const baseUrl = getPublicBase(req);
    const dSuffix = inv.shareToken ? `&d=${encodeURIComponent(inv.shareToken)}` : '';
    const usdcShort = Number(fx.settlement.usdcAmount || 0).toFixed(2);
    const solShort = Number(fx.settlement.solEquivalent || 0).toFixed(4);

    res.set(ACTIONS_HEADERS).json({
      type: 'action',
      icon: `${baseUrl}/talvo-blink-icon.svg`,
      title: `Pay ${inv.merchantName} (${fx.fiat.symbol}${inv.fiatAmount.toLocaleString()} ${inv.fiatCode})`,
      description: `${inv.itemTitle}. Live CoinGecko FX rate: ~${usdcShort} USDC (~${solShort} SOL). Protected by Talvo Pre-Pay Safety Shield. Data by CoinGecko API.`,
      label: `Pay ${fx.fiat.symbol}${inv.fiatAmount.toLocaleString()} (${usdcShort} USDC)`,
      links: {
        actions: [
          {
            label: `Pay in SOL (~${solShort} SOL)`,
            href: `${baseUrl}/api/actions/pay/${inv.id}?symbol=SOL${dSuffix}`,
          },
          {
            label: `Verify & Pay (${usdcShort} USDC)`,
            href: `${baseUrl}/api/actions/pay/${inv.id}?symbol=USDC${dSuffix}`,
          },
        ],
      },
    });
  } catch (err) {
    res.set(ACTIONS_HEADERS).status(500).json({ message: err.message });
  }
});

app.post('/api/actions/pay/:id', async (req, res) => {
  try {
    const inv = getOrHydrateInvoice(req.params.id, String(req.query.d || ''));
    if (!inv) return res.set(ACTIONS_HEADERS).status(404).json({ message: 'Invoice not found' });
    if (inv.status === 'PAID') return res.set(ACTIONS_HEADERS).status(409).json({ message: 'Invoice already paid' });

    const account = assertValidSolanaAddress(req.body?.account, 'payer account public key');

    const fx = await convertFiatToUsdc(cg, inv.fiatAmount, inv.fiatCode, { appName: 'Talvo' });
    const paySymbol = sanitizeText(req.query.symbol || 'SOL', 16).toUpperCase() || 'SOL';

    const prepared = await buildDevnetSettlementTx({
      payerAddress: account,
      merchantAddress: inv.merchantWallet,
      solEquivalent: fx.settlement.solEquivalent,
      invoiceId: inv.id,
      fiatDisplay: `${inv.fiatAmount} ${inv.fiatCode}`,
      paySymbol,
    });

    res.set(ACTIONS_HEADERS).json({
      transaction: prepared.transactionBase64,
      message: `Talvo settled ${fx.fiat.symbol}${inv.fiatAmount.toLocaleString()} ${inv.fiatCode} (~${fx.settlement.usdcAmount} USDC) for ${inv.merchantName}. Data by CoinGecko API.`,
    });
  } catch (err) {
    res.set(ACTIONS_HEADERS).status(400).json({ message: err.message });
  }
});

// Serve production Vite build when present (supports single-service Render deploys cleanly)
const distDir = path.join(repoRoot, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path === '/actions.json') return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use(apiNotFoundHandler);
app.use(apiErrorHandler);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  app.listen(PORT, () => {
    console.log(`Talvo API listening on http://localhost:${PORT} (Data by CoinGecko API)`);
  });
}
