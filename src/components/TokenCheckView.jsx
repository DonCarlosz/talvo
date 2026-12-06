import React, { useEffect, useRef, useState } from 'react';
import { Flame, Loader2, Search, TrendingDown, TrendingUp } from 'lucide-react';
import { talvoApi } from '../lib/api.js';
import { useLivePolling } from '../lib/useLivePolling.js';
import { LivePulseBar } from './LivePulseBar.jsx';
import { SafetyShieldCard } from './SafetyShieldCard.jsx';
import { CoinGeckoAttribution } from './CoinGeckoAttribution.jsx';

function Sparkline({ points, livePrice = null }) {
  if (!points || points.length < 2) return null;
  const vals = points.map((p) => p.close);
  if (Number.isFinite(livePrice) && livePrice > 0) {
    vals[vals.length - 1] = livePrice;
  }
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const w = 420;
  const h = 112;
  const up = vals[vals.length - 1] >= vals[0];
  const color = up ? '#059669' : '#E11D48';

  const coords = vals.map((v, idx) => {
    const x = (idx / (vals.length - 1)) * w;
    const y = h - 10 - ((v - min) / span) * (h - 20);
    return { x, y, str: `${x.toFixed(1)},${y.toFixed(1)}` };
  });

  const last = coords[coords.length - 1];
  const linePath = `M ${coords.map((c) => c.str).join(' L ')}`;
  const areaPath = `${linePath} L ${w},${h} L 0,${h} Z`;

  return (
    <div className="space-y-2">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-28 w-full overflow-visible" preserveAspectRatio="none">
        <defs>
          <linearGradient id="talvoSpark" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.18" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#talvoSpark)" />
        <path d={linePath} fill="none" stroke={color} strokeWidth="2.2" vectorEffect="non-scaling-stroke" />
        <circle cx={last.x} cy={last.y} r="5.5" fill={color} opacity="0.22" />
        <circle cx={last.x} cy={last.y} r="2.8" fill={color} />
      </svg>
      <div className="flex items-center justify-between font-mono text-[10px] text-[#5B726C] tabular-nums">
        <span>7D Low: ${min < 0.01 ? min.toFixed(7) : min.toFixed(4)}</span>
        <span>7D High: ${max < 0.01 ? max.toFixed(7) : max.toFixed(4)}</span>
      </div>
    </div>
  );
}

