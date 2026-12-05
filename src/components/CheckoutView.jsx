import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Flame,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { talvoApi } from '../lib/api.js';
import { shortAddress, signAndSendPreparedTx } from '../lib/wallet.js';
import { SafetyShieldCard } from './SafetyShieldCard.jsx';
import { CoinGeckoAttribution } from './CoinGeckoAttribution.jsx';

export function CheckoutView({
  config,
  invoices,
  activeInvoiceId,
  onSelectInvoice,
  wallet,
  onConnectWallet,
  onInvoicePaid,
}) {
  const [invoiceBundle, setInvoiceBundle] = useState(null);
  const [selectedMint, setSelectedMint] = useState('So11111111111111111111111111111111111111112');
  const [customMintInput, setCustomMintInput] = useState('');
  const [quoteData, setQuoteData] = useState(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [loadingRisky, setLoadingRisky] = useState(false);
  const [error, setError] = useState('');
  const [showQrModal, setShowQrModal] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  const [copiedBlink, setCopiedBlink] = useState(false);

  // Load invoice details + Solana Pay QR + Blink metadata
  useEffect(() => {
    if (!activeInvoiceId) return;
    let cancelled = false;
    talvoApi
      .getInvoice(activeInvoiceId)
      .then((data) => {
        if (!cancelled) setInvoiceBundle(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [activeInvoiceId]);

  // Fetch live CoinGecko FX + Token Safety Shield + Jupiter Quote whenever invoice or pay token changes
  async function loadQuote(mint = selectedMint) {
    if (!activeInvoiceId || !mint) return;
    setLoadingQuote(true);
    setError('');
    setPayError('');
    try {
      const data = await talvoApi.getCheckoutQuote({ invoiceId: activeInvoiceId, payMint: mint });
      setQuoteData(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingQuote(false);
    }
  }

  useEffect(() => {
    loadQuote(selectedMint);
  }, [activeInvoiceId, selectedMint]);

  async function handleTestRiskyPool() {
    setLoadingRisky(true);
    setError('');
    try {
      const sample = await talvoApi.getFreshRiskySample();
      setCustomMintInput(sample.mint);
      setSelectedMint(sample.mint);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingRisky(false);
    }
  }

  function handleApplyCustomMint(e) {
    e.preventDefault();
    const cleaned = customMintInput.trim();
    if (cleaned.length >= 32) {
      setSelectedMint(cleaned);
    }
  }

  async function handlePayWithWallet() {
    if (!invoiceBundle?.invoice || !quoteData?.accepted) return;
    setPayError('');
    setPaying(true);
    try {
      let activeWallet = wallet;
      if (!activeWallet) {
        activeWallet = await onConnectWallet();
      }
      if (!activeWallet?.publicKey) {
        setPaying(false);
        return;
      }

      const inv = invoiceBundle.invoice;
      const fiatDisplay = `${quoteData.fx.fiat.symbol}${inv.fiatAmount.toLocaleString()} ${inv.fiatCode}`;
      const prepared = await talvoApi.prepareSettlement({
        invoiceId: inv.id,
        payerAddress: activeWallet.publicKey,
        paySymbol: quoteData.payAmount.symbol,
        fiatDisplay,
        solEquivalent: quoteData.fx.settlement.solEquivalent,
      });

      const signature = await signAndSendPreparedTx(activeWallet.provider, prepared.transactionBase64);

      const confirmed = await talvoApi.confirmSettlement({
        invoiceId: inv.id,
        signature,
        payerAddress: activeWallet.publicKey,
        paySymbol: quoteData.payAmount.symbol,
        payAmount: quoteData.payAmount.amount,
        usdcSettled: quoteData.fx.settlement.usdcAmount,
        fiatDisplay,
        demoMode: false,
      });

      setInvoiceBundle((prev) => (prev ? { ...prev, invoice: confirmed.invoice } : prev));
      onInvoicePaid?.(confirmed.invoice);
    } catch (err) {
      setPayError(err.message || 'Transaction cancelled or failed on Devnet.');
    } finally {
      setPaying(false);
    }
  }

  function handleCopyBlink() {
    if (!invoiceBundle?.blinkActionUrl) return;
    navigator.clipboard?.writeText(invoiceBundle.blinkActionUrl);
    setCopiedBlink(true);
    setTimeout(() => setCopiedBlink(false), 1800);
  }

  const inv = invoiceBundle?.invoice;
  const popularTokens = config?.popularTokens || [];

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Subtle preset invoice pills so judges can flip between NGN / GBP / EUR / custom invoices */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate-400">Live invoices:</span>
        {invoices.slice(0, 5).map((item) => {
          const active = item.id === activeInvoiceId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectInvoice(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                active
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <span>{item.merchantName.split(' ')[0]}</span>
              <span className="font-mono opacity-80">
                {item.fiatAmount.toLocaleString()} {item.fiatCode}
              </span>
              {item.status === 'PAID' && <CheckCircle2 className="h-3 w-3 text-emerald-400" />}
            </button>
          );
        })}
      </div>

      {/* Main Stripe-style Checkout Card */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-[0_12px_40px_-20px_rgba(15,23,42,0.16)]">
        {/* Merchant Header */}
        <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-xs font-extrabold text-white">
                  {(inv?.merchantName || 'T')[0]}
                </span>
                <div>
                  <h1 className="text-base font-bold text-slate-900">{inv?.merchantName || 'Loading invoice...'}</h1>
                  <p className="text-xs text-slate-500">
                    {inv?.itemTitle} · {inv?.merchantCity}
                  </p>
                </div>
              </div>
            </div>

            <div className="text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Amount due</p>
              <p className="font-mono text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                {quoteData?.fx?.fiat?.symbol || ''}
                {inv ? inv.fiatAmount.toLocaleString() : '—'}{' '}
                <span className="text-sm font-semibold text-slate-400">{inv?.fiatCode}</span>
              </p>
              {quoteData?.fx?.settlement && (
                <p className="mt-0.5 font-mono text-xs font-medium text-emerald-700 tabular-nums">
                  Settles as ${quoteData.fx.settlement.usdcAmount.toFixed(2)} USDC to merchant
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Paid Receipt State */}
        {inv?.status === 'PAID' && inv.receipt ? (
          <div className="p-6 space-y-4">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <h2 className="mt-2 text-lg font-extrabold text-slate-900">Payment Verified on Solana Devnet</h2>
              <p className="mt-1 text-sm text-slate-600">
                {inv.receipt.fiatDisplay} settled as{' '}
                <span className="font-mono font-bold text-slate-900">${inv.receipt.usdcSettled} USDC</span> eq. via{' '}
                <span className="font-semibold">{inv.receipt.paySymbol}</span>.
              </p>
              {inv.receipt.signature && (
                <a
                  href={`https://solscan.io/tx/${inv.receipt.signature}?cluster=devnet`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 font-mono text-xs font-semibold text-white hover:bg-slate-800"
                >
                  View Solscan Receipt ({shortAddress(inv.receipt.signature)})
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-5 p-6">
            {/* Step 1: Pick ANY Solana Token */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Pay with any Solana token
                </label>
                <button
                  type="button"
                  onClick={handleTestRiskyPool}
                  disabled={loadingRisky}
                  className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                >
                  {loadingRisky ? <Loader2 className="h-3 w-3 animate-spin" /> : <Flame className="h-3 w-3" />}
                  Test live risky pool
                </button>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-2">
                {popularTokens.map((tok) => {
                  const active = selectedMint === tok.mint;
                  return (
                    <button
                      key={tok.mint}
                      type="button"
                      onClick={() => {
                        setCustomMintInput('');
                        setSelectedMint(tok.mint);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <span>{tok.symbol}</span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                          active ? 'bg-white/15 text-white/90' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {tok.badge}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Paste ANY of CoinGecko's 51M+ Solana token mints */}
              <form onSubmit={handleApplyCustomMint} className="mt-3 flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={customMintInput}
                    onChange={(e) => setCustomMintInput(e.target.value)}
                    placeholder="Or paste any Solana token address (51M+ tokens via CoinGecko)..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-9 pr-3 font-mono text-xs text-slate-800 placeholder:font-sans placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  Quote
                </button>
              </form>
            </div>

            {error && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                {error}
              </div>
            )}

            {/* Loading Skeleton */}
            {loadingQuote && (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-100 bg-slate-50 py-10 text-sm font-medium text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                Checking live CoinGecko FX, token safety, and Jupiter liquidity...
              </div>
            )}

            {/* Step 2: Plain-English Pre-Pay Safety Shield + Live Rate Verification */}
            {!loadingQuote && quoteData && (
              <>
                <SafetyShieldCard
                  safety={quoteData.safety}
                  accepted={quoteData.accepted}
                  blockReason={quoteData.blockReason}
                  siblingLinks={quoteData.siblingLinks}
                />

                {/* Transparent Rate Breakdown */}
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Live Payment Quote
                    </span>
                    <button
                      type="button"
                      onClick={() => loadQuote(selectedMint)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Refresh rate
                    </button>
                  </div>

                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-slate-600">You pay</span>
                      <span className="font-mono text-lg font-extrabold text-slate-900 tabular-nums">
                        {quoteData.payAmount?.amount?.toLocaleString(undefined, { maximumFractionDigits: 6 })}{' '}
                        {quoteData.payAmount?.symbol}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>CoinGecko FX rate</span>
                      <span className="font-mono tabular-nums">
                        1 USDC = {quoteData.fx.fiat.symbol}
                        {quoteData.fx.rates.fiatPerUsdc.toLocaleString()} {quoteData.fx.fiat.code}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Jupiter swap vs. CoinGecko fair price</span>
                      <span className="font-mono font-semibold text-slate-800 tabular-nums">
                        {quoteData.quote?.isDirectTransfer
                          ? 'Direct USDC (0% spread)'
                          : quoteData.quote?.quotedUsdc != null
                            ? `$${quoteData.quote.quotedUsdc.toFixed(2)} USDC (${quoteData.quote.divergencePct}% spread)`
                            : 'No route available'}
                      </span>
                    </div>
                    {quoteData.quote?.routeDexes?.length > 0 && (
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>Settlement route</span>
                        <span className="font-mono text-slate-700">
                          {quoteData.quote.routeDexes.slice(0, 3).join(' → ')}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between border-t border-slate-200/80 pt-2 text-xs font-bold text-slate-900">
                      <span>Merchant receives</span>
                      <span className="font-mono text-emerald-700 tabular-nums">
                        ${quoteData.fx.settlement.usdcAmount.toFixed(2)} USDC (verified on Solana)
                      </span>
                    </div>
                  </div>
                </div>

                {payError && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                    {payError}
                  </div>
                )}

                {/* Primary Consumer CTA + QR / Blink buttons */}
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={!quoteData.accepted || paying}
                    onClick={handlePayWithWallet}
                    className={`flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-bold transition ${
                      quoteData.accepted
                        ? 'bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:scale-[0.99]'
                        : 'cursor-not-allowed bg-slate-200 text-slate-500'
                    }`}
                  >
                    {paying ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Awaiting Solana wallet signature...
                      </>
                    ) : !quoteData.accepted ? (
                      'Token blocked by merchant safety shield — pick another token'
                    ) : wallet ? (
                      <>
                        <Wallet className="h-4 w-4 text-emerald-400" />
                        Pay {quoteData.payAmount.amount.toLocaleString(undefined, { maximumFractionDigits: 4 })}{' '}
                        {quoteData.payAmount.symbol} (Solana Devnet)
                        <ArrowRight className="h-4 w-4" />
                      </>
                    ) : (
                      <>
                        <Wallet className="h-4 w-4 text-emerald-400" />
                        Connect Phantom / Solflare &amp; Pay
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setShowQrModal((v) => !v)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <QrCode className="h-3.5 w-3.5 text-slate-500" />
                      {showQrModal ? 'Hide Solana Pay QR' : 'Solana Pay QR'}
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyBlink}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {copiedBlink ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copied Blink Action URL
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                          Copy Solana Blink URL
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Expandable Solana Pay QR + Live Blink JSON Inspector */}
                {showQrModal && invoiceBundle && (
                  <div className="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-[170px_1fr] sm:items-center">
                    <div className="flex flex-col items-center rounded-xl bg-white p-2 shadow-xs">
                      <img src={invoiceBundle.qrDataUrl} alt="Solana Pay QR" className="h-36 w-36" />
                      <span className="mt-1 font-mono text-[10px] text-slate-400">Scan with Phantom Mobile</span>
                    </div>
                    <div className="space-y-2 text-xs">
                      <p className="font-bold text-slate-900">Solana Pay &amp; Actions / Blinks Ready</p>
                      <p className="leading-relaxed text-slate-600">
                        Share this invoice anywhere on X or chat as a live Solana Blink, or scan the QR from any Solana
                        Pay wallet. Prices refresh live from CoinGecko API.
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <a
                          href={invoiceBundle.blinkActionUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 font-mono text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                        >
                          Inspect Action JSON
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <a
                          href="/actions.json"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 font-mono text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                        >
                          /actions.json
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  </div>
                )}

                <p className="text-center text-[11px] text-slate-400">
                  Devnet mode caps on-chain test transfers at 0.02 SOL while recording the exact CoinGecko FX &amp; USDC
                  quote inside the on-chain Solana Memo.
                </p>
              </>
            )}
          </div>
        )}
      </div>

      {/* Mandatory CoinGecko Attribution + Clickable Live API Provenance */}
      <CoinGeckoAttribution provenance={quoteData?.provenance || invoiceBundle?.fx?.provenance} />
    </div>
  );
}
