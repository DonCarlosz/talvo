import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, ShieldCheck } from 'lucide-react';

export function CoinGeckoAttribution({ provenance, compact = false }) {
  const [open, setOpen] = useState(false);
  const citations = provenance?.citations || [];

  return (
    <div
      className={
        compact
          ? 'text-xs text-[#526863]'
          : 'rounded-2xl border border-[#DCE7E3] bg-white px-5 py-3.5 text-xs text-[#526863]'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F1F1C]">
            <span className="inline-block h-2 w-2 rounded-full bg-[#059669]" />
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-[#059669]/50 underline-offset-2 hover:text-[#059669]"
            >
              Data by CoinGecko API
            </a>
          </span>
          <span className="text-[#DCE7E3]">·</span>
          <a
            href="https://www.geckoterminal.com"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[#0F1F1C]"
          >
            On-chain pools via GeckoTerminal
          </a>
        </div>

        {citations.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full border border-[#DCE7E3] bg-[#ECF4F1] px-3 py-1 font-mono text-[11px] font-semibold text-[#0F1F1C] transition hover:border-[#059669] cursor-pointer"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
            {citations.length} live API calls
            {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        )}
      </div>

      {provenance?.disclaimer && !compact && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-[#526863]/85">{provenance.disclaimer}</p>
      )}

      {open && citations.length > 0 && (
        <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[#DCE7E3] pt-3 md:grid-cols-2">
          {citations.map((c) => (
            <div
              key={`${c.callId}-${c.fetchedAt}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE7E3] bg-[#F6F9F8] px-3 py-2 font-mono text-[11px]"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="rounded bg-[#059669] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {c.callId}
                </span>
                <span className="truncate text-[#0F1F1C]">{c.endpoint}</span>
              </div>
              <div className="flex items-center gap-2 text-[#526863]">
                <span>{c.cacheHit ? 'cached' : `${c.latencyMs}ms`}</span>
                <a
                  href={c.docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 font-semibold text-[#0EA5E9] hover:underline"
                >
                  docs
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
