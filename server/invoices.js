import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PublicKey } from '@solana/web3.js';
import { SUPPORTED_FIAT_CURRENCIES, sanitizeText } from './qelvo/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const STORE_PATH = path.join(DATA_DIR, 'invoices.json');

const SUPPORTED_FIAT_SET = new Set(SUPPORTED_FIAT_CURRENCIES.map((c) => c.code));
const PRESET_INVOICE_IDS = new Set(['lagos-brand-kit', 'london-coffee', 'berlin-design', 'creator-tip-jar']);
const MAX_STORED_INVOICES = 150;

// Default verified Solana Devnet demo merchant address (can be overridden by any merchant wallet)
export const DEMO_MERCHANT_WALLET = 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg';

const invoices = new Map();

export function isPresetInvoice(id) {
  return PRESET_INVOICE_IDS.has(String(id || ''));
}

function getPresetList() {
  return [
    {
      id: 'lagos-brand-kit',
      merchantName: 'Kora Creative Studio',
      merchantCity: 'Lagos, Nigeria',
      itemTitle: 'Brand Identity & Logo Sprint',
      fiatAmount: 75000,
      fiatCode: 'NGN',
      merchantWallet: DEMO_MERCHANT_WALLET,
      strictSafety: true,
      openAmount: false,
      status: 'OPEN',
      createdAt: '2026-12-05T00:00:00.000Z',
      receipt: null,
    },
    {
      id: 'london-coffee',
      merchantName: 'Shoreditch Roasters',
      merchantCity: 'London, UK',
      itemTitle: 'Single-Origin Espresso & Beans',
      fiatAmount: 18.5,
      fiatCode: 'GBP',
      merchantWallet: DEMO_MERCHANT_WALLET,
      strictSafety: false,
      openAmount: false,
      status: 'OPEN',
      createdAt: '2026-12-05T00:05:00.000Z',
      receipt: null,
    },
    {
      id: 'berlin-design',
      merchantName: 'Atelier Mitte',
      merchantCity: 'Berlin, Germany',
      itemTitle: 'UI Audit & Prototype Package',
      fiatAmount: 65,
      fiatCode: 'EUR',
      merchantWallet: DEMO_MERCHANT_WALLET,
      strictSafety: true,
      openAmount: false,
      status: 'OPEN',
      createdAt: '2026-12-05T00:10:00.000Z',
      receipt: null,
    },
    {
      id: 'creator-tip-jar',
      merchantName: 'Creator Tip Jar',
      merchantCity: 'Solana OSS · Open Amount',
      itemTitle: 'Pay-What-You-Want Creator Support',
      fiatAmount: 15,
      fiatCode: 'USD',
      merchantWallet: DEMO_MERCHANT_WALLET,
      strictSafety: false,
      openAmount: true,
      status: 'OPEN',
      createdAt: '2026-12-05T00:12:00.000Z',
      receipt: null,
    },
  ];
}

function saveStoreToDisk() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const serialized = JSON.stringify([...invoices.values()], null, 2);
    fs.writeFileSync(STORE_PATH, serialized, 'utf8');
  } catch {
    // Non-fatal in read-only or ephemeral container environments
  }
}

