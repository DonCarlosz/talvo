import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  Flame,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  Search,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { talvoApi } from '../lib/api.js';
import { shortAddress, signAndSendPreparedTx } from '../lib/wallet.js';
import { useLivePolling } from '../lib/useLivePolling.js';
import { LivePulseBar } from './LivePulseBar.jsx';
import { SafetyShieldCard } from './SafetyShieldCard.jsx';
import { CoinGeckoAttribution } from './CoinGeckoAttribution.jsx';

export function CheckoutView({
  config,
  invoices,
  activeInvoiceId,
  activeInvoiceToken = '',
  initialPayMint = '',
  onPayMintChange,
  onSelectInvoice,
  onOpenCreateLink,
  wallet,
  onConnectWallet,
  onInvoicePaid,
}) {
  const [invoiceBundle, setInvoiceBundle] = useState(null);
  const [customOpenAmount, setCustomOpenAmount] = useState('');
  const [selectedMint, setSelectedMint] = useState(
    initialPayMint || 'So11111111111111111111111111111111111111112'
  );
  const [customMintInput, setCustomMintInput] = useState('');
  const [quoteData, setQuoteData] = useState(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [loadingRisky, setLoadingRisky] = useState(false);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  const [copiedBlink, setCopiedBlink] = useState(false);
  const [pricePulse, setPricePulse] = useState('');
  const quoteReqIdRef = useRef(0);
  const prevPriceRef = useRef(null);

  const localInvoice = invoices.find((i) => i.id === activeInvoiceId);
  const resolvedToken = activeInvoiceToken || localInvoice?.shareToken || '';

  useEffect(() => {
    if (!activeInvoiceId) return;
    let cancelled = false;
    talvoApi
      .getInvoice(activeInvoiceId, resolvedToken)
      .then((data) => {
        if (!cancelled) setInvoiceBundle(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [activeInvoiceId, resolvedToken]);

  const serverInv = invoiceBundle?.invoice;
  const inv =
    serverInv && serverInv.status !== 'PAID' && localInvoice?.status === 'PAID' && localInvoice?.receipt
      ? { ...serverInv, status: 'PAID', receipt: localInvoice.receipt }
      : serverInv || localInvoice || null;

  useEffect(() => {
    if (inv?.openAmount) {
      setCustomOpenAmount(String(inv.fiatAmount || 15));
    } else {
      setCustomOpenAmount('');
    }
  }, [inv?.id, inv?.openAmount, inv?.fiatAmount]);

  const parsedCustomAmt = Number(customOpenAmount);
  const effectiveFiatAmount =
    inv?.openAmount && Number.isFinite(parsedCustomAmt) && parsedCustomAmt >= 0.01 && parsedCustomAmt <= 100_000_000
      ? Number(parsedCustomAmt.toFixed(2))
      : inv?.fiatAmount || 0;

  async function loadQuote(mint = selectedMint, { silent = false, amountOverride = null } = {}) {
    if (!activeInvoiceId || !mint) return false;
    const reqId = ++quoteReqIdRef.current;
    if (!silent) {
      setLoadingQuote(true);
      setError('');
      setPayError('');
      prevPriceRef.current = null;
    }
    const quoteFiatAmt =
      inv?.openAmount
        ? amountOverride ?? (Number.isFinite(parsedCustomAmt) && parsedCustomAmt >= 0.01 ? parsedCustomAmt : inv.fiatAmount)
        : undefined;
    try {
      const [data, freshBundle] = await Promise.all([
        talvoApi.getCheckoutQuote({
          invoiceId: activeInvoiceId,
          invoiceToken: resolvedToken,
          fiatAmount: quoteFiatAmt,
          payMint: mint,
        }),
        silent ? talvoApi.getInvoice(activeInvoiceId, resolvedToken).catch(() => null) : Promise.resolve(null),
      ]);
      if (reqId !== quoteReqIdRef.current) return false;

      const nextPrice = data?.safety?.market?.priceUsd;
      if (silent && prevPriceRef.current != null && nextPrice != null && nextPrice !== prevPriceRef.current) {
        setPricePulse(nextPrice > prevPriceRef.current ? 'up' : 'down');
        setTimeout(() => setPricePulse(''), 1400);
      }
      if (nextPrice != null) prevPriceRef.current = nextPrice;

      setQuoteData(data);
      if (freshBundle) {
        setInvoiceBundle(freshBundle);
        if (freshBundle.invoice?.status === 'PAID' && inv?.status !== 'PAID') {
          onInvoicePaid?.(freshBundle.invoice);
        }
      }
      if (!silent) livePoll.markUpdated();
      return true;
    } catch (err) {
      if (reqId !== quoteReqIdRef.current) return false;
      if (!silent) {
        setQuoteData(null);
        setError(err.message);
      }
      return false;
    } finally {
      if (!silent && reqId === quoteReqIdRef.current) {
        setLoadingQuote(false);
      }
    }
  }

  const livePoll = useLivePolling(() => loadQuote(selectedMint, { silent: true }), {
    intervalMs: 15_000,
    enabled: Boolean(activeInvoiceId && selectedMint && !paying && inv?.status !== 'PAID'),
  });

  useEffect(() => {
    if (initialPayMint && initialPayMint !== selectedMint) {
      setSelectedMint(initialPayMint);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPayMint]);

  useEffect(() => {
    loadQuote(selectedMint, { silent: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeInvoiceId, selectedMint]);

  useEffect(() => {
    if (!inv?.openAmount) return undefined;
    const amt = Number(customOpenAmount);
    if (!Number.isFinite(amt) || amt < 0.01) return undefined;
    const t = setTimeout(() => {
      loadQuote(selectedMint, { silent: false, amountOverride: amt });
    }, 320);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customOpenAmount, inv?.openAmount]);

  function selectPayToken(mint) {
    setSelectedMint(mint);
    onPayMintChange?.(mint);
  }

  async function handleTestRiskyPool() {
    setLoadingRisky(true);
    setError('');
    try {
      const sample = await talvoApi.getFreshRiskySample();
      setCustomMintInput(sample.mint);
      selectPayToken(sample.mint);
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
      selectPayToken(cleaned);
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
      const amtToSettle = inv.openAmount ? effectiveFiatAmount : inv.fiatAmount;
      const fiatDisplay = `${quoteData.fx.fiat.symbol}${amtToSettle.toLocaleString()} ${inv.fiatCode}`;
      const prepared = await talvoApi.prepareSettlement({
        invoiceId: inv.id,
        invoiceToken: resolvedToken || inv.shareToken || '',
        payerAddress: activeWallet.publicKey,
        paySymbol: quoteData.payAmount.symbol,
        fiatDisplay,
        customFiatAmount: inv.openAmount ? amtToSettle : null,
        solEquivalent: quoteData.fx.settlement.solEquivalent,
      });

      const signature = await signAndSendPreparedTx(activeWallet.provider, prepared.transactionBase64);

      const confirmed = await talvoApi.confirmSettlement({
        invoiceId: inv.id,
        invoiceToken: resolvedToken || inv.shareToken || '',
        signature,
        payerAddress: activeWallet.publicKey,
        paySymbol: quoteData.payAmount.symbol,
        payAmount: quoteData.payAmount.amount,
        usdcSettled: quoteData.fx.settlement.usdcAmount,
        fiatDisplay,
        devnetTransferSol: prepared.devnetTransferSol,
        memoText: prepared.memoText,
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

  const popularTokens = config?.popularTokens || [];

  return (
    <div className="space-y-5">
      {/* Clear Plain-English Page Context Banner */}
      <div className="rounded-2xl border border-[#DCE7E3] bg-white px-4 py-3 text-xs text-[#3B524D] sm:px-5">
        <span className="font-bold text-[#0F1F1C]">Pay-With-Any-Token Merchant Checkout:</span>{' '}
        Pick any Solana token below to pay a merchant&apos;s local fiat bill. Talvo verifies live CoinGecko FX rates,
        checks token safety before checkout, and stamps the verified quote onto Solana Devnet.
      </div>

      {/* Live Invoice Switcher Bar + Async Live Price Pulse */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[#526863]">Live invoices:</span>
          {invoices.slice(0, 6).map((item) => {
            const active = item.id === activeInvoiceId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectInvoice(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[#059669] text-white'
                    : 'border border-[#DCE7E3] bg-white text-[#526863] hover:border-[#059669] hover:text-[#0F1F1C]'
                }`}
              >
                <span>{item.merchantName.split(' ')[0]}</span>
                <span className="font-mono opacity-85">
                  {item.fiatAmount.toLocaleString()} {item.fiatCode}
                </span>
                {item.openAmount && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                      active ? 'bg-white/20 text-white' : 'bg-[#ECF4F1] text-[#059669]'
                    }`}
                  >
                    Open
                  </span>
                )}
                {item.status === 'PAID' && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-200" />}
              </button>
            );
          })}
        </div>
        <LivePulseBar
          label="Live FX & Quote"
          intervalSec={15}
          isSyncing={livePoll.isSyncing}
          paused={livePoll.paused}
          secondsAgo={livePoll.secondsAgo}
          onTogglePause={livePoll.togglePaused}
          onRefreshNow={livePoll.triggerSync}
        />
      </div>

      {/* Spacious 2-Column Desktop Checkout Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* LEFT COLUMN (7/12): Merchant Summary, Token Selector, QR & Blink */}
        <div className="space-y-6 lg:col-span-7">
          <div className="mint-card overflow-hidden rounded-3xl">
            {/* Merchant Header */}
            <div className="border-b border-[#DCE7E3] bg-[#ECF4F1]/65 px-4 py-4 sm:px-6 sm:py-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#059669] text-sm font-extrabold text-white">
                    {(inv?.merchantName || 'T')[0]}
                  </span>
                  <div>
                    <h1 className="text-lg font-extrabold text-[#0F1F1C]">{inv?.merchantName || 'Loading invoice...'}</h1>
                    <p className="text-xs text-[#526863]">
                      {inv?.itemTitle} · {inv?.merchantCity}
                    </p>
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <div className="flex items-center gap-1.5 sm:justify-end">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#526863]">
                      {inv?.openAmount ? 'Open amount (Enter any price)' : 'Amount due'}
                    </p>
                    {inv?.openAmount && (
                      <span className="rounded-full bg-[#059669]/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#059669]">
                        Editable
                      </span>
                    )}
                  </div>

                  {inv?.openAmount && inv.status !== 'PAID' ? (
                    <div className="mt-1.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 sm:justify-end">
                        <span className="font-mono text-lg font-extrabold text-[#526863]">
                          {quoteData?.fx?.fiat?.symbol || '$'}
                        </span>
                        <input
                          type="number"
                          step="any"
                          min="0.01"
                          value={customOpenAmount}
                          onChange={(e) => setCustomOpenAmount(e.target.value)}
                          aria-label="Custom payment amount"
                          className="w-32 rounded-xl border border-[#059669]/45 bg-white px-3 py-1 text-right font-mono text-xl font-extrabold text-[#0F1F1C] tabular-nums focus:border-[#059669] focus:outline-none"
                        />
                        <span className="text-xs font-bold text-[#526863]">{inv.fiatCode}</span>
                      </div>
                      <div className="flex flex-wrap gap-1 sm:justify-end">
                        {[5, 15, 50, 100].map((presetAmt) => {
                          const scale = inv.fiatCode === 'NGN' ? 1000 : inv.fiatCode === 'JPY' ? 100 : 1;
                          const val = presetAmt * scale;
                          return (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setCustomOpenAmount(String(val))}
                              className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold transition cursor-pointer ${
                                Number(customOpenAmount) === val
                                  ? 'bg-[#059669] text-white'
                                  : 'border border-[#DCE7E3] bg-white text-[#526863] hover:border-[#059669]'
                              }`}
                            >
                              {quoteData?.fx?.fiat?.symbol || ''}
                              {val.toLocaleString()}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <p className="font-mono text-2xl font-extrabold tracking-tight text-[#0F1F1C] tabular-nums">
                      {quoteData?.fx?.fiat?.symbol || ''}
                      {inv ? effectiveFiatAmount.toLocaleString() : '...'}{' '}
                      <span className="text-sm font-semibold text-[#526863]">{inv?.fiatCode}</span>
                    </p>
                  )}

                  {quoteData?.fx?.settlement && (
                    <p className="mt-1 font-mono text-xs font-semibold text-[#059669] tabular-nums">
                      Settles as ${quoteData.fx.settlement.usdcAmount.toFixed(2)} USDC to merchant
                    </p>
                  )}

                  {inv && !inv.openAmount && inv.status !== 'PAID' && (
                    <p className="mt-1 text-[11px] text-[#526863]">
                      Merchant-locked invoice ·{' '}
                      <button
                        type="button"
                        onClick={onOpenCreateLink}
                        className="font-semibold text-[#059669] hover:underline cursor-pointer"
                      >
                        Set your own price -&gt;
                      </button>
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Token Picker */}
            <div className="space-y-4 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold uppercase tracking-wider text-[#526863]">
                  Step 1: Choose any Solana token to pay with
                </label>
                <button
                  type="button"
                  onClick={handleTestRiskyPool}
                  disabled={loadingRisky}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-[#E11D48] transition hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
                >
                  {loadingRisky ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Flame className="h-3.5 w-3.5" />}
                  Test live risky pool
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {popularTokens.map((tok) => {
                  const active = selectedMint === tok.mint;
                  return (
                    <button
                      key={tok.mint}
                      type="button"
                      onClick={() => {
                        setCustomMintInput('');
                        selectPayToken(tok.mint);
                      }}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-bold transition cursor-pointer ${
                        active
                          ? 'border-[#059669] bg-[#059669] text-white'
                          : 'border-[#DCE7E3] bg-[#F6F9F8] text-[#0F1F1C] hover:border-[#059669] hover:bg-[#ECF4F1]'
                      }`}
                    >
                      <span>{tok.symbol}</span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          active ? 'bg-white/20 text-white' : 'bg-white text-[#526863]'
                        }`}
                      >
                        {tok.badge}
                      </span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleApplyCustomMint} className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#526863]" />
                  <input
                    type="text"
                    value={customMintInput}
                    onChange={(e) => setCustomMintInput(e.target.value)}
                    placeholder="Or paste any Solana token mint address (51M+ tokens via CoinGecko)..."
                    className="w-full rounded-xl border border-[#DCE7E3] bg-[#F6F9F8] py-2.5 pl-10 pr-3 font-mono text-xs text-[#0F1F1C] placeholder:font-sans placeholder:text-[#526863]/70 focus:border-[#059669] focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-xl border border-[#DCE7E3] bg-white px-5 py-2.5 text-xs font-bold text-[#0F1F1C] transition hover:border-[#059669] hover:bg-[#ECF4F1] cursor-pointer"
                >
                  Quote Token
                </button>
              </form>
            </div>
          </div>

          {/* Always-Accessible Solana Pay QR & Blinks Card */}
          {invoiceBundle && (
            <div className="mint-card rounded-3xl p-6">
              <div className="grid gap-5 sm:grid-cols-[164px_1fr] sm:items-center">
                <div className="flex flex-col items-center rounded-2xl border border-[#DCE7E3] bg-[#F6F9F8] p-2.5">
                  <img src={invoiceBundle.qrDataUrl} alt="Solana Pay QR" className="h-36 w-36 rounded-lg bg-white p-1" />
                  <span className="mt-1.5 font-mono text-[10px] font-medium text-[#526863]">Scan with Phantom Mobile</span>
                </div>
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <QrCode className="h-4 w-4 text-[#059669]" />
                    <h2 className="text-sm font-extrabold text-[#0F1F1C]">Solana Pay QR &amp; Shareable Blinks</h2>
                  </div>
                  <p className="text-xs leading-relaxed text-[#526863]">
                    Share this checkout link directly on X or messaging apps as a live Solana Blink, or scan the QR from
                    any Solana Pay mobile wallet. FX rates refresh live from CoinGecko API.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {invoiceBundle.dialToBlinkUrl && (
                      <a
                        href={invoiceBundle.dialToBlinkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#047857]"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Preview Live Blink on dial.to
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleCopyBlink}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#ECF4F1] px-3.5 py-2 text-xs font-bold text-[#059669] transition hover:bg-[#DCECE6] cursor-pointer"
                    >
                      {copiedBlink ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Copied Blink Action URL
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5" />
                          Copy Blink URL
                        </>
                      )}
                    </button>
                    <a
                      href={invoiceBundle.blinkActionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-[#DCE7E3] bg-white px-3 py-2 font-mono text-[11px] font-semibold text-[#0F1F1C] hover:border-[#059669]"
                    >
                      Action JSON
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <a
                      href="/actions.json"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-[#DCE7E3] bg-white px-3 py-2 font-mono text-[11px] font-semibold text-[#0F1F1C] hover:border-[#059669]"
                    >
                      /actions.json
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN (5/12): Live Safety Shield, Verified Quote & Pay Action */}
        <div className="space-y-5 lg:col-span-5">
          {inv?.status === 'PAID' && inv.receipt ? (
            <div className="mint-card rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#ECF4F1] text-[#059669]">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <span className="inline-block rounded-full bg-[#059669] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide text-white">
                    Verified on Solana Devnet
                  </span>
                  <h2 className="mt-1 text-lg font-extrabold text-[#0F1F1C]">
                    What Just Happened On-Chain
                  </h2>
                  <p className="mt-0.5 text-xs text-[#526863]">
                    {inv.receipt.fiatDisplay} settled as{' '}
                    <span className="font-mono font-bold text-[#0F1F1C]">
                      ${Number(inv.receipt.usdcSettled || 0).toFixed(2)} USDC
                    </span>{' '}
                    quoted via <span className="font-semibold text-[#0F1F1C]">{inv.receipt.paySymbol}</span>.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 rounded-2xl border border-[#DCE7E3] bg-[#F6F9F8] p-4 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-semibold text-[#526863]">1. Devnet SOL Transfer</span>
                  <span className="text-right font-mono font-bold text-[#0F1F1C]">
                    {inv.receipt.devnetTransferSol ?? 0.02} SOL sent
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-[#526863]">
                  Your wallet sent a real Devnet test transfer (capped at 0.02 SOL so faucet balances last) directly to
                  the merchant wallet{' '}
                  <span className="font-mono font-semibold text-[#0F1F1C]">
                    {shortAddress(inv.receipt.merchantWallet || inv.merchantWallet)}
                  </span>
                  .
                </p>

                <div className="border-t border-[#DCE7E3] pt-2.5">
                  <div className="font-semibold text-[#526863]">2. Permanent On-Chain Solana Memo</div>
                  <p className="mt-0.5 text-[11px] text-[#526863]">
                    The same transaction stamped the exact CoinGecko fiat amount, payment token, and USDC settlement
                    quote permanently into the Solana ledger:
                  </p>
                  <code className="mt-1.5 block break-all rounded-lg border border-[#DCE7E3] bg-white px-2.5 py-1.5 font-mono text-[10px] text-[#0F1F1C]">
                    {inv.receipt.memoText || `TALVO|inv:${inv.id}|fiat:${inv.receipt.fiatDisplay}|pay:${inv.receipt.paySymbol}|settle:USDC`}
                  </code>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE7E3] pt-2.5 text-[11px]">
                  <span className="font-semibold text-[#526863]">3. Devnet RPC Confirmation</span>
                  <span className="font-mono font-bold text-[#059669]">
                    {inv.receipt.verification?.confirmationStatus || 'confirmed'}
                    {inv.receipt.verification?.slot ? ` · Slot #${inv.receipt.verification.slot.toLocaleString()}` : ''}
                  </span>
                </div>
              </div>

              {inv.receipt.signature && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <a
                    href={inv.receipt.solscanUrl || `https://solscan.io/tx/${inv.receipt.signature}?cluster=devnet`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2.5 font-mono text-xs font-semibold text-white transition hover:bg-[#047857]"
                  >
                    View on Solscan
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <a
                    href={
                      inv.receipt.solanaExplorerUrl ||
                      `https://explorer.solana.com/tx/${inv.receipt.signature}?cluster=devnet`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#DCE7E3] bg-white px-4 py-2.5 font-mono text-xs font-semibold text-[#0F1F1C] transition hover:border-[#059669]"
                  >
                    Solana Explorer
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}
            </div>
          ) : (
            <div className="mint-card rounded-3xl p-6 space-y-5">
              {error && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-[#BE123C]">
                  {error}
                </div>
              )}

              {loadingQuote && (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#DCE7E3] bg-[#F6F9F8] py-12 text-sm font-medium text-[#526863]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#059669]" />
                  Checking live CoinGecko FX, token safety, and Jupiter liquidity...
                </div>
              )}

              {!loadingQuote && quoteData && (
                <>
                  <SafetyShieldCard
                    safety={quoteData.safety}
                    accepted={quoteData.accepted}
                    blockReason={quoteData.blockReason}
                    siblingLinks={quoteData.siblingLinks}
                  />

                  <div className="rounded-2xl border border-[#DCE7E3] bg-[#F6F9F8] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#526863]">
                        Live Payment Quote
                      </span>
                      <button
                        type="button"
                        onClick={() => livePoll.triggerSync()}
                        disabled={livePoll.isSyncing}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#059669] hover:text-[#047857] disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`h-3 w-3 ${livePoll.isSyncing ? 'animate-spin' : ''}`} />
                        Refresh rate
                      </button>
                    </div>

                    <div className="mt-3 space-y-2.5 text-sm">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[#526863]">You pay</span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 font-mono text-lg font-extrabold tabular-nums transition-colors duration-500 ${
                            pricePulse === 'up'
                              ? 'bg-emerald-100 text-[#047857]'
                              : pricePulse === 'down'
                                ? 'bg-rose-100 text-[#BE123C]'
                                : 'text-[#0F1F1C]'
                          }`}
                        >
                          {quoteData.payAmount?.amount?.toLocaleString(undefined, { maximumFractionDigits: 6 })}{' '}
                          {quoteData.payAmount?.symbol}
                        </span>
                      </div>
                      {quoteData.safety?.market?.priceUsd > 0 && (
                        <div className="flex items-center justify-between text-xs text-[#526863]">
                          <span>Live {quoteData.payAmount?.symbol} price</span>
                          <span className="font-mono font-medium text-[#0F1F1C] tabular-nums">
                            $
                            {quoteData.safety.market.priceUsd < 0.01
                              ? quoteData.safety.market.priceUsd.toFixed(7)
                              : quoteData.safety.market.priceUsd.toFixed(4)}{' '}
                            <span
                              className={
                                quoteData.safety.market.priceChange24hPct >= 0
                                  ? 'text-[#059669]'
                                  : 'text-[#E11D48]'
                              }
                            >
                              ({quoteData.safety.market.priceChange24hPct >= 0 ? '+' : ''}
                              {quoteData.safety.market.priceChange24hPct}%)
                            </span>
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-xs text-[#526863]">
                        <span>CoinGecko FX rate</span>
                        <span className="font-mono font-medium text-[#0F1F1C] tabular-nums">
                          1 USDC = {quoteData.fx.fiat.symbol}
                          {quoteData.fx.rates.fiatPerUsdc.toLocaleString()} {quoteData.fx.fiat.code}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-[#526863]">
                        <span>Jupiter swap vs. CoinGecko fair price</span>
                        <span className="font-mono font-semibold text-[#0F1F1C] tabular-nums">
                          {quoteData.quote?.isDirectTransfer
                            ? 'Direct USDC (0% spread)'
                            : quoteData.quote?.quotedUsdc != null
                              ? `$${quoteData.quote.quotedUsdc.toFixed(2)} USDC (${quoteData.quote.divergencePct}% spread)`
                              : 'No route available'}
                        </span>
                      </div>
                      {quoteData.quote?.routeDexes?.length > 0 && (
                        <div className="flex items-center justify-between text-xs text-[#526863]">
                          <span>Settlement route</span>
                          <span className="font-mono text-[#0F1F1C]">
                            {quoteData.quote.routeDexes.slice(0, 3).join(' -> ')}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between border-t border-[#DCE7E3] pt-2.5 text-xs font-bold text-[#0F1F1C]">
                        <span>Merchant receives</span>
                        <span className="font-mono text-[#059669] tabular-nums">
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

                  {!wallet && quoteData.accepted && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#DCE7E3] bg-[#ECF4F1]/75 px-4 py-3 text-xs text-[#0F1F1C]">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <Lock className="h-3.5 w-3.5 text-[#059669]" />
                        Connect your Solana Devnet wallet to unlock on-chain settlement.
                      </span>
                      <button
                        type="button"
                        onClick={onConnectWallet}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#047857] cursor-pointer"
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        Connect Wallet
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={!quoteData.accepted || paying || !wallet}
                    onClick={handlePayWithWallet}
                    className={`flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-bold transition ${
                      quoteData.accepted && wallet
                        ? 'bg-[#059669] text-white hover:bg-[#047857] active:scale-[0.99] cursor-pointer'
                        : 'cursor-not-allowed bg-[#E2ECE9] text-[#526863]'
                    }`}
                  >
                    {paying ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Awaiting Solana wallet signature...
                      </>
                    ) : !quoteData.accepted ? (
                      'Token blocked by merchant safety shield. Pick another token'
                    ) : !wallet ? (
                      <>
                        <Lock className="h-4 w-4" />
                        Connect Wallet Above to Pay on Devnet
                      </>
                    ) : (
                      <>
                        <Wallet className="h-4 w-4" />
                        Pay {quoteData.payAmount.amount.toLocaleString(undefined, { maximumFractionDigits: 4 })}{' '}
                        {quoteData.payAmount.symbol} (Solana Devnet)
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>

                  <p className="text-center text-[11px] text-[#526863]">
                    Devnet mode caps on-chain test transfers at 0.02 SOL while recording the exact CoinGecko FX and USDC
                    quote inside the on-chain Solana Memo.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Full-Width CoinGecko Attribution & Clickable Live Provenance */}
      <CoinGeckoAttribution provenance={quoteData?.provenance || invoiceBundle?.fx?.provenance} />
    </div>
  );
}
