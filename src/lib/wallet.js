import { Connection, Transaction } from '@solana/web3.js';

const DEVNET_RPC = 'https://api.devnet.solana.com';
const AUTOCONNECT_KEY = 'talvo_wallet_autoconnect';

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
    throw new Error('No Solana wallet extension found. Install Phantom, Solflare, or Backpack (Devnet) to unlock this action.');
  }
  const resp = await detected.provider.connect();
  const publicKey = resp?.publicKey?.toString() || detected.provider.publicKey?.toString();
  if (!publicKey) throw new Error('Wallet connected but no public key was returned.');
  try {
    window.localStorage.setItem(AUTOCONNECT_KEY, '1');
  } catch {
    // ignore storage limits
  }
  return {
    walletName: detected.name,
    publicKey,
    provider: detected.provider,
  };
}

/**
 * Silently reconnects an already-trusted Solana wallet on full page refresh
 * so users never lose wallet-gated access when pressing F5.
 */
export async function eagerReconnectSolanaWallet() {
  if (typeof window === 'undefined') return null;
  try {
    if (window.localStorage.getItem(AUTOCONNECT_KEY) !== '1') return null;
  } catch {
    return null;
  }

  const detected = detectSolanaProvider();
  if (!detected?.provider?.connect) return null;

  try {
    const resp = await detected.provider.connect({ onlyIfTrusted: true });
    const publicKey = resp?.publicKey?.toString() || detected.provider.publicKey?.toString();
    if (!publicKey) return null;
    return {
      walletName: detected.name,
      publicKey,
      provider: detected.provider,
    };
  } catch {
    return null;
  }
}

export async function disconnectSolanaWallet(provider) {
  try {
    window.localStorage.removeItem(AUTOCONNECT_KEY);
  } catch {
    // ignore storage limits
  }
  try {
    if (provider?.disconnect) await provider.disconnect();
  } catch {
    // ignore disconnect errors
  }
}

export function subscribeSolanaWalletEvents(provider, { onAccountChanged, onDisconnect }) {
  if (!provider || typeof provider.on !== 'function') return () => {};

  const handleAccountChange = (nextPubkey) => {
    const addr = nextPubkey?.toString?.() || '';
    if (addr) onAccountChanged?.(addr);
    else onDisconnect?.();
  };
  const handleDisconnect = () => onDisconnect?.();

  provider.on('accountChanged', handleAccountChange);
  provider.on('disconnect', handleDisconnect);

  return () => {
    provider.off?.('accountChanged', handleAccountChange);
    provider.off?.('disconnect', handleDisconnect);
    provider.removeListener?.('accountChanged', handleAccountChange);
    provider.removeListener?.('disconnect', handleDisconnect);
  };
}

/**
 * Signs and broadcasts a server-prepared base64 Solana Devnet transaction through Phantom/Solflare/Backpack.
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