export function TokenCheckView({ initialMint = '', onMintChange }) {
  const defaultMint = initialMint || 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
  const [mintInput, setMintInput] = useState(defaultMint);
  const [inspectedMint, setInspectedMint] = useState(defaultMint);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingRisky, setLoadingRisky] = useState(false);
  const [error, setError] = useState('');
  const [pricePulse, setPricePulse] = useState('');
  const reqIdRef = useRef(0);
  const prevPriceRef = useRef(null);

  async function inspect(mint, { silent = false } = {}) {
    const clean = String(mint || '').trim();
    if (clean.length < 32) {
      if (!silent) setError('Paste a valid Solana token mint address.');
      return false;
    }
    const reqId = ++reqIdRef.current;
    if (!silent) {
      setLoading(true);
      setError('');
      setInspectedMint(clean);
      onMintChange?.(clean);
      prevPriceRef.current = null;
    }
    try {
      const data = await talvoApi.checkToken(clean);
      if (reqId !== reqIdRef.current) return false;
      const nextPrice = data?.market?.priceUsd;
      if (silent && prevPriceRef.current != null && nextPrice != null && nextPrice !== prevPriceRef.current) {
        setPricePulse(nextPrice > prevPriceRef.current ? 'up' : 'down');
        setTimeout(() => setPricePulse(''), 1400);
      }
      if (nextPrice != null) prevPriceRef.current = nextPrice;
      setResult(data);
      if (!silent) livePoll.markUpdated();
      return true;
    } catch (err) {
      if (reqId !== reqIdRef.current) return false;
      if (!silent) setError(err.message);
      return false;
    } finally {
      if (!silent && reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }

  const livePoll = useLivePolling(() => inspect(inspectedMint, { silent: true }), {
    intervalMs: 20_000,
    enabled: Boolean(inspectedMint && !loading),
  });

  useEffect(() => {
    const target = initialMint || 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
    setMintInput(target);
    inspect(target, { silent: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMint]);

  async function handleCheckFreshRisky() {
    setLoadingRisky(true);
    setError('');
    try {
      const sample = await talvoApi.getFreshRiskySample();
      setMintInput(sample.mint);
      await inspect(sample.mint);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingRisky(false);
    }
  }

  const presets = [
    { label: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
    { label: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
    { label: 'NVIDIA xStock (RWA)', mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh' },
    { label: 'WIF', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
  ];

  const trades = result?.security?.recentTrades;

  return (
    <div className="space-y-6">
      {/* Unified Token Safety Scanner Strip */}
      <div className="mint-card overflow-hidden rounded-2xl">
        <div className="border-b border-[#E4ECE9] bg-[#F8FBFA] px-5 py-5 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <h1 className="text-xl font-extrabold tracking-[-0.02em] text-[#0B1F1A] sm:text-2xl">
                3-Second Pre-Swap Token Check
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[#526863] sm:text-sm">
                Paste any Solana token before you buy or accept it. Plain-English safety verdict powered by live
                CoinGecko liquidity, LP-stripped whale share, RWA verification, and recent trade pressure.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCheckFreshRisky}
                disabled={loadingRisky}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-[#FFF5F7] px-3.5 py-2 text-xs font-bold text-[#BE123C] transition hover:bg-rose-100 cursor-pointer"
              >
                {loadingRisky ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Flame className="h-3.5 w-3.5" />}
                Test Live New Thin Pool
              </button>
              <LivePulseBar />
            </div>
          </div>
        </div>

        <div className="space-y-3.5 p-5 sm:px-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              inspect(mintInput);
            }}
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5B726C]" />
              <input
                type="text"
                value={mintInput}
                onChange={(e) => setMintInput(e.target.value)}
                placeholder="Paste any Solana token mint address..."
                className="w-full rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] py-3 pl-10 pr-3 font-mono text-xs text-[#0B1F1A] focus:border-[#059669] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-[#059669] px-7 py-3 text-xs font-extrabold text-white transition hover:bg-[#047857] disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Checking...' : 'Check Token'}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#5B726C]">Quick tokens:</span>
            {presets.map((p) => {
              const active = mintInput === p.mint;
              return (
                <button
                  key={p.mint}
                  type="button"
                  onClick={() => {
                    setMintInput(p.mint);
                    inspect(p.mint);
                  }}
                  className={`rounded-xl border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'border-[#059669] bg-[#EBF5F1] text-[#047857]'
                      : 'border-[#DCE7E3] bg-white text-[#526863] hover:border-[#9CC8B8] hover:text-[#0B1F1A]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-[#FFF5F7] px-4 py-3 text-xs font-semibold text-[#BE123C]">
              {error}
            </div>
          )}
        </div>
      </div>

      {loading && (
        <div className="mint-card flex items-center justify-center gap-2.5 rounded-2xl py-16 text-sm font-medium text-[#526863]">
          <Loader2 className="h-5 w-5 animate-spin text-[#059669]" />
          Running RWA-aware safety and liquidity checks...
        </div>
      )}

      {/* Balanced 2-Column Results Workspace */}
      {!loading && result && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-7">
            <SafetyShieldCard
              safety={result}
              accepted={result.assessment?.verdict !== 'BLOCKED'}
              siblingLinks={result.siblingLinks}
            />
          </div>

          <div className="space-y-5 lg:col-span-5 lg:sticky lg:top-20">
            <div className="mint-card overflow-hidden rounded-2xl">
              <div className="bg-[#0B1F1A] px-5 py-4 text-white">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#9BC4B7]">Live Price · 7D</p>
                    <p
                      className={`mt-1 font-mono text-2xl font-extrabold tracking-tight tabular-nums transition-colors duration-500 ${
                        pricePulse === 'up'
                          ? 'text-[#34D399]'
                          : pricePulse === 'down'
                            ? 'text-[#FDA4AF]'
                            : 'text-white'
                      }`}
                    >
                      ${result.market.priceUsd < 0.01 ? result.market.priceUsd.toFixed(7) : result.market.priceUsd.toFixed(4)}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-xs font-bold ${
                      result.market.priceChange24hPct >= 0
                        ? 'bg-[#059669]/25 text-[#6EE7B7]'
                        : 'bg-rose-500/25 text-[#FDA4AF]'
                    }`}
                  >
                    {result.market.priceChange24hPct >= 0 ? (
                      <TrendingUp className="h-3.5 w-3.5" />
                    ) : (
                      <TrendingDown className="h-3.5 w-3.5" />
                    )}
                    {result.market.priceChange24hPct > 0 ? '+' : ''}
                    {result.market.priceChange24hPct}%
                  </span>
                </div>
              </div>
              <div className="p-5">
                <Sparkline points={result.sparkline} livePrice={result.market.priceUsd} />
              </div>
            </div>

            <div className="mint-card rounded-2xl p-5 space-y-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.07em] text-[#5B726C]">
                  Recent DEX Activity ({trades?.sampled || 0} trades)
                </p>
                <div className="mt-3 flex items-center justify-between font-mono text-xs font-bold">
                  <span className="text-[#059669]">Buys: {trades?.buys || 0}</span>
                  <span className="text-[#E11D48]">Sells: {trades?.sells || 0}</span>
                </div>
                <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-[#EBF5F1]">
                  <div
                    className="bg-[#059669]"
                    style={{
                      width: `${trades?.sampled ? Math.round((trades.buys / trades.sampled) * 100) : 50}%`,
                    }}
                  />
                  <div
                    className="bg-[#E11D48]"
                    style={{
                      width: `${trades?.sampled ? Math.round((trades.sells / trades.sampled) * 100) : 50}%`,
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 divide-x divide-[#E4ECE9] overflow-hidden rounded-xl border border-[#DCE7E3] bg-[#F8FBFA] text-xs">
                <div className="px-3.5 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#5B726C]">Holders</p>
                  <p className="mt-1 font-mono text-sm font-extrabold text-[#0B1F1A] tabular-nums">
                    {(result.security.holderCount || 0).toLocaleString()}
                  </p>
                </div>
                <div className="px-3.5 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#5B726C]">Pool Age</p>
                  <p className="mt-1 font-mono text-sm font-extrabold text-[#0B1F1A] tabular-nums">
                    {result.market.poolAgeHours != null
                      ? result.market.poolAgeHours >= 48
                        ? `${Math.round(result.market.poolAgeHours / 24)}d`
                        : `${result.market.poolAgeHours}h`
                      : 'N/A'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <CoinGeckoAttribution provenance={result?.provenance} />
    </div>
  );
}
