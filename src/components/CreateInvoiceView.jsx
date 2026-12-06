import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Copy, ExternalLink, Loader2, Lock, PlusCircle, QrCode, Shield, Sparkles, Wallet } from 'lucide-react';
import { talvoApi } from '../lib/api.js';
import { useLivePolling } from '../lib/useLivePolling.js';
import { LivePulseBar } from './LivePulseBar.jsx';
import { CoinGeckoAttribution } from './CoinGeckoAttribution.jsx';

export function CreateInvoiceView({
  config,
  wallet,
  initialCreatedId = '',
  initialCreatedToken = '',
  onConnectWallet,
  onCreatedIdChange,
  onInvoiceSaved,
  onCreated,
}) {
  const [merchantName, setMerchantName] = useState('Adaora Studio');
  const [merchantCity, setMerchantCity] = useState('Lagos, Nigeria');
  const [itemTitle, setItemTitle] = useState('Product Landing Page Design');
  const [fiatCode, setFiatCode] = useState('NGN');
  const [fiatAmount, setFiatAmount] = useState('120000');
  const [merchantWallet, setMerchantWallet] = useState(wallet?.publicKey || '');
  const [strictSafety, setStrictSafety] = useState(true);
  const [openAmount, setOpenAmount] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [liveFx, setLiveFx] = useState(null);
  const fxReqRef = useRef(0);

  // Sync receiving wallet automatically on wallet connect / disconnect
  useEffect(() => {
    if (wallet?.publicKey) {
      setMerchantWallet((prev) => prev || wallet.publicKey);
    } else {
      setMerchantWallet('');
    }
  }, [wallet?.publicKey]);

  // Restore recently created invoice if user refreshes on /create?created=<id>&d=<token>
  useEffect(() => {
    if (!initialCreatedId || created?.invoice?.id === initialCreatedId) return;
    let cancelled = false;
    talvoApi
      .getInvoice(initialCreatedId, initialCreatedToken)
      .then((data) => {
        if (!cancelled && data?.invoice) setCreated(data);
      })
      .catch(() => {
        if (!cancelled) onCreatedIdChange?.('', '');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCreatedId, initialCreatedToken]);

  const fetchLivePreview = async ({ silent = false } = {}) => {
    const reqId = ++fxReqRef.current;
    try {
      if (created?.invoice?.id) {
        const fresh = await talvoApi.getInvoice(created.invoice.id, created.invoice.shareToken || initialCreatedToken);
        if (reqId !== fxReqRef.current) return false;
        setCreated(fresh);
        if (!silent) livePoll.markUpdated();
        return true;
      }
      const amt = Number(fiatAmount);
      if (!Number.isFinite(amt) || amt < 0.01) return false;
      const fx = await talvoApi.getFxPreview({ fiatAmount: amt, fiatCode });
      if (reqId !== fxReqRef.current) return false;
      setLiveFx(fx);
      if (!silent) livePoll.markUpdated();
      return true;
    } catch {
      return false;
    }
  };

  const livePoll = useLivePolling(() => fetchLivePreview({ silent: true }), {
    intervalMs: 15_000,
    enabled: Boolean(created?.invoice?.id || (Number(fiatAmount) >= 0.01 && fiatCode)),
  });

  useEffect(() => {
    if (created?.invoice?.id) return undefined;
    const t = setTimeout(() => {
      fetchLivePreview({ silent: false });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fiatAmount, fiatCode, created?.invoice?.id]);

  const currencies = config?.currencies || [];

  async function handleSubmit(e) {
    e.preventDefault();
    if (!wallet?.publicKey) {
      setError('Connect your Solana wallet first to publish a merchant payment link.');
      return;
    }
    setCreating(true);
    setError('');
    try {
      const data = await talvoApi.createInvoice({
        merchantName,
        merchantCity,
        itemTitle,
        fiatCode,
        fiatAmount: Number(fiatAmount),
        merchantWallet: (merchantWallet || wallet.publicKey).trim(),
        strictSafety,
        openAmount,
      });
      setCreated(data);
      onInvoiceSaved?.(data.invoice);
      onCreatedIdChange?.(data.invoice.id, data.invoice.shareToken || '');
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  const checkoutShareUrl = created
    ? `${window.location.origin}/pay/${created.invoice.id}${
        created.invoice.shareToken ? `?d=${encodeURIComponent(created.invoice.shareToken)}` : ''
      }`
    : '';

  function copyShareLink() {
    if (!checkoutShareUrl) return;
    navigator.clipboard?.writeText(checkoutShareUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Merchant Invoice Form */}
        <div className="mint-card rounded-3xl p-6 lg:col-span-7">
          <div className="mb-5">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#0F1F1C]">
              Price in your currency. Get paid in USDC.
            </h1>
            <p className="mt-1 text-sm text-[#526863]">
              Create a shareable Solana Pay checkout link and Blink in 15 seconds. Customers pay with any safe Solana
              token while Talvo verifies live CoinGecko FX and liquidity automatically.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold text-[#0F1F1C]">Business or your name</label>
                <input
                  type="text"
                  required
                  value={merchantName}
                  onChange={(e) => setMerchantName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DCE7E3] bg-[#F6F9F8] px-3.5 py-2.5 text-sm text-[#0F1F1C] focus:border-[#059669] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[#0F1F1C]">City / Country</label>
                <input
                  type="text"
                  value={merchantCity}
                  onChange={(e) => setMerchantCity(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DCE7E3] bg-[#F6F9F8] px-3.5 py-2.5 text-sm text-[#0F1F1C] focus:border-[#059669] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#0F1F1C]">What are you charging for?</label>
              <input
                type="text"
                required
                value={itemTitle}
                onChange={(e) => setItemTitle(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DCE7E3] bg-[#F6F9F8] px-3.5 py-2.5 text-sm text-[#0F1F1C] focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#0F1F1C]">Pricing Mode</label>
              <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setOpenAmount(false)}
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition cursor-pointer ${
                    !openAmount
                      ? 'border-[#059669] bg-[#ECF4F1] text-[#0F1F1C]'
                      : 'border-[#DCE7E3] bg-[#F6F9F8] text-[#526863] hover:border-[#059669]'
                  }`}
                >
                  <div className="text-xs font-bold">Fixed Price Invoice</div>
                  <div className="mt-0.5 text-[11px] opacity-85">Merchant locks exact price (buyer cannot edit)</div>
                </button>
                <button
                  type="button"
                  onClick={() => setOpenAmount(true)}
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition cursor-pointer ${
                    openAmount
                      ? 'border-[#059669] bg-[#ECF4F1] text-[#0F1F1C]'
                      : 'border-[#DCE7E3] bg-[#F6F9F8] text-[#526863] hover:border-[#059669]'
                  }`}
                >
                  <div className="text-xs font-bold">Open Amount / Tip Link</div>
                  <div className="mt-0.5 text-[11px] opacity-85">Buyer can type any custom amount on Pay screen</div>
                </button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
              <div>
                <label className="text-xs font-bold text-[#0F1F1C]">Local currency</label>
                <select
                  value={fiatCode}
                  onChange={(e) => setFiatCode(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DCE7E3] bg-[#F6F9F8] px-3 py-2.5 text-sm font-semibold text-[#0F1F1C] focus:border-[#059669] focus:bg-white focus:outline-none"
                >
                  {currencies.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol}) · {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-[#0F1F1C]">
                  {openAmount ? 'Suggested starting amount' : 'Invoice amount'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={fiatAmount}
                  onChange={(e) => setFiatAmount(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DCE7E3] bg-[#F6F9F8] px-3.5 py-2.5 font-mono text-sm font-bold text-[#0F1F1C] tabular-nums focus:border-[#059669] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-[#0F1F1C]">Your Solana receiving wallet (USDC)</label>
                {wallet?.publicKey && (
                  <button
                    type="button"
                    onClick={() => setMerchantWallet(wallet.publicKey)}
                    className="text-xs font-semibold text-[#059669] hover:underline cursor-pointer"
                  >
                    Use connected wallet
                  </button>
                )}
              </div>
              <input
                type="text"
                required
                disabled={!wallet?.publicKey}
                value={merchantWallet}
                onChange={(e) => setMerchantWallet(e.target.value)}
                placeholder="Connect your Solana wallet to bind your receiving address..."
                className="mt-1.5 w-full rounded-xl border border-[#DCE7E3] bg-[#F6F9F8] px-3.5 py-2.5 font-mono text-xs text-[#0F1F1C] disabled:cursor-not-allowed disabled:opacity-65 focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>

            {!wallet?.publicKey && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Lock className="h-3.5 w-3.5 text-amber-700" />
                  Connect your Solana wallet to unlock payment link creation and bind your receiving address.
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

            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#DCE7E3] bg-[#ECF4F1]/60 p-4">
              <input
                type="checkbox"
                checked={strictSafety}
                onChange={(e) => setStrictSafety(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-[#059669]"
              />
              <div className="text-xs">
                <p className="inline-flex items-center gap-1 font-bold text-[#0F1F1C]">
                  <Shield className="h-3.5 w-3.5 text-[#059669]" />
                  Strict Merchant Shield (Recommended)
                </p>
                <p className="mt-0.5 text-[#526863]">
                  Automatically blocks low-liquidity tokens, active mint/freeze scams, and bad swap quotes before checkout
                  while still allowing verified RWA tokenized stocks.
                </p>
              </div>
            </label>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-[#BE123C]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={creating || !wallet?.publicKey}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#059669] px-5 py-3.5 text-sm font-bold text-white transition hover:bg-[#047857] disabled:cursor-not-allowed disabled:bg-[#DCE7E3] disabled:text-[#526863] cursor-pointer"
            >
              {creating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating payment link &amp; Blink...
                </>
              ) : !wallet?.publicKey ? (
                <>
                  <Lock className="h-4 w-4" />
                  Connect Wallet to Generate Checkout Link &amp; Blink
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate Checkout Link &amp; Solana Blink
                </>
              )}
            </button>
          </form>
        </div>

        {/* Right: Live Preview / Generated Payment Link & QR */}
        <div className="space-y-3 lg:col-span-5">
          <div className="flex justify-end">
            <LivePulseBar
              label={created ? 'Live Invoice & QR' : 'Live CoinGecko FX'}
              intervalSec={15}
              isSyncing={livePoll.isSyncing}
              paused={livePoll.paused}
              secondsAgo={livePoll.secondsAgo}
              onTogglePause={livePoll.togglePaused}
              onRefreshNow={livePoll.triggerSync}
            />
          </div>
          {created ? (
            <div className="mint-card rounded-3xl border-[#059669]/35 bg-[#ECF4F1]/50 p-6 space-y-5">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-[#059669] px-3 py-1 text-xs font-bold text-white">
                  {created.invoice.status === 'PAID' ? 'Settled on Devnet' : 'Live & Ready'}
                </span>
                <span className="font-mono text-xs text-[#526863]">{created.invoice.id}</span>
              </div>

              <div>
                <h2 className="text-2xl font-extrabold text-[#0F1F1C]">
                  {created.fx.fiat.symbol}
                  {created.invoice.fiatAmount.toLocaleString()} {created.invoice.fiatCode} → $
                  {created.fx.settlement.usdcAmount.toFixed(2)} USDC
                </h2>
                <p className="mt-1 text-xs text-[#526863]">
                  Live CoinGecko FX rate: 1 USDC = {created.fx.fiat.symbol}
                  {created.fx.fx.fiatPerUsdc.toLocaleString()} {created.invoice.fiatCode}
                </p>
              </div>

              <div className="flex flex-col items-center rounded-2xl border border-[#DCE7E3] bg-white p-4">
                <img src={created.qrDataUrl} alt="Solana Pay QR" className="h-44 w-44" />
                <span className="mt-2 font-mono text-[11px] text-[#526863]">Scannable Solana Pay QR Code</span>
              </div>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => onCreated(created.invoice)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#059669] px-4 py-3 text-xs font-bold text-white hover:bg-[#047857] cursor-pointer"
                >
                  Open Live Checkout
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={copyShareLink}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#DCE7E3] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0F1F1C] hover:border-[#059669] cursor-pointer"
                  >
                    {copiedUrl ? <Check className="h-3.5 w-3.5 text-[#059669]" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedUrl ? 'Link Copied' : 'Copy Pay Link'}
                  </button>
                  <a
                    href={created.dialToBlinkUrl || created.blinkActionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#059669]/40 bg-[#ECF4F1] px-3 py-2.5 text-xs font-bold text-[#059669] hover:bg-[#DCECE6]"
                  >
                    Preview on dial.to
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCreated(null);
                    onCreatedIdChange?.('', '');
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#DCE7E3] bg-white px-3.5 py-2 text-xs font-semibold text-[#526863] hover:border-[#059669] hover:text-[#0F1F1C] cursor-pointer"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  Create Another Payment Link
                </button>
              </div>
            </div>
          ) : (
            <div className="mint-card rounded-3xl p-8 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECF4F1] text-[#059669]">
                <QrCode className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-extrabold text-[#0F1F1C]">Instant QR &amp; Solana Blink Preview</h2>
              <p className="text-xs leading-relaxed text-[#526863]">
                Fill out your merchant details on the left and click Generate to lock a live CoinGecko multi-fiat rate,
                generate a scannable Solana Pay QR code, and publish a shareable Solana Blink action URL.
              </p>
              <div className="rounded-2xl border border-[#DCE7E3] bg-[#F6F9F8] p-4 text-left text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[#526863]">Merchant</span>
                  <span className="font-bold text-[#0F1F1C]">{merchantName || 'Your Business'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#526863]">Item</span>
                  <span className="font-semibold text-[#0F1F1C] truncate max-w-[180px]">{itemTitle || 'Invoice'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#526863]">Amount</span>
                  <span className="font-mono font-bold text-[#059669]">
                    {Number(fiatAmount || 0).toLocaleString()} {fiatCode}
                  </span>
                </div>
                {liveFx?.settlement && (
                  <>
                    <div className="flex justify-between border-t border-[#DCE7E3] pt-1.5">
                      <span className="text-[#526863]">Live USDC Settlement</span>
                      <span className="font-mono font-bold text-[#0F1F1C] tabular-nums">
                        ${liveFx.settlement.usdcAmount.toFixed(2)} USDC
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#526863]">Live SOL Equivalent</span>
                      <span className="font-mono font-semibold text-[#0F1F1C] tabular-nums">
                        ~{liveFx.settlement.solEquivalent} SOL
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#526863]">CoinGecko FX Rate</span>
                      <span className="font-mono text-[11px] text-[#526863] tabular-nums">
                        1 USDC = {liveFx.fiat.symbol}
                        {liveFx.fx.fiatPerUsdc.toLocaleString()} {liveFx.fiat.code}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <CoinGeckoAttribution provenance={created?.fx?.provenance} />
    </div>
  );
}
