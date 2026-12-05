import { Connection, Transaction } from '@solana/web3.js';

const DEVNET_RPC = 'https://api.devnet.solana.com';

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function detectSolanaProvider() {
  if (typeof window === 'undefined') return null;
  if (window.phantom?.solana?.isPhantom) {
    return { name: 'Phantom', provider: window.phantom.solana };
  }
  if (window.solana?.isPhantom) {
    return { name: 'Phantom', provider: window.solana };
  }
  if (window.solflare?.isSolflare) {
    return { name: 'Solflare', provider: window.solflare };
  }
  if (window.backpack?.solana) {
    return { name: 'Backpack', provider: window.backpack.solana };
  }
  if (window.solana) {
    return { name: 'Solana Wallet', provider: window.solana };
  }
  return null;
}

export async function connectSolanaWallet() {
  const detected = detectSolanaProvider();
  if (!detected) {
    throw new Error('No Solana wallet extension found. Install Phantom or Solflare, or scan the Solana Pay QR code.');
  }
  const resp = await detected.provider.connect();
  const publicKey = resp?.publicKey?.toString() || detected.provider.publicKey?.toString();
  if (!publicKey) throw new Error('Wallet connected but no public key was returned.');
  return {
    walletName: detected.name,
    publicKey,
    provider: detected.provider,
  };
}

export async function disconnectSolanaWallet(provider) {
  try {
    if (provider?.disconnect) await provider.disconnect();
  } catch {
    // ignore disconnect errors
  }
}

/**
 * Signs and broadcasts a server-prepared base64 Solana Devnet transaction through Phantom/Solflare.
 */
export async function signAndSendPreparedTx(provider, transactionBase64) {
  if (!provider) throw new Error('Connect a Solana wallet first.');
  const txBytes = base64ToUint8Array(transactionBase64);
  const tx = Transaction.from(txBytes);

  if (typeof provider.signAndSendTransaction === 'function') {
    const res = await provider.signAndSendTransaction(tx);
    return typeof res === 'string' ? res : res.signature;
  }

  if (typeof provider.signTransaction === 'function') {
    const signed = await provider.signTransaction(tx);
    const connection = new Connection(DEVNET_RPC, 'confirmed');
    return connection.sendRawTransaction(signed.serialize());
  }

  throw new Error('Connected wallet does not support signAndSendTransaction or signTransaction.');
}

export function shortAddress(addr) {
  if (!addr || addr.length < 12) return addr || '';
  return `${addr.slice(0, 4)}...${addr.slice(-4)}`;
}
