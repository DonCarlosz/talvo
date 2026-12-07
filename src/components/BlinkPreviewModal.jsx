import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { signAndSendPreparedTx } from '../lib/wallet.js';

export function BlinkPreviewModal({
  open,
  onClose,
  blinkActionUrl,
  wallet,
  onConnectWallet,
  onSignedTx,
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [actionData, setActionData] = useState(null);
  const [headersMeta, setHeadersMeta] = useState({
    status: null,
    version: '',
    blockchain: '',
  });
  const [showJson, setShowJson] = useState(false);
  const [copiedUri, setCopiedUri] = useState(false);
  const [executingHref, setExecutingHref] = useState('');
  const [execError, setExecError] = useState('');
  const [execReceipt, setExecReceipt] = useState(null);

  useEffect(() => {
    if (!open || !blinkActionUrl) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    setActionData(null);
    setExecError('');
    setExecReceipt(null);
    setShowJson(false);

    fetch(blinkActionUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        const version = res.headers.get('x-action-version') || '2.1.3';
        const blockchain = res.headers.get('x-blockchain-ids') || 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1';
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.message || body.error || `Action endpoint returned HTTP ${res.status}`);
        if (!cancelled) {
          setHeadersMeta({ status: res.status, version, blockchain });
          setActionData(body);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not fetch live Solana Action metadata.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, blinkActionUrl]);

  if (!open) return null;

  const solanaActionUri = blinkActionUrl ? `solana-action:${blinkActionUrl}` : '';

  let hostLabel = 'talvo-pay.onrender.com';
  try {
    hostLabel = new URL(blinkActionUrl).host;
  } catch {
    // keep default
  }

  function handleCopyUri() {
    if (!solanaActionUri) return;
    navigator.clipboard?.writeText(solanaActionUri);
    setCopiedUri(true);
    setTimeout(() => setCopiedUri(false), 1800);
  }

  async function handleExecuteAction(actionBtn) {
    if (!actionBtn?.href) return;
    setExecError('');
    setExecReceipt(null);
    setExecutingHref(actionBtn.href);
    try {
      let activeWallet = wallet;
      if (!activeWallet?.publicKey) {
        activeWallet = await onConnectWallet?.();
      }
      if (!activeWallet?.publicKey) {
        setExecutingHref('');
        return;
      }

      const res = await fetch(actionBtn.href, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: activeWallet.publicKey }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.message || body.error || `Blink POST returned HTTP ${res.status}`);
      }
      if (!body.transaction) {
        throw new Error('Action endpoint did not return a serialized Solana transaction.');
      }

      const signature = await signAndSendPreparedTx(activeWallet.provider, body.transaction);
      const receipt = {
        signature,
        message: body.message || 'Solana Blink transaction signed and confirmed on Devnet.',
        solscanUrl: `https://solscan.io/tx/${signature}?cluster=devnet`,
        explorerUrl: `https://explorer.solana.com/tx/${signature}?cluster=devnet`,
      };
      setExecReceipt(receipt);
      onSignedTx?.(receipt);
    } catch (err) {
      setExecError(err.message || 'Blink action cancelled or failed on Solana Devnet.');
    } finally {
      setExecutingHref('');
    }
  }

  const actionButtons = actionData?.links?.actions || [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1F1C]/45 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mint-card flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-lg">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#DCE7E3] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#059669]" />
            <h3 className="text-sm font-extrabold text-[#0F1F1C]">Live Solana Blink Preview</h3>
            <span className="rounded border border-[#DCE7E3] bg-[#ECF4F1] px-2 py-0.5 font-mono text-[10px] font-bold text-[#059669]">
              Actions v{headersMeta.version || '2.1.3'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Blink preview"
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#DCE7E3] bg-[#F6F9F8] text-[#526863] transition hover:border-[#059669] hover:text-[#0F1F1C] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="space-y-4 overflow-y-auto bg-[#F6F9F8] p-5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs font-medium text-[#526863]">
              <Loader2 className="h-4 w-4 animate-spin text-[#059669]" />
              Fetching live Solana Action JSON from {hostLabel}...
            </div>
          ) : error ? (
            <div className="rounded border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-[#BE123C]">
              {error}
            </div>
          ) : actionData ? (
            <>
              {/* Live Spec Verification Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#DCE7E3] bg-white px-3.5 py-2 font-mono text-[10px] text-[#526863]">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#059669]">
                  <span className="h-2 w-2 rounded-full bg-[#059669]" />
                  HTTP {headersMeta.status || 200} OK · CORS *
                </span>
                <span className="truncate">Solana Devnet ({headersMeta.blockchain.slice(-10)})</span>
              </div>

              {/* Rendered Solana Blink Card (Unfurled directly from live GET /api/actions/pay/:id) */}
              <div className="overflow-hidden rounded-lg border border-[#DCE7E3] bg-white">
                <div className="flex items-center justify-center border-b border-[#DCE7E3] bg-[#ECF4F1]/65 px-6 py-7">
                  <div className="flex flex-col items-center gap-2.5 text-center">
                    <img
                      src={actionData.icon}
                      alt={actionData.title || 'Talvo Blink'}
                      className="h-20 w-20 rounded-lg"
                    />
                    <span className="rounded border border-[#059669]/25 bg-white px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#059669]">
                      Unfurled Solana Blink · {hostLabel}
                    </span>
                  </div>
                </div>

                <div className="space-y-3 p-4">
                  <div>
                    <h4 className="text-base font-extrabold text-[#0F1F1C]">{actionData.title}</h4>
                    <p className="mt-1 text-xs leading-relaxed text-[#526863]">{actionData.description}</p>
                  </div>

                  {/* Interactive Action Buttons from live links.actions[] */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {actionButtons.map((btn, idx) => {
                      const isBusy = executingHref === btn.href;
                      return (
                        <button
                          key={btn.href || idx}
                          type="button"
                          disabled={Boolean(executingHref)}
                          onClick={() => handleExecuteAction(btn)}
                          className={`inline-flex items-center justify-center gap-1.5 rounded px-3.5 py-2.5 text-xs font-bold transition cursor-pointer disabled:opacity-60 ${
                            idx === 0
                              ? 'bg-[#059669] text-white hover:bg-[#047857]'
                              : 'border border-[#DCE7E3] bg-[#F6F9F8] text-[#0F1F1C] hover:border-[#059669] hover:bg-[#ECF4F1]'
                          }`}
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : wallet?.publicKey ? (
                            <Wallet className="h-3.5 w-3.5" />
                          ) : (
                            <Lock className="h-3.5 w-3.5" />
                          )}
                          <span>{isBusy ? 'Signing Devnet Tx...' : btn.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {!wallet?.publicKey && (
                    <p className="text-[11px] text-[#526863]">
                      Clicking either Blink button connects Phantom or Solflare and sends a real{' '}
                      <code className="font-mono font-semibold text-[#0F1F1C]">POST</code> to our Actions endpoint to
                      build a Solana Devnet settlement transaction.
                    </p>
                  )}

                  {execError && (
                    <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                      {execError}
                    </div>
                  )}

                  {execReceipt && (
                    <div className="space-y-2 rounded border border-[#059669]/30 bg-[#ECF4F1] p-3 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-[#059669]">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>Blink Action Confirmed on Solana Devnet</span>
                      </div>
                      <p className="text-[11px] text-[#0F1F1C]">{execReceipt.message}</p>
                      <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                        <a
                          href={execReceipt.solscanUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-[#059669] hover:underline"
                        >
                          Solscan Devnet <ExternalLink className="h-3 w-3" />
                        </a>
                        <a
                          href={execReceipt.explorerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[#0F1F1C] hover:text-[#059669]"
                        >
                          Solana Explorer <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Shareable solana-action: URI + Raw JSON Inspector */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyUri}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded border border-[#DCE7E3] bg-white px-3 py-2 text-xs font-bold text-[#0F1F1C] transition hover:border-[#059669] hover:bg-[#ECF4F1] cursor-pointer"
                  >
                    {copiedUri ? <Check className="h-3.5 w-3.5 text-[#059669]" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedUri ? 'Copied solana-action URI' : 'Copy solana-action: URI'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowJson((v) => !v)}
                    className="inline-flex items-center justify-center gap-1.5 rounded border border-[#DCE7E3] bg-white px-3 py-2 font-mono text-xs font-semibold text-[#526863] transition hover:border-[#059669] hover:text-[#0F1F1C] cursor-pointer"
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    {showJson ? 'Hide JSON' : 'Inspect JSON'}
                  </button>
                </div>

                {showJson && (
                  <pre className="max-h-48 overflow-auto rounded border border-[#DCE7E3] bg-white p-3 font-mono text-[10px] leading-relaxed text-[#0F1F1C]">
                    {JSON.stringify(actionData, null, 2)}
                  </pre>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 font-mono text-[10px] text-[#526863]">
                  <a
                    href={blinkActionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#0F1F1C] hover:text-[#059669]"
                  >
                    Raw GET Endpoint <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                  <a
                    href="/actions.json"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#0F1F1C] hover:text-[#059669]"
                  >
                    /actions.json Rules <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
