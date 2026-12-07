import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Loader2,
  Lock,
  PlusCircle,
  QrCode,
  Shield,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { talvoApi } from '../lib/api.js';
import { useLivePolling } from '../lib/useLivePolling.js';
import { LivePulseBar } from './LivePulseBar.jsx';
import { CoinGeckoAttribution } from './CoinGeckoAttribution.jsx';
import { BlinkPreviewModal } from './BlinkPreviewModal.jsx';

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
  const [blinkPreviewOpen, setBlinkPreviewOpen] = useState(false);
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
  const selectedCurrency = currencies.find((c) => c.code === fiatCode);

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

  const activeFx = created?.fx || liveFx;

  return (
    <div className="space-y-6">
      {/* FULL-WIDTH HEADER + 4-COLUMN LIVE FX STRIP */}
      <section className="mint-card overflow-hidden rounded-lg">
        <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
          <div className="max-w-3xl">
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#059669]">
              MERCHANT LINK &amp; SOLANA BLINK STUDIO
            </div>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#0F1F1C] sm:text-3xl">
              Price in Your Currency. Settle Clean USDC.
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#526863]">
              Publish a shareable Solana Pay checkout link, QR code, and Solana Blink in 15 seconds. Customers pay with
              any safe Solana token while Talvo verifies live CoinGecko FX and liquidity automatically.
            </p>
          </div>
          <LivePulseBar />
        </div>

        <div className="grid grid-cols-2 divide-y divide-[#DCE7E3] border-t border-[#DCE7E3] bg-[#F6F9F8]/70 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <div className="p-4 border-r border-[#DCE7E3] lg:border-r-0">
            <div className="font-mono text-[10px] font-bold uppercase text-[#526863]">
              {openAmount ? 'Suggested Amount' : 'Invoice Amount'}
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold text-[#0F1F1C] tabular-nums">
              {activeFx?.fiat?.symbol || selectedCurrency?.symbol || ''}
              {Number(created ? created.invoice.fiatAmount : fiatAmount || 0).toLocaleString()}{' '}
              <span className="text-xs font-bold text-[#526863]">{created ? created.invoice.fiatCode : fiatCode}</span>
            </div>
          </div>
          <div className="p-4">
            <div className="font-mono text-[10px] font-bold uppercase text-[#526863]">Live USDC Settlement</div>
            <div className="mt-1 font-mono text-xl font-extrabold text-[#059669] tabular-nums">
              {activeFx?.settlement ? `$${activeFx.settlement.usdcAmount.toFixed(2)} USDC` : '...'}
            </div>
          </div>
          <div className="p-4 border-r border-[#DCE7E3] lg:border-r-0">
            <div className="font-mono text-[10px] font-bold uppercase text-[#526863]">Live SOL Equivalent</div>
            <div className="mt-1 font-mono text-xl font-extrabold text-[#0F1F1C] tabular-nums">
              {activeFx?.settlement ? `~${activeFx.settlement.solEquivalent} SOL` : '...'}
            </div>
          </div>
          <div className="p-4">
            <div className="font-mono text-[10px] font-bold uppercase text-[#526863]">CoinGecko FX Rate</div>
            <div className="mt-1 font-mono text-sm font-bold text-[#0F1F1C] tabular-nums">
              {activeFx?.fx?.fiatPerUsdc
                ? `1 USDC = ${activeFx.fiat.symbol}${activeFx.fx.fiatPerUsdc.toLocaleString()} ${activeFx.fiat.code}`
                : 'Syncing live...'}
            </div>
          </div>
        </div>
      </section>

      {/* SINGLE SEAMLESS SPLIT SHEET: Form Left (7/12) | Preview & QR Right (5/12) */}
      <section className="mint-card overflow-hidden rounded-lg">
        <div className="grid grid-cols-1 divide-y divide-[#DCE7E3] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Left 7/12: Invoice Form */}
          <form onSubmit={handleSubmit} className="space-y-4 p-5 sm:p-6 lg:col-span-7">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold text-[#0F1F1C]">Business or your name</label>
                <input
                  type="text"
                  required
                  value={merchantName}
                  onChange={(e) => setMerchantName(e.target.value)}
                  className="mt-1.5 w-full rounded border border-[#DCE7E3] bg-[#F6F9F8] px-3.5 py-2.5 text-sm text-[#0F1F1C] focus:border-[#059669] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[#0F1F1C]">City / Country</label>
                <input
                  type="text"
                  value={merchantCity}
                  onChange={(e) => setMerchantCity(e.target.value)}
                  className="mt-1.5 w-full rounded border border-[#DCE7E3] bg-[#F6F9F8] px-3.5 py-2.5 text-sm text-[#0F1F1C] focus:border-[#059669] focus:bg-white focus:outline-none"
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
                className="mt-1.5 w-full rounded border border-[#DCE7E3] bg-[#F6F9F8] px-3.5 py-2.5 text-sm text-[#0F1F1C] focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#0F1F1C]">Pricing Mode</label>
              <div className="mt-1.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setOpenAmount(false)}
                  className={`rounded border px-3.5 py-2.5 text-left transition cursor-pointer ${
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
                  className={`rounded border px-3.5 py-2.5 text-left transition cursor-pointer ${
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
                  className="mt-1.5 w-full rounded border border-[#DCE7E3] bg-[#F6F9F8] px-3 py-2.5 text-sm font-semibold text-[#0F1F1C] focus:border-[#059669] focus:bg-white focus:outline-none"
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
                  className="mt-1.5 w-full rounded border border-[#DCE7E3] bg-[#F6F9F8] px-3.5 py-2.5 font-mono text-sm font-bold text-[#0F1F1C] tabular-nums focus:border-[#059669] focus:bg-white focus:outline-none"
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
                className="mt-1.5 w-full rounded border border-[#DCE7E3] bg-[#F6F9F8] px-3.5 py-2.5 font-mono text-xs text-[#0F1F1C] disabled:cursor-not-allowed disabled:opacity-65 focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>

            {!wallet?.publicKey && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Lock className="h-3.5 w-3.5 text-amber-700" />
                  Connect your Solana wallet to unlock payment link creation and bind your receiving address.
                </span>
                <button
                  type="button"
                  onClick={onConnectWallet}
                  className="inline-flex items-center gap-1.5 rounded bg-[#059669] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#047857] cursor-pointer"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  Connect Wallet
                </button>
              </div>
            )}

            <label className="flex cursor-pointer items-start gap-3 rounded border border-[#DCE7E3] bg-[#ECF4F1]/60 p-3.5">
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
                  Blocks low-liquidity tokens, active mint/freeze scams, and bad swap quotes before checkout while
                  allowing verified RWA tokenized stocks.
                </p>
              </div>
            </label>

            {error && (
              <div className="rounded border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-[#BE123C]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={creating || !wallet?.publicKey}
              className="flex w-full items-center justify-center gap-2 rounded bg-[#059669] px-5 py-3.5 text-sm font-bold text-white transition hover:bg-[#047857] disabled:cursor-not-allowed disabled:bg-[#DCE7E3] disabled:text-[#526863] cursor-pointer"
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

          {/* Right 5/12: Seamless Preview / Live Generated QR */}
          <div className="flex flex-col justify-between bg-[#F6F9F8]/50 p-5 sm:p-6 lg:col-span-5">
            {created ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-[#059669] px-3 py-1 text-xs font-bold text-white">
                    {created.invoice.status === 'PAID' ? 'Settled on Devnet' : 'Live & Ready'}
                  </span>
                  <span className="font-mono text-xs text-[#526863]">{created.invoice.id}</span>
                </div>

                <div>
                  <h2 className="text-xl font-extrabold text-[#0F1F1C]">
                    {created.fx.fiat.symbol}
                    {created.invoice.fiatAmount.toLocaleString()} {created.invoice.fiatCode} -&gt; $
                    {created.fx.settlement.usdcAmount.toFixed(2)} USDC
                  </h2>
                  <p className="mt-1 text-xs text-[#526863]">
                    Live CoinGecko FX: 1 USDC = {created.fx.fiat.symbol}
                    {created.fx.fx.fiatPerUsdc.toLocaleString()} {created.invoice.fiatCode}
                  </p>
                </div>

                <div className="flex flex-col items-center rounded border border-[#DCE7E3] bg-white p-4">
                  <img src={created.qrDataUrl} alt="Solana Pay QR" className="h-44 w-44" />
                  <span className="mt-2 font-mono text-[11px] text-[#526863]">Scannable Solana Pay QR Code</span>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => onCreated(created.invoice)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded bg-[#059669] px-4 py-3 text-xs font-bold text-white hover:bg-[#047857] cursor-pointer"
                  >
                    Open Live Checkout
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={copyShareLink}
                      className="inline-flex items-center justify-center gap-1.5 rounded border border-[#DCE7E3] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0F1F1C] hover:border-[#059669] cursor-pointer"
                    >
                      {copiedUrl ? <Check className="h-3.5 w-3.5 text-[#059669]" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedUrl ? 'Link Copied' : 'Copy Pay Link'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBlinkPreviewOpen(true)}
                      className="inline-flex items-center justify-center gap-1 rounded border border-[#059669]/40 bg-[#ECF4F1] px-3 py-2.5 text-xs font-bold text-[#059669] hover:bg-[#DCECE6] cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Preview Live Blink
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCreated(null);
                      onCreatedIdChange?.('', '');
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#DCE7E3] bg-white px-3.5 py-2 text-xs font-semibold text-[#526863] hover:border-[#059669] hover:text-[#0F1F1C] cursor-pointer"
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    Create Another Payment Link
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded bg-[#ECF4F1] text-[#059669]">
                    <QrCode className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-[#0F1F1C]">Live Checkout Preview</h2>
                    <p className="text-xs text-[#526863]">Updates live as you configure your bill</p>
                  </div>
                </div>

                <div className="divide-y divide-[#DCE7E3] border-y border-[#DCE7E3] text-xs">
                  <div className="flex justify-between py-2.5">
                    <span className="text-[#526863]">Merchant</span>
                    <span className="font-bold text-[#0F1F1C]">{merchantName || 'Your Business'}</span>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <span className="text-[#526863]">Location</span>
                    <span className="font-semibold text-[#0F1F1C]">{merchantCity || 'Global'}</span>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <span className="text-[#526863]">Item</span>
                    <span className="max-w-[200px] truncate font-semibold text-[#0F1F1C]">{itemTitle || 'Invoice'}</span>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <span className="text-[#526863]">Pricing Mode</span>
                    <span className="font-mono font-bold text-[#059669]">
                      {openAmount ? 'Open Amount / Tip' : 'Fixed Price'}
                    </span>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <span className="text-[#526863]">Safety Shield</span>
                    <span className="font-mono font-semibold text-[#0F1F1C]">
                      {strictSafety ? 'Strict (RWA-aware)' : 'Standard'}
                    </span>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <span className="text-[#526863]">Shareable Output</span>
                    <span className="font-mono font-semibold text-[#0F1F1C]">Pay Link + QR + Blink</span>
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed text-[#526863]">
                  Every generated link embeds a compact URL snapshot so your checkout URL and Solana Blink stay
                  functional even after free-tier server restarts.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      <CoinGeckoAttribution provenance={created?.fx?.provenance} />

      <BlinkPreviewModal
        open={blinkPreviewOpen}
        onClose={() => setBlinkPreviewOpen(false)}
        blinkActionUrl={created?.blinkActionUrl}
        wallet={wallet}
        onConnectWallet={onConnectWallet}
      />
    </div>
  );
}
