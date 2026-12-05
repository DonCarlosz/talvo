import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import QRCode from 'qrcode';

const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const DEFAULT_DEVNET_RPC = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';

export function getSolanaConnection() {
  return new Connection(DEFAULT_DEVNET_RPC, 'confirmed');
}

export function buildSolanaPayUri({ recipient, solAmount, label = 'Talvo', message = '', memo = '' }) {
  const params = new URLSearchParams();
  if (solAmount && Number(solAmount) > 0) {
    params.set('amount', Number(solAmount).toFixed(6));
  }
  if (label) params.set('label', label);
  if (message) params.set('message', message.slice(0, 64));
  if (memo) params.set('memo', memo.slice(0, 64));
  return `solana:${recipient}?${params.toString()}`;
}

export async function generateQrDataUrl(text) {
  return QRCode.toDataURL(text, {
    width: 260,
    margin: 2,
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });
}

/**
 * Builds a real unsigned Solana Devnet settlement transaction (SystemProgram transfer + SPL Memo)
 * so customers/judges can sign with Phantom/Solflare or Solana Actions/Blinks and verify on Solscan Devnet.
 * Caps Devnet demo SOL amount cleanly so anyone with a small Devnet faucet balance can test smoothly.
 */
export async function buildDevnetSettlementTx({
  payerAddress,
  merchantAddress,
  solEquivalent,
  invoiceId,
  fiatDisplay,
  paySymbol,
  capDevnetSol = 0.02,
}) {
  const payer = new PublicKey(payerAddress);
  const merchant = new PublicKey(merchantAddress);
  const connection = getSolanaConnection();

  // Keep Devnet transfer affordable for faucet wallets while encoding exact CoinGecko quote in on-chain Memo
  const rawSol = Number(solEquivalent) || 0.005;
  const devnetTransferSol = Number(Math.min(Math.max(rawSol, 0.0005), capDevnetSol).toFixed(6));
  const lamports = Math.round(devnetTransferSol * LAMPORTS_PER_SOL);

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');

  const memoText = `TALVO|inv:${invoiceId}|fiat:${fiatDisplay}|pay:${paySymbol}|settle:USDC`;
  const memoIx = new TransactionInstruction({
    keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
    programId: MEMO_PROGRAM_ID,
    data: Buffer.from(memoText, 'utf8'),
  });

  const tx = new Transaction({
    feePayer: payer,
    recentBlockhash: blockhash,
  })
    .add(
      SystemProgram.transfer({
        fromPubkey: payer,
        toPubkey: merchant,
        lamports,
      })
    )
    .add(memoIx);

  const serializedBase64 = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');

  return {
    transactionBase64: serializedBase64,
    blockhash,
    lastValidBlockHeight,
    devnetTransferSol,
    memoText,
    network: 'devnet',
  };
}

export async function verifyDevnetSignature(signature) {
  try {
    const connection = getSolanaConnection();
    const status = await connection.getSignatureStatus(signature, { searchTransactionHistory: true });
    const confirmed = Boolean(status?.value && !status.value.err);
    return {
      verified: confirmed,
      confirmationStatus: status?.value?.confirmationStatus || 'unknown',
      slot: status?.value?.slot || null,
      explorerUrl: `https://solscan.io/tx/${signature}?cluster=devnet`,
    };
  } catch (err) {
    return {
      verified: false,
      confirmationStatus: 'rpc_check_failed',
      error: err.message,
      explorerUrl: `https://solscan.io/tx/${signature}?cluster=devnet`,
    };
  }
}
