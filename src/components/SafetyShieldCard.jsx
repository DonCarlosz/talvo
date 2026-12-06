import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

function fmtUsd(val) {
  const n = Number(val || 0);
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${Math.round(n).toLocaleString()}`;
}

export function SafetyShieldCard({
  safety,
  accepted = true,
  blockReason = null,
  siblingLinks = null,
  embedded = false,
}) {
  if (!safety) return null;

  const verdict = safety.assessment?.verdict || 'CAUTION';
  const isSafe = verdict === 'SAFE' && accepted;
  const isBlocked = verdict === 'BLOCKED' || !accepted;

  const palette = isBlocked
    ? {
        border: 'border-rose-200',
        tintBg: 'bg-[#FFF5F7]',
        badgeBg: 'border border-rose-200 bg-rose-100 text-[#BE123C]',
        title: 'Blocked to protect checkout',
        Icon: ShieldAlert,
        iconColor: 'text-[#E11D48]',
      }
    : isSafe
      ? {
          border: 'border-[#C6E3D7]',
          tintBg: 'bg-[#F3FAF7]',
          badgeBg: 'border border-[#B7DFCF] bg-[#E3F4EC] text-[#047857]',
          title: 'Verified safe to pay with',
          Icon: ShieldCheck,
          iconColor: 'text-[#059669]',
        }
      : {
          border: 'border-amber-200',
          tintBg: 'bg-[#FFFBEB]',
          badgeBg: 'border border-amber-200 bg-amber-100 text-[#B45309]',
          title: 'Proceed with caution',
          Icon: AlertTriangle,
          iconColor: 'text-[#D97706]',
        };

  const StatusIcon = palette.Icon;

  const wrapperClass = embedded
    ? `rounded-xl border ${palette.border} ${palette.tintBg} p-4 sm:p-5`
    : `rounded-2xl border ${palette.border} bg-white overflow-hidden`;

  return (
    <div className={wrapperClass}>
      {/* Header Row */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 ${
          embedded ? '' : `${palette.tintBg} border-b ${palette.border} px-5 py-4`
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          {safety.token?.imageUrl ? (
            <img
              src={safety.token.imageUrl}
              alt={safety.token.symbol}
              className="h-10 w-10 shrink-0 rounded-full border border-[#D9E5E0] bg-white object-cover"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0B1F1A] font-mono text-xs font-bold text-white">
              {(safety.token?.symbol || 'T').slice(0, 3)}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-[15px] font-extrabold tracking-tight text-[#0B1F1A]">
                {safety.token?.name}
              </span>
              <span className="font-mono text-xs font-semibold text-[#526863]">
                {safety.token?.symbol}
              </span>
              {safety.token?.isRwa && (
                <span className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-[#0369A1]">
                  <Building2 className="h-3 w-3" />
                  RWA · {safety.token.rwaIssuer?.name}
                </span>
              )}
            </div>
            <p className="text-xs font-medium text-[#526863]">{palette.title}</p>
          </div>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] font-bold tracking-tight ${palette.badgeBg}`}
        >
          <StatusIcon className="h-3.5 w-3.5" />
          {verdict} · {safety.assessment?.score}/100
        </span>
      </div>

      <div className={embedded ? 'mt-4 space-y-4' : 'p-5 space-y-4'}>
        {blockReason && isBlocked && (
          <div className="rounded-xl border border-rose-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#BE123C]">
            {blockReason}
          </div>
        )}

        {/* Unified 4-Cell Metric Strip (Clean Hairline Dividers, Zero Awkward Wrapping) */}
        <div className="grid grid-cols-2 divide-y divide-[#E4ECE9] overflow-hidden rounded-xl border border-[#DCE7E3] bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#5B726C]">Liquidity</p>
            <p className="mt-1 font-mono text-[13px] font-bold text-[#0B1F1A] tabular-nums">
              {fmtUsd(safety.market?.totalReserveUsd)}
            </p>
          </div>
          <div className="border-l border-[#E4ECE9] px-3.5 py-3 sm:border-l-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#5B726C]">Top 10 Non-LP</p>
            <p className="mt-1 font-mono text-[13px] font-bold text-[#0B1F1A] tabular-nums">
              {safety.security?.top10ExclLpPct ?? 'N/A'}%
            </p>
          </div>
          <div className="px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#5B726C]">GT Score</p>
            <p className="mt-1 font-mono text-[13px] font-bold text-[#0B1F1A] tabular-nums">
              {safety.security?.gtScore != null ? `${safety.security.gtScore}/100` : 'N/A'}
            </p>
          </div>
          <div className="border-l border-[#E4ECE9] px-3.5 py-3 sm:border-l-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#5B726C]">Mint / Freeze</p>
            <p className="mt-1 whitespace-nowrap font-mono text-[13px] font-bold text-[#0B1F1A]">
              {safety.security?.issuerAuthorityByDesign
                ? 'Issuer-managed'
                : safety.security?.mintAuthorityEnabled || safety.security?.freezeAuthorityEnabled
                  ? 'Active risk'
                  : 'Revoked'}
            </p>
          </div>
        </div>

        {/* Plain-English Safety Findings */}
        <ul className="space-y-1.5 text-xs leading-relaxed text-[#2A3F3A]">
          {(safety.assessment?.plainEnglishSummary || []).slice(0, 3).map((line, i) => (
            <li key={i} className="flex items-start gap-2">
              <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${palette.iconColor}`} />
              <span>{line}</span>
            </li>
          ))}
        </ul>

        {/* Footer Attribution & Sibling Deep Links */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-3 text-[11px] text-[#5B726C]">
          <span>Computed by Talvo from live CoinGecko data (not an official CoinGecko field).</span>
          {siblingLinks?.nchedoAudit && (
            <div className="flex items-center gap-3.5">
              <a
                href={siblingLinks.nchedoAudit}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 font-semibold text-[#0B1F1A] transition hover:text-[#059669]"
              >
                Deep AI audit in Nchedo
                <ArrowUpRight className="h-3 w-3" />
              </a>
              {siblingLinks.efuaEmbed && (
                <a
                  href={siblingLinks.efuaEmbed}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 font-semibold text-[#0B1F1A] transition hover:text-[#059669]"
                >
                  Live chart in Efua
                  <ArrowUpRight className="h-3 w-3" />
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
