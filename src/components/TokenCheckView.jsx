import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Flame,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { talvoApi } from '../lib/api.js';
import { useLivePolling } from '../lib/useLivePolling.js';
import { LivePulseBar } from './LivePulseBar.jsx';
import { CoinGeckoAttribution } from './CoinGeckoAttribution.jsx';

function fmtUsd(val) {
  const n = Number(val || 0);
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${Math.round(n).toLocaleString()}`;
}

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
            <stop offset="0%" stopColor={color} stopOpacity="0.22" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#talvoSpark)" />
        <path d={linePath} fill="none" stroke={color} strokeWidth="2.4" vectorEffect="non-scaling-stroke" />
        <circle cx={last.x} cy={last.y} r="6" fill={color} opacity="0.25" />
        <circle cx={last.x} cy={last.y} r="3" fill={color} />
      </svg>
      <div className="flex items-center justify-between font-mono text-[10px] text-[#526863] tabular-nums">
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
  const verdict = result?.assessment?.verdict || 'CAUTION';
  const isSafe = verdict === 'SAFE';
  const isBlocked = verdict === 'BLOCKED';
  const vMeta = isBlocked
    ? { badge: 'bg-[#E11D48] text-white', text: 'text-[#E11D48]', label: 'Blocked risk profile', Icon: ShieldAlert }
    : isSafe
      ? { badge: 'bg-[#059669] text-white', text: 'text-[#059669]', label: 'Safe to pay or hold', Icon: ShieldCheck }
      : { badge: 'bg-[#D97706] text-white', text: 'text-[#D97706]', label: 'Use caution', Icon: AlertTriangle };
  const VerdictIcon = vMeta.Icon;

  return (
    <div className="space-y-6">
      {/* FULL-WIDTH TOKEN SCANNER COMMAND BAND */}
      <section className="mint-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#059669]">
              PRE-SWAP CONSUMER SAFETY SHIELD
            </div>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#0F1F1C] sm:text-3xl">
              3-Second Solana Token Safety Check
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#526863]">
              Paste any of 51M+ Solana tokens before you buy or accept it. Plain-English verdict powered by live
              CoinGecko liquidity, LP-stripped whale share, RWA verification, and recent trade pressure.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <LivePulseBar />
            <button
              type="button"
              onClick={handleCheckFreshRisky}
              disabled={loadingRisky}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-[#E11D48] hover:bg-rose-100 cursor-pointer"
            >
              {loadingRisky ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Flame className="h-3.5 w-3.5" />}
              Test Live New Thin Pool
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            inspect(mintInput);
          }}
          className="mt-4 flex flex-col gap-2.5 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#526863]" />
            <input
              type="text"
              value={mintInput}
              onChange={(e) => setMintInput(e.target.value)}
              placeholder="Paste any Solana token mint address..."
              className="w-full rounded-xl border border-[#DCE7E3] bg-[#F6F9F8] py-3 pl-10 pr-3 font-mono text-xs text-[#0F1F1C] focus:border-[#059669] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-[#059669] px-7 py-3 text-xs font-bold text-white hover:bg-[#047857] disabled:opacity-60 cursor-pointer"
          >
            {loading ? 'Checking...' : 'Check Token'}
          </button>
        </form>

        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[#526863]">Quick tokens:</span>
          {presets.map((p) => (
            <button
              key={p.mint}
              type="button"
              onClick={() => {
                setMintInput(p.mint);
                inspect(p.mint);
              }}
              className={`rounded-full border px-3.5 py-1 text-xs font-semibold transition cursor-pointer ${
                mintInput === p.mint
                  ? 'border-[#059669] bg-[#ECF4F1] text-[#059669]'
                  : 'border-[#DCE7E3] bg-[#F6F9F8] text-[#526863] hover:border-[#059669] hover:text-[#0F1F1C]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-[#BE123C]">
            {error}
          </div>
        )}
      </section>

      {loading && (
        <div className="mint-card flex items-center justify-center gap-2 rounded-2xl py-16 text-sm text-[#526863]">
          <Loader2 className="h-5 w-5 animate-spin text-[#059669]" />
          Running RWA-aware safety and liquidity checks...
        </div>
      )}

      {!loading && result && (
        <>
          {/* FULL-WIDTH 4-COLUMN TOKEN TELEMETRY STRIP */}
          <div className="mint-card grid grid-cols-2 divide-y divide-[#DCE7E3] overflow-hidden rounded-2xl lg:grid-cols-4 lg:divide-x lg:divide-y-0">
            <div className="border-r border-[#DCE7E3] p-4 lg:border-r-0">
              <div className="font-mono text-[10px] font-bold uppercase text-[#526863]">Live Price · 24h</div>
              <div
                className={`mt-1 inline-block rounded font-mono text-2xl font-extrabold tabular-nums transition-colors duration-500 ${
                  pricePulse === 'up'
                    ? 'bg-emerald-100 text-[#047857]'
                    : pricePulse === 'down'
                      ? 'bg-rose-100 text-[#BE123C]'
                      : 'text-[#0F1F1C]'
                }`}
              >
                ${result.market.priceUsd < 0.01 ? result.market.priceUsd.toFixed(7) : result.market.priceUsd.toFixed(4)}
              </div>
              <div
                className={`mt-1 inline-flex items-center gap-1 font-mono text-[11px] font-bold ${
                  result.market.priceChange24hPct >= 0 ? 'text-[#059669]' : 'text-[#E11D48]'
                }`}
              >
                {result.market.priceChange24hPct >= 0 ? (
                  <TrendingUp className="h-3 w-3" />
                ) : (
                  <TrendingDown className="h-3 w-3" />
                )}
                {result.market.priceChange24hPct > 0 ? '+' : ''}
                {result.market.priceChange24hPct}% (24h)
              </div>
            </div>

            <div className="p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#526863]">Safety Verdict</div>
              <div className={`mt-1 flex items-center gap-1.5 font-mono text-2xl font-extrabold ${vMeta.text}`}>
                <VerdictIcon className="h-5 w-5" />
                <span>
                  {verdict} · {result.assessment?.score}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-[#526863]">
                GT Score: {result.security?.gtScore != null ? `${result.security.gtScore}/100` : 'N/A'}
              </div>
            </div>

            <div className="border-r border-[#DCE7E3] p-4 lg:border-r-0">
              <div className="font-mono text-[10px] font-bold uppercase text-[#526863]">Pool Liquidity</div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-[#0F1F1C] tabular-nums">
                {fmtUsd(result.market?.totalReserveUsd)}
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#526863]">
                Top 10 Non-LP: {result.security?.top10ExclLpPct ?? 'N/A'}%
              </div>
            </div>

            <div className="p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#526863]">Holders &amp; Age</div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-[#0F1F1C] tabular-nums">
                {(result.security.holderCount || 0).toLocaleString()}
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#526863]">
                Pool age:{' '}
                {result.market.poolAgeHours != null
                  ? result.market.poolAgeHours >= 48
                    ? `${Math.round(result.market.poolAgeHours / 24)}d`
                    : `${result.market.poolAgeHours}h`
                  : 'N/A'}
              </div>
            </div>
          </div>

          {/* SINGLE SEAMLESS SPLIT SHEET: Safety Details (7/12) | 7D Sparkline & DEX Pressure (5/12) */}
          <section className="mint-card overflow-hidden rounded-2xl">
            <div className="grid grid-cols-1 divide-y divide-[#DCE7E3] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
              {/* Left 7/12: Plain-English Findings */}
              <div className="space-y-4 p-5 sm:p-6 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {result.token?.imageUrl ? (
                      <img
                        src={result.token.imageUrl}
                        alt={result.token.symbol}
                        className="h-11 w-11 rounded-full border border-[#DCE7E3] bg-white object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0F1F1C] font-mono text-xs font-bold text-white">
                        {(result.token?.symbol || 'T').slice(0, 3)}
                      </div>
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-extrabold text-[#0F1F1C]">
                          {result.token?.name} ({result.token?.symbol})
                        </h2>
                        {result.token?.isRwa && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#0EA5E9]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#0369A1]">
                            <Building2 className="h-3 w-3" />
                            Verified RWA · {result.token.rwaIssuer?.name}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#526863]">
                        {vMeta.label} · Mint/Freeze:{' '}
                        <span className="font-mono font-semibold text-[#0F1F1C]">
                          {result.security?.issuerAuthorityByDesign
                            ? 'Issuer-managed'
                            : result.security?.mintAuthorityEnabled || result.security?.freezeAuthorityEnabled
                              ? 'Active risk'
                              : 'Revoked'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-mono text-xs font-bold ${vMeta.badge}`}>
                    <VerdictIcon className="h-3.5 w-3.5" />
                    {verdict} · {result.assessment?.score}/100
                  </span>
                </div>

                <ul className="space-y-2 border-y border-[#DCE7E3] py-4 text-xs leading-relaxed text-[#0F1F1C]/90">
                  {(result.assessment?.plainEnglishSummary || []).slice(0, 4).map((line, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${vMeta.text}`} />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#526863]">
                  <span>Talvo computed verdict from live CoinGecko data (not an official CoinGecko field).</span>
                  {result.siblingLinks?.nchedoAudit && (
                    <div className="flex flex-wrap items-center gap-3">
                      <a
                        href={result.siblingLinks.nchedoAudit}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 font-semibold text-[#0F1F1C] hover:text-[#059669]"
                      >
                        Deep AI audit in Nchedo
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                      {result.siblingLinks.efuaEmbed && (
                        <a
                          href={result.siblingLinks.efuaEmbed}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 font-semibold text-[#0F1F1C] hover:text-[#0EA5E9]"
                        >
                          Live chart in Efua
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                      )}
                      {result.siblingLinks.ojaBacktest && (
                        <a
                          href={result.siblingLinks.ojaBacktest}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 font-semibold text-[#0F1F1C] hover:text-[#B45309]"
                        >
                          Backtest in Oja
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Right 5/12: 7D Sparkline + Recent DEX Buy/Sell Flow */}
              <div className="divide-y divide-[#DCE7E3] bg-[#F6F9F8]/50 lg:col-span-5">
                <div className="p-5 sm:p-6">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#526863]">
                    7-Day On-Chain Price Trajectory
                  </div>
                  <div className="mt-3">
                    <Sparkline points={result.sparkline} livePrice={result.market.priceUsd} />
                  </div>
                </div>

                <div className="p-5 sm:p-6">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#526863]">
                    Recent DEX Activity ({trades?.sampled || 0} sampled trades)
                  </p>
                  <div className="mt-3 flex items-center justify-between font-mono text-xs font-bold">
                    <span className="text-[#059669]">Buys: {trades?.buys || 0}</span>
                    <span className="text-[#E11D48]">Sells: {trades?.sells || 0}</span>
                  </div>
                  <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-[#ECF4F1]">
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
              </div>
            </div>
          </section>
        </>
      )}

      <CoinGeckoAttribution provenance={result?.provenance} />
    </div>
  );
}
