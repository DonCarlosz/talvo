import crypto from 'node:crypto';
import { PublicKey } from '@solana/web3.js';
import { SUPPORTED_FIAT_CURRENCIES, sanitizeText } from './qelvo/index.js';

const SUPPORTED_FIAT_SET = new Set(SUPPORTED_FIAT_CURRENCIES.map((c) => c.code));
const PRESET_INVOICE_IDS = new Set(['lagos-brand-kit', 'london-coffee', 'berlin-design']);
const MAX_STORED_INVOICES = 150;

// Default verified Solana Devnet demo merchant address (can be overridden by any merchant wallet)
export const DEMO_MERCHANT_WALLET = 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg';

const invoices = new Map();

function seedInvoices() {
  const presets = [
    {
      id: 'lagos-brand-kit',
      merchantName: 'Kora Creative Studio',
      merchantCity: 'Lagos, Nigeria',
      itemTitle: 'Brand Identity & Logo Sprint',
      fiatAmount: 75000,
      fiatCode: 'NGN',
      merchantWallet: DEMO_MERCHANT_WALLET,
      strictSafety: true,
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
      status: 'OPEN',
      createdAt: '2026-12-05T00:10:00.000Z',
      receipt: null,
    },
  ];
  for (const inv of presets) invoices.set(inv.id, inv);
}

seedInvoices();

export function listInvoices() {
  return [...invoices.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function getInvoice(id) {
  return invoices.get(id) || null;
}

export function createInvoice({
  merchantName,
  merchantCity = 'Global',
  itemTitle,
  fiatAmount,
  fiatCode = 'NGN',
  merchantWallet = DEMO_MERCHANT_WALLET,
  strictSafety = true,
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
    status: 'OPEN',
    createdAt: new Date().toISOString(),
    receipt: null,
  };
  invoices.set(id, inv);
  return inv;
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
  return updated;
}
