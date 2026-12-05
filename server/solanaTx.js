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

  const cleanMemo = `TALVO|inv:${String(invoiceId).slice(0, 32)}|fiat:${String(fiatDisplay).slice(0, 32)}|pay:${String(paySymbol).slice(0, 16)}|settle:USDC`
    .replace(/[\u0000-\u001F\u007F]/g, '');
  const memoText = cleanMemo;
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

const SOLANA_SIG_REGEX = /^[1-9A-HJ-NP-Za-km-z]{64,96}$/;

export async function verifyDevnetSignature(signature) {
  const cleanSig = String(signature || '').trim();
  if (!SOLANA_SIG_REGEX.test(cleanSig)) {
    return {
      verified: false,
      confirmationStatus: 'invalid_signature_format',
      slot: null,
      explorerUrl: null,
    };
  }

  try {
    const connection = getSolanaConnection();
    // Poll briefly so freshly submitted Devnet transactions have time to propagate
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const status = await connection.getSignatureStatus(cleanSig, { searchTransactionHistory: true });
      if (status?.value) {
        const confirmed = !status.value.err;
        return {
          verified: confirmed,
          confirmationStatus: status.value.confirmationStatus || (confirmed ? 'confirmed' : 'failed'),
          slot: status.value.slot || null,
          explorerUrl: `https://solscan.io/tx/${cleanSig}?cluster=devnet`,
        };
      }
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    }
    return {
      verified: false,
      confirmationStatus: 'not_found_on_devnet',
      slot: null,
      explorerUrl: `https://solscan.io/tx/${cleanSig}?cluster=devnet`,
    };
  } catch (err) {
    return {
      verified: false,
      confirmationStatus: 'rpc_check_failed',
      error: err.message,
      explorerUrl: `https://solscan.io/tx/${cleanSig}?cluster=devnet`,
    };
  }
}
