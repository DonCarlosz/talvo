import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Flame,
  Loader2,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { talvoApi } from '../lib/api.js';
import { shortAddress, signAndSendPreparedTx } from '../lib/wallet.js';
import { useLivePolling } from '../lib/useLivePolling.js';
import { LivePulseBar } from './LivePulseBar.jsx';
import { SafetyShieldCard } from './SafetyShieldCard.jsx';
import { CoinGeckoAttribution } from './CoinGeckoAttribution.jsx';

const ZERO_DECIMAL_CURRENCIES = new Set(['NGN', 'JPY', 'KRW', 'IDR', 'VND']);

function formatFiatAmount(amount, fiatCode) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '...';
  if (ZERO_DECIMAL_CURRENCIES.has(String(fiatCode || '').toUpperCase())) {
    const hasFraction = Math.abs(num % 1) > 0.001;
    return num.toLocaleString(undefined, {
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: hasFraction ? 2 : 0,
    });
  }
  return num.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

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
      if (!silent) setError(err.message);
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

      const activeInv = invoiceBundle.invoice;
      const amtToSettle = activeInv.openAmount ? effectiveFiatAmount : activeInv.fiatAmount;
      const fiatDisplay = `${quoteData.fx.fiat.symbol}${formatFiatAmount(amtToSettle, activeInv.fiatCode)} ${activeInv.fiatCode}`;
      const prepared = await talvoApi.prepareSettlement({
        invoiceId: activeInv.id,
        invoiceToken: resolvedToken || activeInv.shareToken || '',
        payerAddress: activeWallet.publicKey,
        paySymbol: quoteData.payAmount.symbol,
        fiatDisplay,
        customFiatAmount: activeInv.openAmount ? amtToSettle : null,
        solEquivalent: quoteData.fx.settlement.solEquivalent,
      });

      const signature = await signAndSendPreparedTx(activeWallet.provider, prepared.transactionBase64);

      const confirmed = await talvoApi.confirmSettlement({
        invoiceId: activeInv.id,
        invoiceToken: resolvedToken || activeInv.shareToken || '',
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
    <div className="space-y-6">
      {/* Unified Merchant Checkout Toolbar + Context Strip */}
      <div className="mint-card overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[#5B726C]">
              Live Checkouts
            </span>
            {invoices.slice(0, 6).map((item) => {
              const active = item.id === activeInvoiceId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectInvoice(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'border-[#059669] bg-[#EBF5F1] text-[#0B1F1A]'
                      : 'border-[#DCE7E3] bg-white text-[#526863] hover:border-[#9CC8B8] hover:text-[#0B1F1A]'
                  }`}
                >
                  {active && <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" />}
                  <span>{item.merchantName.split(' ')[0]}</span>
                  <span className="font-mono text-[11px] font-semibold text-[#526863] tabular-nums">
                    {formatFiatAmount(item.fiatAmount, item.fiatCode)} {item.fiatCode}
                  </span>
                  {item.openAmount && (
                    <span className="rounded bg-[#0B1F1A]/8 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#0B1F1A]">
                      Open
                    </span>
                  )}
                  {item.status === 'PAID' && <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenCreateLink}
              className="inline-flex items-center gap-1 rounded-xl border border-[#DCE7E3] bg-[#F5F8F7] px-3 py-1.5 text-xs font-bold text-[#0B1F1A] transition hover:border-[#059669] hover:bg-[#EBF5F1] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-[#059669]" />
              New Link
            </button>
            <LivePulseBar />
          </div>
        </div>

        <div className="border-t border-[#E6EFEA] bg-[#F8FBFA] px-4 py-2.5 text-xs text-[#4A635D] sm:px-5">
          <span className="font-bold text-[#0B1F1A]">Pay-With-Any-Token Checkout:</span>{' '}
          Pick any Solana token to pay a merchant&apos;s local fiat bill. Talvo locks live CoinGecko FX, screens token
          safety before checkout, and stamps a verified Solana Devnet receipt.
        </div>
      </div>

      {/* Balanced 12-Column Split-Sheet Checkout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* LEFT SHEET (7/12): Single Cohesive Card (Merchant Bill -> Token Picker -> Pre-Pay Safety Shield) */}
        <div className="mint-card overflow-hidden rounded-2xl divide-y divide-[#E4ECE9] lg:col-span-7">
          {/* Section 1: Merchant Bill Header */}
          <div className="bg-[#F8FBFA] px-5 py-5 sm:px-6 sm:py-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0B1F1A] text-base font-extrabold text-[#34D399]">
                  {(inv?.merchantName || 'T')[0]}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-lg font-extrabold tracking-[-0.02em] text-[#0B1F1A] sm:text-xl">
                      {inv?.merchantName || 'Loading invoice...'}
                    </h1>
                    {inv?.status === 'PAID' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E3F4EC] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#047857]">
                        <CheckCircle2 className="h-3 w-3" />
                        Paid
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-[#526863]">
                    {inv?.itemTitle} · {inv?.merchantCity}
                  </p>
                </div>
              </div>

              <div className="text-left sm:text-right">
                <div className="flex items-center gap-1.5 sm:justify-end">
                  <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#5B726C]">
                    {inv?.openAmount ? 'Open amount (Custom)' : 'Amount due'}
                  </p>
                  {inv?.openAmount && (
                    <span className="rounded-md border border-[#B7DFCF] bg-[#E3F4EC] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#047857]">
                      Editable
                    </span>
                  )}
                </div>

                {inv?.openAmount && inv.status !== 'PAID' ? (
                  <div className="mt-2 space-y-2">
                    <div className="flex items-center gap-1.5 sm:justify-end">
                      <span className="font-mono text-xl font-extrabold text-[#526863]">
                        {quoteData?.fx?.fiat?.symbol || '$'}
                      </span>
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        value={customOpenAmount}
                        onChange={(e) => setCustomOpenAmount(e.target.value)}
                        aria-label="Custom payment amount"
                        className="w-36 rounded-xl border border-[#059669] bg-white px-3 py-1.5 text-right font-mono text-2xl font-extrabold tracking-tight text-[#0B1F1A] tabular-nums focus:outline-none"
                      />
                      <span className="font-mono text-xs font-bold text-[#526863]">{inv.fiatCode}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 sm:justify-end">
                      {[5, 15, 50, 100].map((presetAmt) => {
                        const scale = inv.fiatCode === 'NGN' ? 1000 : inv.fiatCode === 'JPY' ? 100 : 1;
                        const val = presetAmt * scale;
                        const activePreset = Number(customOpenAmount) === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setCustomOpenAmount(String(val))}
                            className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold transition cursor-pointer ${
                              activePreset
                                ? 'border-[#059669] bg-[#EBF5F1] text-[#047857]'
                                : 'border-[#DCE7E3] bg-white text-[#526863] hover:border-[#059669]'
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
                  <p className="mt-0.5 font-mono text-[28px] font-extrabold leading-tight tracking-[-0.03em] text-[#0B1F1A] tabular-nums sm:text-[32px]">
                    {quoteData?.fx?.fiat?.symbol || ''}
                    {inv ? formatFiatAmount(effectiveFiatAmount, inv.fiatCode) : '...'}{' '}
                    <span className="text-sm font-bold tracking-normal text-[#5B726C]">{inv?.fiatCode}</span>
                  </p>
                )}

                {quoteData?.fx?.settlement && (
                  <p className="mt-1 font-mono text-xs font-semibold text-[#059669] tabular-nums">
                    Settles as ${quoteData.fx.settlement.usdcAmount.toFixed(2)} USDC to merchant
                  </p>
                )}

                {inv && !inv.openAmount && inv.status !== 'PAID' && (
                  <p className="mt-1.5 text-[11px] text-[#5B726C]">
                    Merchant-locked invoice ·{' '}
                    <button
                      type="button"
                      onClick={onOpenCreateLink}
                      className="font-bold text-[#059669] hover:underline cursor-pointer"
                    >
                      Set your own price -&gt;
                    </button>
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Section 2: Step 1 Token Selector */}
          <div className="space-y-4 px-5 py-5 sm:px-6 sm:py-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#EBF5F1] font-mono text-[11px] font-bold text-[#047857]">
                  1
                </span>
                <label className="text-xs font-extrabold uppercase tracking-[0.07em] text-[#0B1F1A]">
                  Choose Solana token to pay with
                </label>
              </div>
              <button
                type="button"
                onClick={handleTestRiskyPool}
                disabled={loadingRisky}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-[#FFF5F7] px-3 py-1.5 text-xs font-bold text-[#BE123C] transition hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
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
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition cursor-pointer ${
                      active
                        ? 'border-[#059669] bg-[#EBF5F1] text-[#0B1F1A]'
                        : 'border-[#DCE7E3] bg-[#F8FBFA] text-[#0B1F1A] hover:border-[#9CC8B8] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                          active
                            ? 'border-[#059669] bg-[#059669] text-white'
                            : 'border-[#C6D8D1] bg-white text-transparent'
                        }`}
                      >
                        <Check className="h-2.5 w-2.5" strokeWidth={3} />
                      </span>
                      <span className="truncate text-[13px] font-extrabold">{tok.symbol}</span>
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                        active
                          ? 'bg-white text-[#047857]'
                          : 'border border-[#E4ECE9] bg-white text-[#5B726C]'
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
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5B726C]" />
                <input
                  type="text"
                  value={customMintInput}
                  onChange={(e) => setCustomMintInput(e.target.value)}
                  placeholder="Or paste any Solana token mint address (51M+ tokens via CoinGecko)..."
                  className="w-full rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] py-2.5 pl-10 pr-3 font-mono text-xs text-[#0B1F1A] placeholder:font-sans placeholder:text-[#6B827C] focus:border-[#059669] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl border border-[#DCE7E3] bg-white px-5 py-2.5 text-xs font-bold text-[#0B1F1A] transition hover:border-[#059669] hover:bg-[#EBF5F1] cursor-pointer"
              >
                Quote Token
              </button>
            </form>
          </div>

          {/* Section 3: Step 2 Pre-Pay Safety Shield (Spacious 7/12 Width, Zero Cramped Wrapping) */}
          <div className="space-y-3.5 px-5 py-5 sm:px-6 sm:py-6">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#EBF5F1] font-mono text-[11px] font-bold text-[#047857]">
                2
              </span>
              <span className="text-xs font-extrabold uppercase tracking-[0.07em] text-[#0B1F1A]">
                Pre-Pay Safety Verification
              </span>
              <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-[#FFF5F7] px-4 py-3 text-xs font-semibold text-[#BE123C]">
                {error}
              </div>
            )}

            {loadingQuote && (
              <div className="flex items-center justify-center gap-2.5 rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] py-10 text-xs font-semibold text-[#526863]">
                <Loader2 className="h-4 w-4 animate-spin text-[#059669]" />
                Checking live CoinGecko FX, token safety, and Jupiter liquidity...
              </div>
            )}

            {!loadingQuote && quoteData && (
              <SafetyShieldCard
                safety={quoteData.safety}
                accepted={quoteData.accepted}
                blockReason={quoteData.blockReason}
                siblingLinks={quoteData.siblingLinks}
                embedded
              />
            )}
          </div>
        </div>

        {/* RIGHT RAIL (5/12, Sticky): Focused Settlement Ticket + Compact QR & Blinks */}
        <div className="space-y-5 lg:col-span-5 lg:sticky lg:top-20">
          {inv?.status === 'PAID' && inv.receipt ? (
            <div className="mint-card overflow-hidden rounded-2xl">
              <div className="bg-[#0B1F1A] px-5 py-5 text-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#059669] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide text-white">
                    <CheckCircle2 className="h-3 w-3" />
                    Verified on Solana Devnet
                  </span>
                  <span className="font-mono text-[11px] text-[#9BC4B7]">
                    {inv.receipt.verification?.slot
                      ? `Slot #${inv.receipt.verification.slot.toLocaleString()}`
                      : 'Confirmed'}
                  </span>
                </div>
                <h2 className="mt-2.5 text-lg font-extrabold tracking-tight text-white">
                  What Just Happened On-Chain
                </h2>
                <p className="mt-1 text-xs text-[#C6DFD7]">
                  {inv.receipt.fiatDisplay} settled as{' '}
                  <span className="font-mono font-bold text-[#34D399]">
                    ${Number(inv.receipt.usdcSettled || 0).toFixed(2)} USDC
                  </span>{' '}
                  quoted via <span className="font-semibold text-white">{inv.receipt.paySymbol}</span>.
                </p>
              </div>

              <div className="space-y-4 p-5">
                <div className="divide-y divide-[#E4ECE9] rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] text-xs">
                  <div className="p-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <span className="font-bold text-[#0B1F1A]">1. Devnet SOL Transfer</span>
                      <span className="font-mono font-bold text-[#059669]">
                        {inv.receipt.devnetTransferSol ?? 0.02} SOL sent
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#526863]">
                      Real Devnet test transfer (capped at 0.02 SOL so faucet balances last) sent directly to merchant{' '}
                      <span className="font-mono font-semibold text-[#0B1F1A]">
                        {shortAddress(inv.receipt.merchantWallet || inv.merchantWallet)}
                      </span>
                      .
                    </p>
                  </div>

                  <div className="p-3.5">
                    <div className="font-bold text-[#0B1F1A]">2. Permanent On-Chain Solana Memo</div>
                    <p className="mt-1 text-[11px] text-[#526863]">
                      Stamped exact CoinGecko fiat bill, payment token, and USDC settlement value into Solana:
                    </p>
                    <code className="mt-2 block break-all rounded-lg border border-[#DCE7E3] bg-white px-2.5 py-2 font-mono text-[10px] text-[#0B1F1A]">
                      {inv.receipt.memoText ||
                        `TALVO|inv:${inv.id}|fiat:${inv.receipt.fiatDisplay}|pay:${inv.receipt.paySymbol}|settle:USDC`}
                    </code>
                  </div>

                  <div className="flex items-center justify-between gap-2 p-3.5 text-[11px]">
                    <span className="font-bold text-[#0B1F1A]">3. Devnet RPC Confirmation</span>
                    <span className="font-mono font-bold text-[#059669]">
                      {inv.receipt.verification?.confirmationStatus || 'confirmed'}
                    </span>
                  </div>
                </div>

                {inv.receipt.signature && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <a
                      href={inv.receipt.solscanUrl || `https://solscan.io/tx/${inv.receipt.signature}?cluster=devnet`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2.5 font-mono text-xs font-bold text-white transition hover:bg-[#047857]"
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
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#DCE7E3] bg-white px-4 py-2.5 font-mono text-xs font-bold text-[#0B1F1A] transition hover:border-[#059669]"
                    >
                      Solana Explorer
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="mint-card overflow-hidden rounded-2xl">
              {/* Deep Forest Hero Settlement Header (High Visual Anchor, Zero Shadows) */}
              <div className="bg-[#0B1F1A] px-5 py-5 text-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#9BC4B7]">
                    Live Payment Summary
                  </span>
                  <button
                    type="button"
                    onClick={() => livePoll.triggerSync()}
                    disabled={livePoll.isSyncing || loadingQuote}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-[#D6EAE3] transition hover:bg-white/10 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`h-3 w-3 ${livePoll.isSyncing ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>

                {loadingQuote || !quoteData ? (
                  <div className="mt-3 flex items-center gap-2 py-2 text-xs text-[#C6DFD7]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#34D399]" />
                    Calculating exact live settlement quote...
                  </div>
                ) : (
                  <div className="mt-2.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span
                        className={`rounded-md font-mono text-[26px] font-extrabold leading-none tracking-[-0.03em] tabular-nums transition-colors duration-500 ${
                          pricePulse === 'up'
                            ? 'text-[#34D399]'
                            : pricePulse === 'down'
                              ? 'text-[#FDA4AF]'
                              : 'text-white'
                        }`}
                      >
                        {quoteData.payAmount?.amount?.toLocaleString(undefined, { maximumFractionDigits: 6 })}{' '}
                        <span className="text-base font-bold text-[#34D399]">{quoteData.payAmount?.symbol}</span>
                      </span>
                      {quoteData.safety?.market?.priceUsd > 0 && (
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                            quoteData.safety.market.priceChange24hPct >= 0
                              ? 'bg-[#059669]/25 text-[#6EE7B7]'
                              : 'bg-rose-500/25 text-[#FDA4AF]'
                          }`}
                        >
                          {quoteData.safety.market.priceChange24hPct >= 0 ? '+' : ''}
                          {quoteData.safety.market.priceChange24hPct}% 24h
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-[#9BC4B7]">
                      Settles cleanly as{' '}
                      <span className="font-mono font-bold text-white">
                        ${quoteData.fx.settlement.usdcAmount.toFixed(2)} USDC
                      </span>{' '}
                      to {inv?.merchantName || 'merchant'}
                    </p>
                  </div>
                )}
              </div>

              {/* Clean Itemized Settlement Breakdown & Single Primary CTA */}
              <div className="space-y-4 p-5">
                {!loadingQuote && quoteData && (
                  <>
                    <div className="divide-y divide-[#EBF1EF] text-xs">
                      {quoteData.safety?.market?.priceUsd > 0 && (
                        <div className="flex items-center justify-between py-2.5">
                          <span className="text-[#5B726C]">Live {quoteData.payAmount?.symbol} price</span>
                          <span className="font-mono font-semibold text-[#0B1F1A] tabular-nums">
                            $
                            {quoteData.safety.market.priceUsd < 0.01
                              ? quoteData.safety.market.priceUsd.toFixed(7)
                              : quoteData.safety.market.priceUsd.toFixed(4)}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between py-2.5">
                        <span className="text-[#5B726C]">CoinGecko FX rate</span>
                        <span className="font-mono font-semibold text-[#0B1F1A] tabular-nums">
                          1 USDC = {quoteData.fx.fiat.symbol}
                          {quoteData.fx.rates.fiatPerUsdc.toLocaleString()} {quoteData.fx.fiat.code}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 py-2.5">
                        <span className="text-[#5B726C]">Jupiter vs. CoinGecko fair</span>
                        <span className="text-right font-mono font-semibold text-[#0B1F1A] tabular-nums">
                          {quoteData.quote?.isDirectTransfer
                            ? 'Direct USDC (0% spread)'
                            : quoteData.quote?.quotedUsdc != null
                              ? `$${quoteData.quote.quotedUsdc.toFixed(2)} (${quoteData.quote.divergencePct}% spread)`
                              : 'No route available'}
                        </span>
                      </div>
                      {quoteData.quote?.routeDexes?.length > 0 && (
                        <div className="flex items-center justify-between gap-2 py-2.5">
                          <span className="text-[#5B726C]">Settlement route</span>
                          <span className="text-right font-mono font-medium text-[#0B1F1A]">
                            {quoteData.quote.routeDexes.slice(0, 3).join(' -> ')}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between pt-3 pb-1 text-xs font-extrabold text-[#0B1F1A]">
                        <span>Merchant receives</span>
                        <span className="font-mono text-[#059669] tabular-nums">
                          ${quoteData.fx.settlement.usdcAmount.toFixed(2)} USDC
                        </span>
                      </div>
                    </div>

                    {payError && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                        {payError}
                      </div>
                    )}

                    {!wallet && quoteData.accepted && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE7E3] bg-[#F5F8F7] px-3.5 py-3 text-xs text-[#0B1F1A]">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <Lock className="h-3.5 w-3.5 text-[#059669]" />
                          Connect Devnet wallet to pay
                        </span>
                        <button
                          type="button"
                          onClick={onConnectWallet}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F1A] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#16342C] cursor-pointer"
                        >
                          <Wallet className="h-3.5 w-3.5 text-[#34D399]" />
                          Connect Wallet
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!quoteData.accepted || paying || !wallet}
                      onClick={handlePayWithWallet}
                      className={`flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-extrabold transition ${
                        quoteData.accepted && wallet
                          ? 'bg-[#059669] text-white hover:bg-[#047857] active:scale-[0.99] cursor-pointer'
                          : 'cursor-not-allowed bg-[#E5EEEB] text-[#607872]'
                      }`}
                    >
                      {paying ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Awaiting Solana wallet signature...
                        </>
                      ) : !quoteData.accepted ? (
                        'Blocked by Safety Shield · Pick another token'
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

                    <p className="text-center text-[11px] leading-relaxed text-[#5B726C]">
                      Devnet mode caps test SOL transfers at 0.02 SOL while recording the exact CoinGecko FX and USDC
                      settlement inside the permanent on-chain Solana Memo.
                    </p>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Compact Solana Pay QR & Shareable Blinks Card */}
          {invoiceBundle && (
            <div className="mint-card overflow-hidden rounded-2xl">
              <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
                <div className="flex shrink-0 flex-col items-center rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] p-2.5">
                  <img
                    src={invoiceBundle.qrDataUrl}
                    alt="Solana Pay QR"
                    className="h-28 w-28 rounded-lg bg-white p-1"
                  />
                  <span className="mt-1.5 font-mono text-[10px] font-semibold text-[#5B726C]">Phantom Mobile</span>
                </div>

                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <QrCode className="h-4 w-4 text-[#059669]" />
                    <h2 className="text-sm font-extrabold text-[#0B1F1A]">Solana Pay QR &amp; Blinks</h2>
                  </div>
                  <p className="text-xs leading-relaxed text-[#526863]">
                    Scan on mobile or share as a live Solana Blink on X. Rates refresh directly from CoinGecko API.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {invoiceBundle.dialToBlinkUrl && (
                      <a
                        href={invoiceBundle.dialToBlinkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1F1A] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#16342C]"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[#34D399]" />
                        Preview on dial.to
                        <ExternalLink className="h-3 w-3 opacity-80" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleCopyBlink}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE7E3] bg-[#F5F8F7] px-3 py-2 text-xs font-bold text-[#0B1F1A] transition hover:border-[#059669] hover:bg-[#EBF5F1] cursor-pointer"
                    >
                      {copiedBlink ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#059669]" />
                          Copied URL
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-[#526863]" />
                          Copy Blink
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6EFEA] bg-[#F8FBFA] px-5 py-2.5 font-mono text-[11px] text-[#5B726C]">
                <span>Solana Actions v2 Endpoints</span>
                <div className="flex items-center gap-3">
                  <a
                    href={invoiceBundle.blinkActionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#0B1F1A] hover:text-[#059669]"
                  >
                    Action JSON
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                  <span className="text-[#CBDAD4]">·</span>
                  <a
                    href="/actions.json"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#0B1F1A] hover:text-[#059669]"
                  >
                    /actions.json
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Full-Width CoinGecko Attribution & Clickable Live Provenance */}
      <CoinGeckoAttribution provenance={quoteData?.provenance || invoiceBundle?.fx?.provenance} />
    </div>
  );
}