function loadStoreFromDisk() {
  for (const preset of getPresetList()) {
    invoices.set(preset.id, preset);
  }
  try {
    if (!fs.existsSync(STORE_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
    if (!Array.isArray(raw)) return;
    for (const item of raw.slice(0, MAX_STORED_INVOICES)) {
      if (item && typeof item === 'object' && typeof item.id === 'string' && item.id.length <= 48) {
        invoices.set(item.id, item);
      }
    }
  } catch {
    // Ignore corrupt local cache and keep seeded presets
  }
}

loadStoreFromDisk();

/**
 * Encodes a custom invoice into a compact URL-safe token so shared payment links
 * and Solana Blinks survive Render Free tier spin-downs with zero external DB required.
 */
export function encodeInvoiceSnapshot(inv) {
  if (!inv || isPresetInvoice(inv.id)) return '';
  const compact = {
    id: String(inv.id).slice(0, 40),
    m: String(inv.merchantName || '').slice(0, 60),
    c: String(inv.merchantCity || 'Global').slice(0, 40),
    t: String(inv.itemTitle || '').slice(0, 80),
    a: Number(inv.fiatAmount),
    f: String(inv.fiatCode || 'USD').toUpperCase(),
    w: String(inv.merchantWallet || DEMO_MERCHANT_WALLET),
    s: inv.strictSafety ? 1 : 0,
    o: inv.openAmount ? 1 : 0,
    ts: inv.createdAt || new Date().toISOString(),
  };
  return Buffer.from(JSON.stringify(compact), 'utf8').toString('base64url');
}

export function decodeInvoiceSnapshot(token) {
  if (!token || typeof token !== 'string' || token.length > 1024) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return null;
  try {
    const json = Buffer.from(token, 'base64url').toString('utf8');
    if (json.length > 1024) return null;
    const raw = JSON.parse(json);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

    const id = sanitizeText(raw.id || '', 40);
    if (!id || !/^[a-z0-9-]+$/i.test(id)) return null;

    const amount = Number(raw.a);
    if (!Number.isFinite(amount) || amount < 0.01 || amount > 100_000_000) return null;

    const fiatCode = String(raw.f || '').toUpperCase();
    if (!SUPPORTED_FIAT_SET.has(fiatCode)) return null;

    const cleanWallet = String(raw.w || '').trim();
    new PublicKey(cleanWallet);

    return {
      id,
      merchantName: sanitizeText(raw.m || 'Talvo Merchant', 60) || 'Talvo Merchant',
      merchantCity: sanitizeText(raw.c || 'Global', 40) || 'Global',
      itemTitle: sanitizeText(raw.t || 'Payment Request', 80) || 'Payment Request',
      fiatAmount: Number(amount.toFixed(2)),
      fiatCode,
      merchantWallet: cleanWallet,
      strictSafety: raw.s !== 0,
      openAmount: raw.o === 1,
      status: 'OPEN',
      createdAt: sanitizeText(raw.ts || new Date().toISOString(), 40) || new Date().toISOString(),
      receipt: null,
    };
  } catch {
    return null;
  }
}

function attachShareToken(inv) {
  if (!inv) return null;
  const shareToken = encodeInvoiceSnapshot(inv);
  return shareToken ? { ...inv, shareToken } : { ...inv, shareToken: '' };
}

export function listInvoices() {
  return [...invoices.values()]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map(attachShareToken);
}

export function getInvoice(id) {
  const inv = invoices.get(id);
  return inv ? attachShareToken(inv) : null;
}

export function getOrHydrateInvoice(id, encodedToken = '') {
  const existing = invoices.get(id);
  if (existing) return attachShareToken(existing);

  const hydrated = decodeInvoiceSnapshot(encodedToken);
  if (!hydrated || (id && hydrated.id !== id)) return null;

  if (invoices.size >= MAX_STORED_INVOICES) {
    for (const existingId of invoices.keys()) {
      if (!PRESET_INVOICE_IDS.has(existingId)) {
        invoices.delete(existingId);
        break;
      }
    }
  }
  invoices.set(hydrated.id, hydrated);
  saveStoreToDisk();
  return attachShareToken(hydrated);
}

export function createInvoice({
  merchantName,
  merchantCity = 'Global',
  itemTitle,
  fiatAmount,
  fiatCode = 'NGN',
  merchantWallet = DEMO_MERCHANT_WALLET,
  strictSafety = true,
  openAmount = false,
}) {
  const amount = Number(fiatAmount);
  if (!Number.isFinite(amount) || amount < 0.01 || amount > 100_000_000) {
    throw new Error('Invoice amount must be between 0.01 and 100,000,000.');
  }
  const cleanWallet = String(merchantWallet || DEMO_MERCHANT_WALLET).trim();
  try {
    // Strictly verify base58 Solana PublicKey so invalid strings never create unpayable invoices
    new PublicKey(cleanWallet);
  } catch {
    throw new Error('Merchant Solana wallet address is not a valid Solana public key.');
  }

  const normalizedFiat = String(fiatCode || 'NGN').toUpperCase();
  if (!SUPPORTED_FIAT_SET.has(normalizedFiat)) {
    throw new Error(`Unsupported fiat currency: ${normalizedFiat}. Supported: ${[...SUPPORTED_FIAT_SET].join(', ')}`);
  }

  const cleanMerchant = sanitizeText(merchantName || 'Talvo Merchant', 60) || 'Talvo Merchant';
  const cleanCity = sanitizeText(merchantCity || 'Global', 40) || 'Global';
  const cleanTitle = sanitizeText(itemTitle || 'Payment Request', 80) || 'Payment Request';

  const slug = cleanMerchant
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 14);
  const id = `${slug || 'inv'}-${crypto.randomBytes(3).toString('hex')}`;

  // Bound in-memory invoice map (preserving the 3 seeded showcase invoices)
  if (invoices.size >= MAX_STORED_INVOICES) {
    for (const existingId of invoices.keys()) {
      if (!PRESET_INVOICE_IDS.has(existingId)) {
        invoices.delete(existingId);
        break;
      }
    }
  }

  const inv = {
    id,
    merchantName: cleanMerchant,
    merchantCity: cleanCity,
    itemTitle: cleanTitle,
    fiatAmount: Number(amount.toFixed(2)),
    fiatCode: normalizedFiat,
    merchantWallet: cleanWallet,
    strictSafety: Boolean(strictSafety),
    openAmount: Boolean(openAmount),
    status: 'OPEN',
    createdAt: new Date().toISOString(),
    receipt: null,
  };
  invoices.set(id, inv);
  saveStoreToDisk();
  return attachShareToken(inv);
}

export function markInvoicePaid(id, receipt) {
  const inv = invoices.get(id);
  if (!inv) return null;
  const updated = {
    ...inv,
    status: 'PAID',
    receipt: {
      ...receipt,
      settledAt: new Date().toISOString(),
    },
  };
  invoices.set(id, updated);
  saveStoreToDisk();
  return attachShareToken(updated);
}
